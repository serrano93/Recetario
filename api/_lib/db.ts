import { neon } from '@neondatabase/serverless';
import type { AppData, Gasto, Tombstone } from '../../src/types.js';
import { merge } from '../../src/lib/merge.js';
import { sanitize } from '../../src/lib/validate.js';
import { claveCorrecta } from './sesion.js';

/**
 * Todo el acceso a Neon.
 *
 * Las funciones reciben la consulta como una función `(sql, parámetros) => filas`
 * para poder probarlas contra un Postgres en memoria.
 */

export type Consulta = (sql: string, params?: unknown[]) => Promise<Record<string, unknown>[]>;

let actual: Consulta | null = null;

/** Para pruebas y para el servidor local. */
export function usarConsulta(q: Consulta | null): void {
  actual = q;
}

export function consulta(): Consulta {
  if (actual) return actual;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Falta DATABASE_URL en el servidor.');
  const sql = neon(url);
  actual = async (texto, params = []) => (await sql.query(texto, params)) as Record<string, unknown>[];
  return actual;
}

const ID = 'main';

interface Documento {
  data: AppData;
  version: number;
}

async function leerDocumento(): Promise<Documento | null> {
  const [fila] = await consulta()('select data, version from documento where id = $1', [ID]);
  return fila ? { data: fila.data as AppData, version: fila.version as number } : null;
}

/** Escribe solo si nadie ha cambiado el documento desde `version` (null = no existía). */
async function escribirDocumento(data: AppData, version: number | null): Promise<boolean> {
  const { gastos: _fuera, porConfirmar: _pendientes, ...sinGastos } = data;
  const valores = [ID, JSON.stringify(sinGastos), new Date().toISOString()];
  const filas =
    version === null
      ? await consulta()(
          'insert into documento (id, data, updated_at) values ($1, $2::jsonb, $3) on conflict (id) do nothing returning version',
          valores,
        )
      : await consulta()(
          'update documento set data = $2::jsonb, updated_at = $3, version = version + 1 where id = $1 and version = $4 returning version',
          [...valores, version],
        );
  return filas.length > 0;
}

/** Para cambios que no pasan por el documento (un gasto por WhatsApp). */
export async function subirVersion(): Promise<void> {
  await consulta()('update documento set version = version + 1, updated_at = $2 where id = $1', [
    ID,
    new Date().toISOString(),
  ]);
}

/* --- Gastos ------------------------------------------------------------- */

/**
 * La columna `proyecto` se anadio despues de crear la tabla. Si el codigo nuevo
 * se despliega antes de ejecutar `npm run bd:preparar`, sin esto todas las
 * lecturas de gastos fallarian. El alter es idempotente y se hace una vez por
 * instancia, asi que el orden de despliegue deja de importar.
 */
let esquemaAlDia: Promise<void> | null = null;
function asegurarEsquema(): Promise<void> {
  esquemaAlDia ??= consulta()('alter table gastos add column if not exists proyecto text')
    .then(() => undefined)
    .catch((e) => {
      esquemaAlDia = null;
      throw e;
    });
  return esquemaAlDia;
}

function aGasto(f: Record<string, unknown>): Gasto {
  return {
    id: f.id as string,
    fecha: f.fecha as string,
    concepto: f.concepto as string,
    cantidad: (f.centimos as number) / 100,
    pagadoPor: f.pagado_por as string,
    imputadoA: f.imputado_a as string[],
    ajuste: f.ajuste ? true : undefined,
    proyecto: (f.proyecto as string | null) || undefined,
    updatedAt: (f.actualizado as string) || undefined,
  };
}

