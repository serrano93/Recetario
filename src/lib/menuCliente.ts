import type { Recipe } from '../types.js';
import type { PeticionDetalle, PeticionEsbozo, PlatoEsbozo } from './menuIA.js';
import { pedir } from './servidor.js';

/** Llamadas al asistente (`api/menu`). La clave de la IA nunca sale del servidor. */

export function pedirEsbozo(peticion: PeticionEsbozo): Promise<{ platos: PlatoEsbozo[]; avisos: string[] }> {
  return pedir('/api/menu', { method: 'POST', body: JSON.stringify({ modo: 'esbozo', peticion }) });
}

export async function pedirDetalle(peticion: PeticionDetalle): Promise<Recipe> {
  const { receta } = await pedir<{ receta: Recipe }>('/api/menu', {
    method: 'POST',
    body: JSON.stringify({ modo: 'detalle', peticion }),
  });
  return receta;
}

/**
 * Lanza `fn` sobre cada elemento con como mucho `limite` a la vez, y espera a
 * todos. Un fallo no para a los demas: cada resultado dice si salio bien.
 * Sirve para pedir las recetas de la semana sin abrir catorce conexiones.
 */
export async function enParalelo<T, R>(
  items: T[],
  limite: number,
  fn: (item: T, indice: number) => Promise<R>,
  alAvanzar?: (hechos: number) => void,
): Promise<PromiseSettledResult<R>[]> {
  const resultados: PromiseSettledResult<R>[] = new Array(items.length);
  let siguiente = 0;
  let hechos = 0;

  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      try {
        resultados[i] = { status: 'fulfilled', value: await fn(items[i], i) };
      } catch (reason) {
        resultados[i] = { status: 'rejected', reason };
      }
      alAvanzar?.(++hechos);
    }
  };

  await Promise.all(Array.from({ length: Math.min(Math.max(limite, 1), items.length) }, trabajador));
  return resultados;
}
