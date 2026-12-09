import type { AppData, CronicaCasa, Person, PersonId, PlanEvent, RegistroCasa } from '../types.js';
import type { Balance, DatosCasa, SemanaCasa } from './casa.js';
import { asignarPersonas, balance, balanceTotal, lunesDe, salud, semanaCasa, sePuedeMover, soloRegistro } from './casa.js';
import type { Asignacion, PeticionCronica, PeticionPlan } from './casaIA.js';
import { addDays, dayName, fromISO, isBetween } from './dates.js';

/**
 * Lo que se le pasa a la IA (planificador y cronista) y el trabajo del domingo.
 *
 * Lo usan la pantalla (botones "Repartir con IA" y "Escribir la crónica") y
 * el cron diario del servidor, que el domingo reparte la semana siguiente y
 * el lunes escribe la crónica de la que acaba de terminar.
 */

/** Dias en que alguien esta fuera todo el dia: un plan que le bloquea comida y cena (un viaje). */
export function diasFuera(eventos: PlanEvent[], persona: PersonId, dias: string[]): string[] {
  return dias.filter((d) =>
    eventos.some(
      (e) =>
        isBetween(d, e.from, e.to) &&
        (e.people.length === 0 || e.people.includes(persona)) &&
        e.blocks.includes('comida') &&
        e.blocks.includes('cena'),
    ),
  );
}

export const datosCasa = (data: AppData): DatosCasa => ({
  tareas: data.tareasCasa ?? [],
  registros: data.registrosCasa ?? [],
  pausas: data.pausasCasa ?? [],
});

/**
 * Lo que queda por colocar en una semana a partir de `desde`: semanales sin
 * hacer (las ya guardadas y las que se repartirian solas) y periodicas que
 * vencen. Cada una ya con un dia propuesto.
 */
export function porRepartir(semana: SemanaCasa, desde: string): RegistroCasa[] {
  const guardadas = semana.dias
    .filter((d) => d.fecha >= desde)
    .flatMap((d) => d.items)
    .filter((i) => sePuedeMover(i) && i.cadencia !== 'extra');
  const vistas = new Set(guardadas.map((i) => i.id));
  return [
    ...guardadas.map(soloRegistro),
    ...semana.porGuardar.filter((r) => !vistas.has(r.id)),
    ...semana.comodines.map(soloRegistro),
  ];
}

export function peticionPlan(
  data: AppData,
  semana: SemanaCasa,
  desde: string,
  regs: RegistroCasa[],
  bal: Balance,
): PeticionPlan {
  // Los dias de viaje no se ofrecen: alli no se reparte nada.
  const dias = semana.dias.filter((d) => d.fecha >= desde && !d.pausa).map((d) => d.fecha);
  return {
    lunes: semana.lunes,
    dias,
    personas: data.people.slice(0, 2).map((p) => ({ id: p.id, nombre: p.name, fuera: diasFuera(data.events ?? [], p.id, dias) })),
    tareas: regs.map((r) => {
      const vence = semana.comodines.find((c) => c.id === r.id)?.vence;
      return { id: r.id, nombre: r.titulo, minutos: r.minutos, pereza: r.pereza, puntos: Math.round(r.minutos * r.pereza), vence: vence ?? r.fecha };
    }),
    cargaFija: Object.fromEntries(
      semana.dias.map((d) => [d.fecha, d.items.filter((i) => !sePuedeMover(i)).reduce((s, i) => s + i.minutos, 0)]),
    ),
    llevan: Object.fromEntries(bal.aportes.map((a) => [a.persona, a.puntos])),
  };
}

/** Aplica lo que devuelve el planificador; lo que no traiga se reparte sin IA. */
export function aplicarPlan(regs: RegistroCasa[], asignaciones: Asignacion[], peticion: PeticionPlan): RegistroCasa[] {
  const porId = new Map(asignaciones.map((a) => [a.tareaId, a]));
  const conIA = regs.filter((r) => porId.has(r.id)).map((r) => ({ ...r, fecha: porId.get(r.id)!.fecha, para: porId.get(r.id)!.persona }));
  const llevan = { ...peticion.llevan };
  for (const r of conIA) llevan[r.para!] = (llevan[r.para!] ?? 0) + Math.round(r.minutos * r.pereza);
  const resto = asignarPersonas(
    regs.filter((r) => !porId.has(r.id)),
    peticion.personas.map((p) => ({ id: p.id, fuera: p.fuera })),
    llevan,
  );
  return [...conIA, ...resto];
}