async function leerGastos(): Promise<{ gastos: Gasto[]; porConfirmar: Gasto[]; lapidas: Tombstone[] }> {
  await asegurarEsquema();
  const filas = await consulta()('select * from gastos order by fecha, creado, id');
  const vivas = filas.filter((f) => !f.borrado);
  return {
    gastos: vivas.filter((f) => f.estado === 'confirmado').map(aGasto),
    porConfirmar: vivas.filter((f) => f.estado === 'pendiente').map(aGasto),
    lapidas: filas.filter((f) => f.borrado).map((f) => ({ id: f.id as string, at: f.borrado as string })),
  };
}

/**
 * Aplica lo que trae un móvil. Cada gasto gana solo si es posterior a lo que ya
 * hay (también posterior a su borrado), así que repetirlo no cambia nada.
 */
async function aplicarGastos(gastos: Gasto[], lapidas: Tombstone[]): Promise<void> {
  await asegurarEsquema();
  const q = consulta();
  const borradoEn = new Map(lapidas.map((l) => [l.id, l.at]));
  const ahora = new Date().toISOString();

  for (const g of gastos) {
    const sello = g.updatedAt ?? '';
    const lapida = borradoEn.get(g.id);
    if (lapida !== undefined && lapida >= sello) continue;
    const centimos = Math.round(g.cantidad * 100);
    if (centimos <= 0) continue;
    await q(
      `insert into gastos (id, fecha, concepto, centimos, pagado_por, imputado_a, ajuste, proyecto, creado, actualizado)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       on conflict (id) do update set
         fecha = excluded.fecha, concepto = excluded.concepto, centimos = excluded.centimos,
         pagado_por = excluded.pagado_por, imputado_a = excluded.imputado_a, ajuste = excluded.ajuste,
         proyecto = excluded.proyecto,
         actualizado = excluded.actualizado, borrado = null, estado = 'confirmado'
       where (excluded.actualizado > gastos.actualizado or gastos.estado = 'pendiente')
         and (gastos.borrado is null or excluded.actualizado > gastos.borrado)`,
      [g.id, g.fecha, g.concepto, centimos, g.pagadoPor, g.imputadoA, g.ajuste === true, g.proyecto ?? null, ahora, sello],
    );
  }

  for (const l of lapidas) {
    await q('update gastos set borrado = $2 where id = $1 and borrado is null and actualizado <= $2', [l.id, l.at]);
  }
}

/* --- Sincronización de la app ------------------------------------------- */

export interface Estado {
  version: number;
  /** null si todavía no se ha guardado nunca nada. */
  data: AppData | null;
}

export async function leerEstado(): Promise<Estado> {
  const doc = await leerDocumento();
  if (!doc) return { version: 0, data: null };
  const { gastos, porConfirmar, lapidas } = await leerGastos();
  const data = sanitize(doc.data).data;
  const deGastos = new Set(lapidas.map((l) => l.id));
  return {
    version: doc.version,
    data: {
      ...data,
      gastos,
      porConfirmar,
      deleted: [...(data.deleted ?? []).filter((l) => !deGastos.has(l.id)), ...lapidas],
    },
  };
}

function unirLapidas(a: Tombstone[], b: Tombstone[]): Tombstone[] {
  const porId = new Map<string, string>();
  for (const l of [...a, ...b]) {
    if (l.at > (porId.get(l.id) ?? '')) porId.set(l.id, l.at);
  }
  return [...porId].map(([id, at]) => ({ id, at }));
}

export interface Peticion {
  data: AppData;
  /** Versión sobre la que el móvil hizo sus cambios; null si nunca ha sincronizado. */
  base: number | null;
  /** Sustituir el recetario entero (importar, restaurar, reiniciar). No toca gastos ya guardados. */
  reemplazar?: boolean;
}

/**
 * Guarda los cambios de un móvil y devuelve el estado resultante.
 *
 * Si el móvil estaba al día, su documento manda tal cual. Si no, se fusiona con
 * lo que hay para no llevarse por delante lo que hizo la otra persona.
 */
