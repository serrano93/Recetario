import type { PersonId } from '../types.js';
import type { Asignacion, Estimacion, ExtraIA, PeticionCronica, PeticionEntrada, PeticionPlan } from './casaIA.js';
import { pedir } from './servidor.js';

/** Llamadas a la IA de la pestaña Casa (viven en `api/menu`). La clave nunca sale del servidor. */

const post = <T,>(cuerpo: object) => pedir<T>('/api/menu', { method: 'POST', body: JSON.stringify(cuerpo) });

export async function estimarTarea(texto: string): Promise<Estimacion> {
  return (await post<{ estimacion: Estimacion }>({ modo: 'casa-estimar', texto })).estimacion;
}

export function planificarSemana(peticion: PeticionPlan): Promise<{ asignaciones: Asignacion[]; resumen: string; avisos: string[] }> {
  return post({ modo: 'casa-planificar', peticion });
}

export function interpretarEntrada(peticion: PeticionEntrada): Promise<{ completadas: string[]; extras: ExtraIA[] }> {
  return post({ modo: 'casa-entrada', peticion });
}

export async function escribirCronica(
  peticion: PeticionCronica,
): Promise<{ titulo: string; texto: string; destacados: Record<PersonId, string> }> {
  return (await post<{ cronica: { titulo: string; texto: string; destacados: Record<PersonId, string> } }>({ modo: 'casa-cronica', peticion })).cronica;
}