/** Lo que se le pasa al cronista: numeros y cosas concretas, nada inventado. */
export function peticionCronica(semana: SemanaCasa, bal: Balance, personas: Person[], saludFinal: number): PeticionCronica {
  const hechos = semana.dias.flatMap((d) => d.items).filter((i) => i.hechoPor);
  return {
    lunes: semana.lunes,
    salud: saludFinal,
    diasBonus: bal.diasBonus,
    personas: bal.aportes.map((a) => {
      const suyos = hechos.filter((i) => i.hechoPor === a.persona);
      const constancia = new Map<string, number>();
      for (const i of suyos.filter((x) => x.cadencia === 'diaria')) constancia.set(i.titulo, (constancia.get(i.titulo) ?? 0) + 1);
      return {
        id: a.persona,
        nombre: personas.find((p) => p.id === a.persona)?.name ?? a.persona,
        puntos: a.puntos,
        minutos: a.minutos,
        micro: a.micro,
        tareas: a.tareas,
        kudosRecibidos: a.kudos,
        destacadas: suyos
          .filter((i) => i.cadencia !== 'diaria' && i.cadencia !== 'extra')
          .sort((x, y) => y.puntos - x.puntos)
          .slice(0, 4)
          .map((i) => `${i.titulo} (${dayName(i.fecha)}, ${i.puntos} pts)`),
        constancia: [...constancia].map(([t, n]) => `${t}: ${n} de 7 días`),
        extras: suyos.filter((i) => i.cadencia === 'extra').map((i) => i.titulo),
      };
    }),
  };
}

/* --- El trabajo del cron ------------------------------------------------- */

export interface IACasa {
  planificar: (p: PeticionPlan) => Promise<{ asignaciones: Asignacion[]; resumen: string }>;
  cronica: (p: PeticionCronica) => Promise<{ titulo: string; texto: string; destacados: Record<PersonId, string> } | null>;
}

export interface ResultadoDominical {
  registros: RegistroCasa[];
  cronicas: CronicaCasa[];
  hecho: string[];
}

/**
 * Domingo: reparte la semana que empieza mañana (dias y personas al 50 %).
 * Lunes: escribe la cronica de la semana que acaba de terminar.
 *
 * Es idempotente: si la semana ya tiene reparto (alguna tarea con `para`) o la
 * cronica ya existe, no hace nada. Asi el cron puede repetirse sin gastar IA.
 * Si la IA falla, el reparto se hace igual, sin ella.
 */
export async function trabajoDominical(data: AppData, hoy: string, ia?: IACasa): Promise<ResultadoDominical> {
  const salida: ResultadoDominical = { registros: [], cronicas: [], hecho: [] };
  const datos = datosCasa(data);
  if (datos.tareas.length === 0) return salida;
  const dia = fromISO(hoy).getDay();

  if (dia === 0) {
    const lunes = addDays(hoy, 1);
    const yaRepartida = datos.registros.some((r) => r.para && r.fecha >= lunes && r.fecha <= addDays(lunes, 6));
    if (!yaRepartida) {
      const semana = semanaCasa(datos, lunes, hoy);
      const regs = porRepartir(semana, lunes);
      if (regs.length) {
        // El reparto compensa con lo acumulado de siempre, no solo con la semana.
        const peticion = peticionPlan(data, semana, lunes, regs, balanceTotal(datos, data.people, hoy));
        let asignaciones: Asignacion[] = [];
        try {
          asignaciones = ia ? (await ia.planificar(peticion)).asignaciones : [];
        } catch {
          // Sin IA (clave, saldo, red): el reparto local tambien equilibra.
        }
        salida.registros.push(...aplicarPlan(regs, asignaciones, peticion));
        salida.hecho.push(`semana del ${lunes} repartida${asignaciones.length ? ' con IA' : ''}`);
      }
    }
  }

  if (dia === 1 && ia) {
    const lunes = lunesDe(addDays(hoy, -1));
    const existe = (data.cronicasCasa ?? []).some((c) => c.semana === lunes);
    if (!existe) {
      const semana = semanaCasa(datos, lunes, hoy);
      const bal = balance(semana, data.people);
      if (bal.total > 0) {
        try {
          const c = await ia.cronica(peticionCronica(semana, bal, data.people, salud(semana, datos, hoy)));
          if (c) {
            salida.cronicas.push({ id: `cr_${lunes}`, semana: lunes, ...c });
            salida.hecho.push(`crónica de la semana del ${lunes}`);
          }
        } catch {
          // Se puede escribir a mano desde la app.
        }
      }
    }
  }

  return salida;
}
