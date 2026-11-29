import type {
  AppData,
  ColorProyecto,
  Gasto,
  Pieza,
  PlanEvent,
  Proyecto,
  TipoProyecto,
} from '../types.js';
import { addDays, isBetween, today } from './dates.js';
import { diasHasta } from './inicio.js';
import { newId } from './validate.js';

/**
 * Pantalla Planes: logica sin pantalla. Cuentas, agenda, sorteo, maleta y la
 * sincronizacion de un viaje con el calendario de comidas.
 */

/* --- Presentacion --------------------------------------------------------- */

/** Colores fijos de las tarjetas (no cambian con el tema, el texto va a juego). */
export const COLOR_PROYECTO: Record<ColorProyecto, { fondo: string; texto: string; nombre: string }> = {
  oliva: { fondo: '#3a4425', texto: '#ffffff', nombre: 'Oliva' },
  terracota: { fondo: '#b4532f', texto: '#ffffff', nombre: 'Terracota' },
  salvia: { fondo: '#b9c29f', texto: '#262d18', nombre: 'Salvia' },
  arcilla: { fondo: '#f0b79e', texto: '#262d18', nombre: 'Arcilla' },
  negro: { fondo: '#121212', texto: '#ffffff', nombre: 'Negro' },
};

export const NOMBRE_TIPO: Record<TipoProyecto, { singular: string; plural: string; etiqueta: string }> = {
  viaje: { singular: 'Viaje', plural: 'Viajes', etiqueta: 'Viaje' },
  casa: { singular: 'Casa', plural: 'Casa', etiqueta: 'Casa y decoración' },
  citas: { singular: 'Citas', plural: 'Citas', etiqueta: 'Citas y planes' },
  meta: { singular: 'Meta', plural: 'Metas', etiqueta: 'Meta de ahorro' },
  libre: { singular: 'Plan', plural: 'Otros', etiqueta: 'Otro plan' },
};

/** Color con el que se propone un plan nuevo de cada tipo. */
export const COLOR_POR_DEFECTO: Record<TipoProyecto, ColorProyecto> = {
  viaje: 'terracota',
  casa: 'oliva',
  citas: 'arcilla',
  meta: 'salvia',
  libre: 'negro',
};

