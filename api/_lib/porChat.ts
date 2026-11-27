import { randomBytes } from 'node:crypto';
import type { Gasto, Person } from '../../src/types.js';
import { formatearEuros, resumenGastos } from '../../src/lib/gastos.js';
import { consulta, leerRecetario, subirVersion } from './db.js';

/**
 * Gastos apuntados hablando (WhatsApp, a través de Lumen o de n8n).
 *
 * Quien llama manda datos ya separados; aquí se validan, se guardan y se
 * redacta la respuesta, para que las cuentas y lo que se contesta salgan del
 * mismo sitio que la app.
 */

export class ErrorDeUso extends Error {}

export interface Peticion {
  accion?: unknown;
  /** Persona que escribe. */
  quien?: unknown;
  id?: unknown;
  concepto?: unknown;
  importe?: unknown;
  pagado_por?: unknown;
  /** 'los_dos' o una persona. */
  de?: unknown;
  fecha?: unknown;
  /** Queda sin contar hasta que se confirme (fotos de tickets). */
  pendiente?: unknown;
  wa_id?: unknown;
  /** Apuntar aunque sea idéntico a otro recién apuntado. */
  repetido?: unknown;
}

export interface Respuesta {
  ok: true;
  /** Frase lista para enviar. */
  mensaje: string;
  gasto?: Gasto & { estado: string };
  /** Quién debe a quién, contando solo lo confirmado. */
  balance: string;
  ultimos?: string[];
  por_confirmar?: { id: string; texto: string }[];
}

/** Ventana en la que un gasto idéntico se toma por el mismo mensaje repetido. */
const MINUTOS_REPETIDO = 3;

type Fila = Record<string, unknown>;