export async function sincronizar({ data, base, reemplazar }: Peticion): Promise<Estado> {
  const entrante = sanitize(data).data;

  for (let intento = 0; intento < 4; intento++) {
    const doc = await leerDocumento();
    const guardado = doc ? sanitize(doc.data).data : null;
    const lapidas = unirLapidas(guardado?.deleted ?? [], entrante.deleted ?? []);

    // Los gastos van antes de subir la versión: quien vea la versión nueva
    // tiene que encontrarse ya los gastos nuevos.
    await aplicarGastos(entrante.gastos ?? [], lapidas);

    const siguiente =
      !guardado || reemplazar || base === doc!.version
        ? { ...entrante, deleted: lapidas }
        : merge({ ...entrante, gastos: [], porConfirmar: [] }, { ...guardado, gastos: [] });

    if (await escribirDocumento(siguiente, doc?.version ?? null)) return leerEstado();
  }
  throw new Error('No se ha podido guardar: demasiados cambios a la vez. Prueba otra vez.');
}

/* --- Para Alexa y Google Calendar --------------------------------------- */

export async function leerRecetario(): Promise<AppData | null> {
  return (await leerEstado()).data;
}

/** Sustituye el documento (recetas, semana, compra, ajustes). Los gastos no se tocan. */
export async function guardarRecetario(next: AppData): Promise<void> {
  const doc = await leerDocumento();
  const sellado = { ...next, updatedAt: new Date().toISOString() };
  if (!(await escribirDocumento(sellado, doc?.version ?? null))) {
    throw new Error('El recetario ha cambiado mientras se guardaba.');
  }
}

/* --- Acceso ------------------------------------------------------------- */

const MAX_FALLOS = 5;
const MINUTOS_BLOQUEO = 15;

export type Acceso = 'ok' | 'mal' | 'bloqueado';

export async function comprobarAcceso(nombre: string, clave: string, ahora = new Date()): Promise<Acceso> {
  const q = consulta();
  const [u] = await q('select clave, fallos, bloqueado_hasta from usuarios where nombre = $1', [nombre]);
  if (!u) return 'mal';
  if (u.bloqueado_hasta && (u.bloqueado_hasta as string) > ahora.toISOString()) return 'bloqueado';

  if (claveCorrecta(clave, u.clave as string)) {
    await q('update usuarios set fallos = 0, bloqueado_hasta = null where nombre = $1', [nombre]);
    return 'ok';
  }
  const fallos = (u.fallos as number) + 1;
  const hasta =
    fallos >= MAX_FALLOS ? new Date(ahora.getTime() + MINUTOS_BLOQUEO * 60_000).toISOString() : null;
  await q('update usuarios set fallos = $2, bloqueado_hasta = $3 where nombre = $1', [
    nombre,
    hasta ? 0 : fallos,
    hasta,
  ]);
  return hasta ? 'bloqueado' : 'mal';
}

/* --- Google Calendar ---------------------------------------------------- */

export interface Integracion {
  person_id: string;
  refresh_token: string;
  calendar_id: string | null;
}

export async function leerIntegracion(personId: string): Promise<Integracion | null> {
  const [fila] = await consulta()(
    'select person_id, refresh_token, calendar_id from integraciones where person_id = $1',
    [personId],
  );
  return (fila as unknown as Integracion) ?? null;
}

export async function listarIntegraciones(): Promise<Integracion[]> {
  return (await consulta()(
    'select person_id, refresh_token, calendar_id from integraciones',
  )) as unknown as Integracion[];
}

export async function guardarIntegracion(personId: string, refreshToken: string): Promise<void> {
  await consulta()(
    `insert into integraciones (person_id, refresh_token, actualizado) values ($1, $2, $3)
     on conflict (person_id) do update set refresh_token = excluded.refresh_token, actualizado = excluded.actualizado`,
    [personId, refreshToken, new Date().toISOString()],
  );
}

export async function borrarIntegracion(personId: string): Promise<void> {
  await consulta()('delete from integraciones where person_id = $1', [personId]);
}