export function mapsUrl(lugar: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lugar)}`;
}

export const euros = (n: number): string =>
  `${n.toLocaleString('es-ES', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} €`;

/* --- Consultas ------------------------------------------------------------ */

export function piezasDe(data: AppData, proyectoId: string, tipos?: Pieza['tipo'][]): Pieza[] {
  return (data.piezas ?? [])
    .filter((p) => p.proyectoId === proyectoId && (!tipos || tipos.includes(p.tipo)))
    .sort(
      (a, b) =>
        (a.orden ?? 0) - (b.orden ?? 0) ||
        (a.fecha ?? '').localeCompare(b.fecha ?? '') ||
        (a.hora ?? '').localeCompare(b.hora ?? '') ||
        a.titulo.localeCompare(b.titulo, 'es'),
    );
}

/** Euros realmente gastados en un plan: la suma de los gastos que apuntan a el. */
export function gastadoEn(gastos: Gasto[], proyectoId: string): number {
  const centimos = gastos
    .filter((g) => g.proyecto === proyectoId)
    .reduce((t, g) => t + Math.round(g.cantidad * 100), 0);
  return centimos / 100;
}

/** Lo ahorrado en una meta (suma de aportaciones) y que fraccion es del objetivo. */
export function progresoAhorro(piezas: Pieza[], objetivo?: number): { ahorrado: number; fraccion: number } {
  const centimos = piezas
    .filter((p) => p.tipo === 'aportacion')
    .reduce((t, p) => t + Math.round((p.precio ?? 0) * 100), 0);
  const ahorrado = centimos / 100;
  return { ahorrado, fraccion: objetivo && objetivo > 0 ? Math.min(1, ahorrado / objetivo) : 0 };
}

/** Lo que hay que ahorrar al mes para llegar a la fecha limite. null si no se puede calcular. */
export function ahorroMensual(
  objetivo: number | undefined,
  ahorrado: number,
  hasta: string | undefined,
  hoy = today(),
): number | null {
  if (!objetivo || !hasta || ahorrado >= objetivo) return null;
  const dias = diasHasta(hasta, hoy);
  if (dias <= 0) return null;
  const meses = Math.max(1, Math.round(dias / 30.44));
  return Math.ceil(((objetivo - ahorrado) / meses) * 100) / 100;
}

/** "en 12 días", "mañana", "en curso"... a partir de las fechas de un viaje. */
export function cuentaAtras(desde: string | undefined, hasta: string | undefined, hoy = today()): string | null {
  if (!desde) return null;
  const fin = hasta ?? desde;
  if (hoy > fin) return 'terminado';
  if (hoy >= desde) return 'en curso';
  const d = diasHasta(desde, hoy);
  return d === 1 ? 'mañana' : `en ${d} días`;
}

export interface ResumenProyecto {
  /** Linea de estado de la tarjeta. */
  linea: string;
  /** De 0 a 1, si tiene sentido una barra. */
  progreso?: number;
}

const fechaCorta = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
};

export function resumenProyecto(p: Proyecto, piezas: Pieza[], gastos: Gasto[], hoy = today()): ResumenProyecto {
  const propias = piezas.filter((x) => x.proyectoId === p.id);
  switch (p.tipo) {
    case 'viaje': {
      const cuando = cuentaAtras(p.desde, p.hasta, hoy);
      const fechas = p.desde ? `${fechaCorta(p.desde)}${p.hasta && p.hasta !== p.desde ? `–${fechaCorta(p.hasta)}` : ''}` : null;
      const maleta = propias.filter((x) => x.tipo === 'tarea');
      return {
        linea: [cuando, fechas].filter(Boolean).join(' · ') || 'Sin fechas todavía',
        progreso: maleta.length ? maleta.filter((x) => x.hecho).length / maleta.length : undefined,
      };
    }
    case 'casa': {
      const compras = propias.filter((x) => x.tipo === 'compra');
      const hechas = compras.filter((x) => x.estado === 'en-casa').length;
      return {
        linea: compras.length ? `${hechas}/${compras.length} en casa` : 'Sin compras todavía',
        progreso: compras.length ? hechas / compras.length : undefined,
      };
    }
    case 'citas': {
      const ideas = propias.filter((x) => x.tipo === 'idea');
      const hechas = ideas.filter((x) => x.hecho).length;
      return { linea: ideas.length ? `${ideas.length - hechas} por hacer · ${hechas} hechas` : 'Sin ideas todavía' };
    }
    case 'meta': {
      const { ahorrado, fraccion } = progresoAhorro(propias, p.objetivoAhorro);
      return {
        linea: p.objetivoAhorro ? `${euros(ahorrado)} de ${euros(p.objetivoAhorro)}` : `${euros(ahorrado)} ahorrados`,
        progreso: p.objetivoAhorro ? fraccion : undefined,
      };
    }
    default: {
      const tareas = propias.filter((x) => x.tipo === 'tarea');
      const gastado = gastadoEn(gastos, p.id);
      return {
        linea: tareas.length ? `${tareas.filter((x) => x.hecho).length}/${tareas.length} hechas` : gastado ? `${euros(gastado)} gastados` : 'Sin nada todavía',
        progreso: tareas.length ? tareas.filter((x) => x.hecho).length / tareas.length : undefined,
      };
    }
  }
}

/** Primero lo que viene antes, lo hecho al final. */
export function ordenarProyectos(proyectos: Proyecto[]): Proyecto[] {
  const peso = (p: Proyecto) => (p.estado === 'hecho' ? 2 : p.estado === 'en-marcha' ? 0 : 1);
  return [...proyectos].sort(
    (a, b) =>
      peso(a) - peso(b) ||
      (a.desde ?? '9999').localeCompare(b.desde ?? '9999') ||
      a.titulo.localeCompare(b.titulo, 'es'),
  );
}

/* --- Viaje <-> calendario de comidas -------------------------------------- */

/**
 * Un viaje con fechas bloquea comida y cena en el planificador y en la lista
 * de la compra: no se cocina en casa. Devuelve la lista de planes actualizada y
 * el id del plan vinculado (o undefined si el viaje ya no tiene fechas).
 */
export function eventosTrasCambiar(
  events: PlanEvent[],
  p: Proyecto,
): { events: PlanEvent[]; eventoId: string | undefined } {
  const sinElMio = events.filter((e) => e.id !== p.eventoId);
  if (p.tipo !== 'viaje' || !p.desde || p.estado === 'hecho') return { events: sinElMio, eventoId: undefined };
  const previo = events.find((e) => e.id === p.eventoId);
  const evento: PlanEvent = {
    ...previo,
    id: previo?.id ?? newId('ev'),
    title: p.titulo,
    people: previo?.people ?? [],
    from: p.desde,
    to: p.hasta && p.hasta >= p.desde ? p.hasta : p.desde,
    blocks: ['comida', 'cena'],
    origen: 'app',
  };
  return { events: [...sinElMio, evento], eventoId: evento.id };
}

/* --- Agenda --------------------------------------------------------------- */

export interface ItemAgenda {
  clave: string;
  hora?: string;
  titulo: string;
  detalle?: string;
  /** De donde viene, para el color y para abrir el plan. */
  proyectoId?: string;
  color: ColorProyecto | 'evento';
}

/** Todo lo que pasa un dia: viajes, paradas, reservas, citas programadas y planes sueltos. */
export function agendaDelDia(data: AppData, fecha: string): ItemAgenda[] {
  const out: ItemAgenda[] = [];
  const proyectos = data.proyectos ?? [];
  const eventosDeViaje = new Set(proyectos.map((p) => p.eventoId).filter(Boolean));

  for (const e of data.events) {
    // El evento de un viaje ya sale como el propio viaje.
    if (eventosDeViaje.has(e.id) || !isBetween(fecha, e.from, e.to)) continue;
    out.push({ clave: `ev-${e.id}`, titulo: e.title, detalle: e.notes, color: 'evento' });
  }

  for (const p of proyectos) {
    if (p.estado === 'hecho') continue;
    if (p.tipo === 'viaje' && p.desde && isBetween(fecha, p.desde, p.hasta ?? p.desde)) {
      out.push({ clave: `vj-${p.id}`, titulo: p.titulo, detalle: 'Viaje', proyectoId: p.id, color: p.color });
    }
  }

  const porId = new Map(proyectos.map((p) => [p.id, p]));
  for (const z of data.piezas ?? []) {
    if (z.fecha !== fecha || z.hecho || !['parada', 'reserva', 'idea', 'tarea'].includes(z.tipo)) continue;
    const p = porId.get(z.proyectoId);
    if (!p || p.estado === 'hecho') continue;
    out.push({
      clave: `pz-${z.id}`,
      hora: z.hora,
      titulo: z.titulo,
      detalle: [p.titulo, z.lugar].filter(Boolean).join(' · '),
      proyectoId: p.id,
      color: p.color,
    });
  }

  // Lo que dura todo el dia (un viaje, un plan sin hora) va primero.
  return out.sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo, 'es'));
}

/** Dias (de una lista) en los que hay algo, con el color del primer plan. */
export function diasConPlanes(data: AppData, fechas: string[]): Map<string, ItemAgenda['color']> {
  const out = new Map<string, ItemAgenda['color']>();
  for (const f of fechas) {
    const primero = agendaDelDia(data, f)[0];
    if (primero) out.set(f, primero.color);
  }
  return out;
}

/** Las siete fechas desde hoy. */
export const semanaDesde = (hoy = today()) => Array.from({ length: 7 }, (_, i) => addDays(hoy, i));

/* --- Citas: sorteo -------------------------------------------------------- */

export interface FiltroSorteo {
  categoria?: string;
  nivelMax?: number;
  /** 'casa' o 'fuera'. */
  lugar?: string;
}

/** Una idea al azar entre las que quedan por hacer y cumplen el filtro. */
export function sortear(ideas: Pieza[], filtro: FiltroSorteo = {}, azar: () => number = Math.random): Pieza | null {
  const candidatas = ideas.filter(
    (i) =>
      i.tipo === 'idea' &&
      !i.hecho &&
      (!filtro.categoria || i.zona === filtro.categoria) &&
      (!filtro.nivelMax || (i.nivel ?? 1) <= filtro.nivelMax) &&
      (!filtro.lugar || (i.lugar ?? '').toLowerCase() === filtro.lugar),
  );
  if (candidatas.length === 0) return null;
  return candidatas[Math.min(candidatas.length - 1, Math.floor(azar() * candidatas.length))];
}

export const CATEGORIAS_CITA = ['Restaurante', 'Peli o serie', 'Escapada', 'En casa', 'Actividad', 'Cultura'];

/* --- Casa ----------------------------------------------------------------- */

export const ESTADOS_COMPRA_TEXTO: Record<NonNullable<Pieza['estado']>, string> = {
  idea: 'Idea',
  elegido: 'Elegido',
  pedido: 'Pedido',
  'en-casa': 'En casa',
};

/** Total previsto de las compras y cuanto de eso ya esta en casa. */
export function costeCompras(piezas: Pieza[]): { previsto: number; encasa: number } {
  const compras = piezas.filter((p) => p.tipo === 'compra');
  const suma = (xs: Pieza[]) => xs.reduce((t, p) => t + Math.round((p.precio ?? 0) * 100), 0) / 100;
  return { previsto: suma(compras), encasa: suma(compras.filter((p) => p.estado === 'en-casa')) };
}

/* --- Viaje: maleta -------------------------------------------------------- */

export const PLANTILLA_MALETA: { zona: string; cosas: string[] }[] = [
  { zona: 'Documentos', cosas: ['DNI o pasaporte', 'Billetes y reservas', 'Seguro de viaje', 'Tarjetas y algo de efectivo'] },
  { zona: 'Ropa', cosas: ['Ropa interior', 'Calcetines', 'Pijama', 'Camisetas', 'Pantalones', 'Chaqueta', 'Calzado cómodo'] },
  { zona: 'Aseo', cosas: ['Neceser', 'Cepillo de dientes', 'Desodorante', 'Protector solar'] },
  { zona: 'Tecnología', cosas: ['Cargador del móvil', 'Batería externa', 'Adaptador de enchufe', 'Auriculares'] },
  { zona: 'Salud', cosas: ['Medicación', 'Botiquín básico'] },
];

/**
 * Lo siguiente que pasa, mirando hasta tres meses por delante. Sirve a la
 * portada: "Proximo plan: Mercado y vermut, sabado 5".
 */
export function proximoPlan(
  data: AppData,
  hoy = today(),
  horizonte = 90,
): { fecha: string; item: ItemAgenda } | null {
  for (let i = 0; i < horizonte; i++) {
    const fecha = addDays(hoy, i);
    const item = agendaDelDia(data, fecha)[0];
    if (item) return { fecha, item };
  }
  return null;
}