const normal = (t: unknown) =>
  String(t ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const hoyMadrid = (ahora: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(ahora);

function persona(valor: unknown, personas: Person[], campo: string): string {
  const v = normal(valor);
  const p = personas.find((x) => normal(x.id) === v || normal(x.name) === v);
  if (!p) throw new ErrorDeUso(`No sé quién es «${String(valor)}» (${campo}).`);
  return p.id;
}

function pagador(valor: unknown, personas: Person[]): string {
  return normal(valor) === 'conjunta' ? 'conjunta' : persona(valor, personas, 'quién pagó');
}

function imputados(valor: unknown, personas: Person[]): string[] {
  const v = normal(valor).replace(/[\s_]+/g, '_');
  return ['los_dos', 'ambos', 'a_medias'].includes(v)
    ? personas.map((p) => p.id)
    : [persona(valor, personas, 'de quién es')];
}

function centimos(valor: unknown): number {
  const n = typeof valor === 'string' ? Number(valor.replace('€', '').trim().replace(',', '.')) : valor;
  const c = typeof n === 'number' ? Math.round(n * 100) : NaN;
  if (!Number.isFinite(c) || c <= 0 || c > 10_000_000) throw new ErrorDeUso('Falta un importe válido.');
  return c;
}

function concepto(valor: unknown): string {
  const t = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  if (!t) throw new ErrorDeUso('Falta el concepto.');
  return t.slice(0, 120);
}

function fecha(valor: unknown): string {
  const t = String(valor);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || Number.isNaN(Date.parse(t))) {
    throw new ErrorDeUso('La fecha tiene que ser AAAA-MM-DD.');
  }
  return t;
}

const aGasto = (f: Fila): Gasto & { estado: string } => ({
  id: f.id as string,
  fecha: f.fecha as string,
  concepto: f.concepto as string,
  cantidad: (f.centimos as number) / 100,
  pagadoPor: f.pagado_por as string,
  imputadoA: f.imputado_a as string[],
  estado: f.estado as string,
});

export async function porChat(p: Peticion, ahora = new Date()): Promise<Respuesta> {
  const q = consulta();
  const personas = (await leerRecetario())?.people;
  if (!personas) throw new ErrorDeUso('Todavía no hay nada guardado en la app.');
  const quien = persona(p.quien, personas, 'quien escribe');
  const origen = `whatsapp:${quien}`;
  const nombre = (id: string) => personas.find((x) => x.id === id)?.name ?? id;

  const texto = (g: Gasto) => {
    const paga = g.pagadoPor === 'conjunta' ? 'de la conjunta' : `pagó ${nombre(g.pagadoPor)}`;
    const para = g.imputadoA.length >= personas.length ? 'a medias' : `de ${g.imputadoA.map(nombre).join(' y ')}`;
    const dia = g.fecha === hoyMadrid(ahora) ? '' : ` (${g.fecha.slice(8)}/${g.fecha.slice(5, 7)})`;
    return `${g.concepto} ${formatearEuros(g.cantidad)}${dia} · ${paga} · ${para}`;
  };

  const balance = async () => {
    const filas = await q("select * from gastos where borrado is null and estado = 'confirmado'");
    const { deuda } = resumenGastos(filas.map(aGasto), personas.map((x) => x.id));
    return deuda
      ? `${nombre(deuda.deudor)} debe ${formatearEuros(deuda.cantidad)} a ${nombre(deuda.acreedor)}.`
      : 'Estáis en paz.';
  };

  /** El gasto indicado, o el último que esta persona apuntó hablando. */
  const buscar = async (soloPendientes = false): Promise<Fila> => {
    const filtro = soloPendientes ? " and estado = 'pendiente'" : '';
    const [fila] = p.id
      ? await q(`select * from gastos where id = $1 and borrado is null and not ajuste${filtro}`, [String(p.id)])
      : await q(`select * from gastos where origen = $1 and borrado is null${filtro} order by creado desc, id desc limit 1`, [origen]);
    if (!fila) throw new ErrorDeUso(soloPendientes ? 'No hay nada por confirmar.' : 'No encuentro ese gasto.');
    return fila;
  };

  const terminar = async (prefijo: string, fila: Fila): Promise<Respuesta> => {
    const g = aGasto(fila);
    const b = await balance();
    return { ok: true, mensaje: `${prefijo}: ${texto(g)}. ${b}`, gasto: g, balance: b };
  };

  const preguntar = async (fila: Fila): Promise<Respuesta> => {
    const g = aGasto(fila);
    return { ok: true, mensaje: `Por confirmar: ${texto(g)}. ¿Lo apunto?`, gasto: g, balance: await balance() };
  };

  switch (p.accion) {
    case 'apuntar': {
      const nuevo = {
        concepto: concepto(p.concepto),
        centimos: centimos(p.importe),
        pagado: p.pagado_por ? pagador(p.pagado_por, personas) : quien,
        de: p.de ? imputados(p.de, personas) : personas.map((x) => x.id),
        fecha: p.fecha ? fecha(p.fecha) : hoyMadrid(ahora),
        estado: p.pendiente === true ? 'pendiente' : 'confirmado',
        wa: typeof p.wa_id === 'string' && p.wa_id ? p.wa_id : null,
      };
      const desde = new Date(ahora.getTime() - MINUTOS_REPETIDO * 60_000).toISOString();
      const [igual] = nuevo.wa
        ? await q('select * from gastos where wa_id = $1', [nuevo.wa])
        : p.repetido === true
          ? []
          : await q(
              `select * from gastos where origen = $1 and borrado is null and centimos = $2 and lower(concepto) = lower($3)
               and pagado_por = $4 and fecha = $5 and creado >= $6`,
              [origen, nuevo.centimos, nuevo.concepto, nuevo.pagado, nuevo.fecha, desde],
            );
      if (igual) return terminar('Eso ya estaba apuntado', igual);

      const sello = ahora.toISOString();
      const [fila] = await q(
        `insert into gastos (id, fecha, concepto, centimos, pagado_por, imputado_a, estado, origen, wa_id, creado, actualizado)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) returning *`,
        [
          `g_wa_${ahora.getTime().toString(36)}${randomBytes(4).toString('hex')}`,
          nuevo.fecha, nuevo.concepto, nuevo.centimos, nuevo.pagado, nuevo.de, nuevo.estado, origen, nuevo.wa, sello,
        ],
      );
      await subirVersion();
      return nuevo.estado === 'pendiente' ? preguntar(fila) : terminar('Apuntado', fila);
    }

    case 'confirmar': {
      const antes = await buscar(true);
      const [fila] = await q("update gastos set estado = 'confirmado', actualizado = $2 where id = $1 returning *", [
        antes.id,
        ahora.toISOString(),
      ]);
      await subirVersion();
      return terminar('Apuntado', fila);
    }

    case 'corregir': {
      const g = await buscar();
      const [fila] = await q(
        `update gastos set concepto = $2, centimos = $3, pagado_por = $4, imputado_a = $5, fecha = $6, actualizado = $7
         where id = $1 returning *`,
        [
          g.id,
          p.concepto ? concepto(p.concepto) : g.concepto,
          p.importe !== undefined && p.importe !== null ? centimos(p.importe) : g.centimos,
          p.pagado_por ? pagador(p.pagado_por, personas) : g.pagado_por,
          p.de ? imputados(p.de, personas) : g.imputado_a,
          p.fecha ? fecha(p.fecha) : g.fecha,
          ahora.toISOString(),
        ],
      );
      await subirVersion();
      return fila.estado === 'pendiente' ? preguntar(fila) : terminar('Corregido', fila);
    }

    case 'borrar': {
      const g = await buscar();
      await q('update gastos set borrado = $2 where id = $1', [g.id, ahora.toISOString()]);
      await subirVersion();
      return terminar(g.estado === 'pendiente' ? 'Descartado' : 'Borrado', g);
    }

    case 'balance': {
      const filas = await q('select * from gastos where borrado is null order by fecha desc, creado desc, id desc');
      const gastos = filas.map(aGasto);
      const b = await balance();
      const pendientes = gastos.filter((g) => g.estado === 'pendiente').map((g) => ({ id: g.id, texto: texto(g) }));
      return {
        ok: true,
        mensaje: pendientes.length ? `${b} Hay ${pendientes.length} por confirmar.` : b,
        balance: b,
        ultimos: gastos.filter((g) => g.estado === 'confirmado').slice(0, 5).map((g) => `[${g.id}] ${texto(g)}`),
        por_confirmar: pendientes,
      };
    }

    default:
      throw new ErrorDeUso('Acción desconocida.');
  }
}
