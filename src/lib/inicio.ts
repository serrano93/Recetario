import type { AppData, PlanEntry, PlanEvent, Slot } from '../types.js';
import { addDays, today } from './dates.js';

/**
 * Datos de la portada. Funciones puras para poder probarlas con una fecha
 * fija sin depender del reloj.
 */

const ORDEN: Record<Slot, number> = { comida: 0, cena: 1 };

/**
 * Comidas por venir, de la mas proxima a la mas lejana.
 * Pasadas las 16 h la comida de hoy ya no cuenta: dejo de ensenarla como
 * "lo siguiente" cuando ya no se va a cocinar.
 */
export function proximasComidas(
  data: AppData,
  hoy = today(),
  hora = new Date().getHours(),
): PlanEntry[] {
  return data.plan
    .filter((e) => {
      if (e.done) return false;
      if (e.date < hoy) return false;
      if (e.date === hoy && e.slot === 'comida' && hora >= 16) return false;
      return true;
    })
    .sort((a, b) => a.date.localeCompare(b.date) || ORDEN[a.slot] - ORDEN[b.slot]);
}

/** "Cena de esta noche", "Comida de mañana", "Cena del lunes 5"... */
export function etiquetaComida(entry: PlanEntry, hoy: string, nombreDia: (iso: string) => string): string {
  const cuando =
    entry.date === hoy
      ? entry.slot === 'cena'
        ? 'de esta noche'
        : 'de hoy'
      : entry.date === addDays(hoy, 1)
        ? 'de mañana'
        : `del ${nombreDia(entry.date)}`;
  return `${entry.slot === 'cena' ? 'Cena' : 'Comida'} ${cuando}`;
}

/** Siguiente plan libre (viaje, cena fuera...) que no haya terminado. */
export function proximoEvento(data: AppData, hoy = today()): PlanEvent | null {
  const futuros = data.events.filter((e) => e.to >= hoy);
  futuros.sort((a, b) => a.from.localeCompare(b.from));
  return futuros[0] ?? null;
}

/** Dias que faltan para una fecha (0 = hoy, negativo = ya empezo). */
export function diasHasta(iso: string, hoy = today()): number {
  const a = Date.parse(`${hoy}T00:00:00Z`);
  const b = Date.parse(`${iso}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
