import type { Gasto, Person, PersonId } from '../types.js';
import { addDays, dayNumber, monthName, today } from './dates.js';

/** Como se ordenan y agrupan los gastos en la portada. */

export interface Mes {
  /** "2026-10" */
  clave: string;
  /** "Octubre", o "Octubre 2025" si no es de este año. */
  titulo: string;
  gastos: Gasto[];
}

export interface Historial {
  /** Lo apuntado después de las últimas cuentas; null si nunca se han hecho. */
  desdeCuentas: Gasto[] | null;
  /** El resto (con las liquidaciones), del mes más reciente al más antiguo. */
  meses: Mes[];
}

/** Del más reciente al más antiguo; en el mismo día manda lo último tocado. */
function recientesPrimero(gastos: Gasto[]): Gasto[] {
  return [...gastos].sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''),
  );
}

export function historial(gastos: Gasto[], hoy = today()): Historial {
  const ordenados = recientesPrimero(gastos);
  const cuentas = ordenados.find((g) => g.ajuste);
  // Es posterior si su fecha lo es, o si se apuntó (o cambió) después de hacer
  // las cuentas: un ticket de ayer metido hoy también mueve el balance.
  const posterior = (g: Gasto) =>
    cuentas !== undefined &&
    !g.ajuste &&
    (g.fecha > cuentas.fecha || (g.updatedAt ?? '') > (cuentas.updatedAt ?? ''));
  const antiguos = ordenados.filter((g) => !posterior(g));

  const meses: Mes[] = [];
  for (const g of antiguos) {
    const clave = g.fecha.slice(0, 7);
    let mes = meses.at(-1);
    if (mes?.clave !== clave) {
      const nombre = monthName(g.fecha);
      const anio = clave.slice(0, 4) === hoy.slice(0, 4) ? '' : ` ${clave.slice(0, 4)}`;
      mes = { clave, titulo: `${nombre[0].toUpperCase()}${nombre.slice(1)}${anio}`, gastos: [] };
      meses.push(mes);
    }
    mes.gastos.push(g);
  }

  return { desdeCuentas: cuentas ? ordenados.filter(posterior) : null, meses };
}

/** "Hoy", "Ayer", "24 nov" o "24 nov 2025". */
export function fechaCorta(iso: string, hoy = today()): string {
  if (iso === hoy) return 'Hoy';
  if (iso === addDays(hoy, -1)) return 'Ayer';
  const anio = iso.slice(0, 4) === hoy.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`;
  return `${dayNumber(iso)} ${monthName(iso).slice(0, 3)}${anio}`;
}

const normal = (t: string) =>
  t.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Qué persona de la casa es quien ha iniciado sesión. La cuenta puede ser
 * "javier" y la persona "javi", así que vale con que empiece igual.
 */
export function personaDe(usuario: string | null, personas: Person[]): PersonId | null {
  if (!usuario) return null;
  const u = normal(usuario);
  const p =
    personas.find((x) => normal(x.id) === u || normal(x.name) === u) ??
    personas.find((x) => u.startsWith(normal(x.id)) || u.startsWith(normal(x.name)));
  return p?.id ?? null;
}
