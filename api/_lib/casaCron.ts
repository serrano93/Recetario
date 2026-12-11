import type { CronicaCasa, RegistroCasa } from '../../src/types.js';
import { trabajoDominical } from '../../src/lib/casaDominical.js';
import { sinPisarHechas } from '../../src/lib/casa.js';
import type { IACasa } from '../../src/lib/casaDominical.js';
import { leerCronica, leerPlan, mensajesCronista, mensajesPlanificador } from '../../src/lib/casaIA.js';
import { today } from '../../src/lib/dates.js';
import { llamarDeepSeek } from './deepseek.js';
import { leerEstado, sincronizar } from './db.js';

/** La IA de verdad, si hay clave. Sin ella el reparto se hace igual (sin cronica). */
function iaReal(): IACasa | undefined {
  if (!process.env.DEEPSEEK_API_KEY) return undefined;
  return {
    planificar: async (p) => leerPlan(await llamarDeepSeek(mensajesPlanificador(p), { maxTokens: 2500, temperatura: 0.3 }), p),
    cronica: async (p) => leerCronica(await llamarDeepSeek(mensajesCronista(p), { maxTokens: 900, temperatura: 0.8 }), p),
  };
}

function unir<T extends { id: string }>(lista: T[] = [], nuevos: T[]): T[] {
  const porId = new Map(lista.map((x) => [x.id, x]));
  for (const n of nuevos) porId.set(n.id, n);
  return [...porId.values()];
}

/**
 * Lo llama el cron diario. El domingo reparte la semana siguiente y el lunes
 * escribe la cronica de la anterior; el resto de dias no hace nada. Guarda con
 * la misma fusion que los moviles, asi que no pisa a nadie.
 */
export async function cronCasa(hoy = today(), ia: IACasa | undefined = iaReal()): Promise<string[]> {
  const estado = await leerEstado();
  if (!estado.data) return [];
  const r = await trabajoDominical(estado.data, hoy, ia);
  if (!r.registros.length && !r.cronicas.length) return r.hecho;

  const ahora = new Date().toISOString();
  const sellar = <T,>(x: T): T => ({ ...x, updatedAt: ahora });
  await sincronizar({
    base: estado.version,
    data: {
      ...estado.data,
      registrosCasa: unir<RegistroCasa>(estado.data.registrosCasa, sinPisarHechas(estado.data.registrosCasa ?? [], r.registros).map(sellar)),
      cronicasCasa: unir<CronicaCasa>(estado.data.cronicasCasa, r.cronicas.map(sellar)),
      updatedAt: ahora,
    },
  });
  return r.hecho;
}
