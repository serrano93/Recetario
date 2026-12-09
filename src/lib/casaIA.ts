import { ZONAS_CASA } from '../types.js';
import type { CadenciaCasa, PerezaCasa, PersonId, ZonaCasa } from '../types.js';
import type { Mensaje } from './menuIA.js';
import { asPereza, parseJsonLoose } from './validate.js';

/**
 * La IA de la pestaña Casa: cuatro usos, cuatro prompts.
 *
 * 1. Estimador: texto libre -> minutos, pereza, frecuencia y zona.
 * 2. Planificador dominical: reparte la semana entre dias y personas al 50 %.
 * 3. Entrada rapida: "ya he puesto el lavavajillas y..." -> que se ha hecho.
 * 4. Cronista: un resumen calido e imparcial de la semana.
 *
 * Cada prompt lleva su JSON Schema dentro del texto (DeepSeek en modo json no
 * acepta schemas como parametro, pero los sigue muy bien si se los enseñas), y
 * cada respuesta pasa por un lector que NUNCA se fia: descarta ids que no se
 * le dieron, fechas fuera de la semana y personas que no existen.
 */

const ZONAS = ZONAS_CASA.join(' | ');

const TONO = `Tono: equipo, equilibrio y gratitud. Nunca competitivo, nunca punitivo, sin reproches. Escribe en castellano de España.`;

/* --- JSON Schemas -------------------------------------------------------- */

export const SCHEMA_ESTIMADOR = {
  type: 'object',
  required: ['nombre', 'minutos_estimados', 'multiplicador_pereza', 'frecuencia_dias', 'zona_casa'],
  additionalProperties: false,
  properties: {
    nombre: { type: 'string', description: 'Nombre corto y claro de la tarea, en infinitivo.' },
    minutos_estimados: { type: 'integer', minimum: 1, maximum: 240 },
    multiplicador_pereza: { enum: [1, 1.5, 2] },
    frecuencia_dias: { type: 'integer', minimum: 1, maximum: 365 },
    zona_casa: { enum: ZONAS_CASA },
  },
} as const;

export const SCHEMA_PLANIFICADOR = {
  type: 'object',
  required: ['asignaciones', 'resumen'],
  additionalProperties: false,
  properties: {
    asignaciones: {
      type: 'array',
      items: {
        type: 'object',
        required: ['tarea_id', 'fecha', 'persona_id'],
        additionalProperties: false,
        properties: {
          tarea_id: { type: 'string' },
          fecha: { type: 'string', format: 'date' },
          persona_id: { type: 'string' },
        },
      },
    },
    resumen: { type: 'string', description: 'Una o dos frases explicando el reparto.' },
  },
} as const;

export const SCHEMA_ENTRADA = {
  type: 'object',
  required: ['completadas', 'extras'],
  additionalProperties: false,
  properties: {
    completadas: { type: 'array', items: { type: 'string', description: 'id de una tarea pendiente de la lista' } },
    extras: {
      type: 'array',
      items: {
        type: 'object',
        required: ['titulo', 'minutos', 'pereza', 'zona'],
        properties: {
          titulo: { type: 'string' },
          minutos: { type: 'integer', minimum: 1, maximum: 240 },
          pereza: { enum: [1, 1.5, 2] },
          zona: { enum: ZONAS_CASA },
        },
      },
    },
  },
} as const;

export const SCHEMA_CRONISTA = {
  type: 'object',
  required: ['titulo', 'texto', 'destacados'],
  additionalProperties: false,
  properties: {
    titulo: { type: 'string', maxLength: 80 },
    texto: { type: 'string', description: 'Entre 80 y 160 palabras, 2 o 3 parrafos separados por \\n\\n.' },
    destacados: {
      type: 'object',
      description: 'Una frase por persona (clave = id de la persona) con lo que mas se le agradece.',
      additionalProperties: { type: 'string' },
    },
  },
} as const;

const schema = (s: object) => JSON.stringify(s);

const GUIA_PEREZA = `Escala de pereza:
- 1 (ligera / rutina rapida): poner el lavavajillas, tender, hacer la cama, comida y agua a mascotas, regar plantas.
- 1.5 (media): cocinar, aspirar, hacer la compra, doblar y guardar ropa.
- 2 (pesada / odiosa): baños a fondo, fregar suelos, cambiar sabanas, arenero a fondo, horno o nevera.`;

/* --- 1. Estimador -------------------------------------------------------- */

export interface Estimacion {
  nombre: string;
  minutos: number;
  pereza: PerezaCasa;
  cadaDias: number;
  cadencia: CadenciaCasa;
  zona: ZonaCasa;
}

export function mensajesEstimador(texto: string): Mensaje[] {
  return [
    {
      role: 'system',
      content: `Eres un experto en organizacion domestica. Te describen una tarea del hogar en texto libre y la estimas para una pareja que vive en un piso en España. Respondes SIEMPRE con un unico objeto json valido que cumple este JSON Schema, sin texto antes ni despues:
${schema(SCHEMA_ESTIMADOR)}

${GUIA_PEREZA}

Reglas:
- minutos_estimados: lo que tarda UNA persona haciendolo a ritmo normal, sin contar esperas (la lavadora no cuenta mientras lava).
- frecuencia_dias: cada cuanto conviene hacerla en una casa normal. 1 = diaria, 7 = semanal, y para mantenimiento 15, 30 o 90.
- zona_casa: una de ${ZONAS}. Si afecta a toda la casa, "general".`,
    },
    { role: 'user', content: `Tarea: ${texto.trim().slice(0, 300)}\n\nDevuelve el json.` },
  ];
}

export function cadenciaPorDias(dias: number): CadenciaCasa {
  return dias <= 1 ? 'diaria' : dias <= 7 ? 'semanal' : 'periodica';
}

export function leerEstimacion(texto: string, original = ''): Estimacion | null {
  const p = parseJsonLoose(texto);
  if (!p.ok || typeof p.value !== 'object' || !p.value) return null;
  const v = p.value as Record<string, unknown>;
  const minutos = Number(v.minutos_estimados);
  if (!Number.isFinite(minutos) || minutos <= 0) return null;
  const dias = Math.max(1, Math.min(365, Math.round(Number(v.frecuencia_dias) || 7)));
  const cadencia = cadenciaPorDias(dias);
  return {
    nombre: (typeof v.nombre === 'string' && v.nombre.trim()) || original.trim() || 'Tarea',
    minutos: Math.min(240, Math.round(minutos)),
    pereza: asPereza(v.multiplicador_pereza),
    cadaDias: cadencia === 'diaria' ? 1 : cadencia === 'semanal' ? 7 : dias,
    cadencia,
    zona: ZONAS_CASA.find((z) => z === v.zona_casa) ?? 'general',
  };
}

/* --- 2. Planificador dominical ------------------------------------------ */

export interface PeticionPlan {
  /** Lunes de la semana a planificar. */
  lunes: string;
  /** Dias en los que se puede planificar (los que quedan de la semana). */
  dias: string[];
  personas: { id: PersonId; nombre: string; /** Fechas en las que no esta (viaje, turno...). */ fuera: string[] }[];
  /** Semanales y periodicas por colocar. */
  tareas: { id: string; nombre: string; minutos: number; pereza: PerezaCasa; puntos: number; vence: string }[];
  /** Minutos que ya tiene cada dia (diarias y lo ya fijado). */
  cargaFija: Record<string, number>;
  /** Puntos que ya lleva cada uno esta semana. */
  llevan: Record<PersonId, number>;
}

export function mensajesPlanificador(p: PeticionPlan): Mensaje[] {
  return [
    {
      role: 'system',
      content: `Eres el planificador de tareas del hogar de una pareja. Cada domingo repartes las tareas semanales y las de mantenimiento que vencen entre los dias de la semana y entre las dos personas. Respondes SIEMPRE con un unico objeto json valido que cumple este JSON Schema, sin texto antes ni despues:
${schema(SCHEMA_PLANIFICADOR)}

Reglas, por orden de prioridad:
1. Cada tarea que te doy aparece EXACTAMENTE una vez, con un tarea_id de la lista, una fecha de la lista de dias y un persona_id de la lista de personas.
2. Nunca asignes una tarea a una persona en una fecha en la que esta fuera.
3. Los puntos acumulados (los que ya llevan desde que empezaron, que no se reinician cada semana, + los que asignas) deben quedar lo mas cerca posible del 50 % para cada uno. Si uno va por detras, asignale mas a el hasta compensar.
4. Ningun dia sobrecargado: iguala los minutos por dia sumando la carga fija.
5. Cada tarea lo mas cerca posible de su fecha de vencimiento; las vencidas, cuanto antes.
6. No pongas dos tareas pesadas (pereza 2) a la misma persona el mismo dia si hay alternativa, y alterna quien hace las mas odiosas.
${TONO}
"resumen" explica el reparto en una o dos frases amables.`,
    },
    {
      role: 'user',
      content: `Semana del ${p.lunes}. Dias disponibles: ${p.dias.join(', ')}.
Personas:
${p.personas.map((x) => `- ${x.id} (${x.nombre}); lleva ${p.llevan[x.id] ?? 0} puntos; fuera: ${x.fuera.length ? x.fuera.join(', ') : 'ningun dia'}`).join('\n')}
Carga fija por dia (minutos): ${p.dias.map((d) => `${d}=${p.cargaFija[d] ?? 0}`).join(', ')}
Tareas por repartir:
${p.tareas.map((t) => `- ${t.id}: ${t.nombre} | ${t.minutos} min | pereza ${t.pereza} | ${t.puntos} puntos | vence ${t.vence}`).join('\n')}

Devuelve el json.`,
    },
  ];
}

export interface Asignacion {
  tareaId: string;
  fecha: string;
  persona: PersonId;
}

export function leerPlan(texto: string, p: PeticionPlan): { asignaciones: Asignacion[]; resumen: string; avisos: string[] } {
  const avisos: string[] = [];
  const r = parseJsonLoose(texto);
  const v = r.ok && r.value && typeof r.value === 'object' ? (r.value as Record<string, unknown>) : {};
  const dias = new Set(p.dias);
  const tareas = new Set(p.tareas.map((t) => t.id));
  const personas = new Map(p.personas.map((x) => [x.id, new Set(x.fuera)]));
  const vistas = new Set<string>();
  const asignaciones: Asignacion[] = [];
  for (const a of Array.isArray(v.asignaciones) ? v.asignaciones : []) {
    if (!a || typeof a !== 'object') continue;
    const { tarea_id, fecha, persona_id } = a as Record<string, unknown>;
    if (typeof tarea_id !== 'string' || !tareas.has(tarea_id) || vistas.has(tarea_id)) continue;
    if (typeof fecha !== 'string' || !dias.has(fecha)) continue;
    const fuera = typeof persona_id === 'string' ? personas.get(persona_id) : undefined;
    if (!fuera || fuera.has(fecha)) continue;
    vistas.add(tarea_id);
    asignaciones.push({ tareaId: tarea_id, fecha, persona: persona_id as string });
  }
  const sinColocar = p.tareas.length - asignaciones.length;
  if (sinColocar > 0) avisos.push(`${sinColocar} tareas no se han podido colocar; se quedan donde estaban.`);
  return { asignaciones, resumen: typeof v.resumen === 'string' ? v.resumen.slice(0, 400) : '', avisos };
}

/* --- 3. Entrada rapida por texto o voz ---------------------------------- */

export interface PeticionEntrada {
  frase: string;
  /** Tareas pendientes de hoy (y de ayer, por si se apunta tarde). */
  pendientes: { id: string; titulo: string }[];
}

export interface ExtraIA {
  titulo: string;
  minutos: number;
  pereza: PerezaCasa;
  zona: ZonaCasa;
}

export function mensajesEntrada(p: PeticionEntrada): Mensaje[] {
  return [
    {
      role: 'system',
      content: `Interpretas lo que una persona cuenta que acaba de hacer en casa (escrito o dictado por voz, con erratas) y lo conviertes en registros. Respondes SIEMPRE con un unico objeto json valido que cumple este JSON Schema, sin texto antes ni despues:
${schema(SCHEMA_ENTRADA)}

Reglas:
- "completadas": ids de la lista de pendientes que la frase dice que ya estan hechas. Empareja por significado ("los areneros" = "Recoger el arenero"), no por palabras exactas. Nunca inventes ids.
- "extras": lo que se ha hecho y NO esta en la lista, con titulo corto en infinitivo, minutos estimados, pereza y zona (${ZONAS}).
- Si algo se menciona como intencion o futuro ("luego friego"), NO lo incluyas.
${GUIA_PEREZA}`,
    },
    {
      role: 'user',
      content: `Pendientes:
${p.pendientes.map((x) => `- ${x.id}: ${x.titulo}`).join('\n') || '- (ninguna)'}

Frase: «${p.frase.trim().slice(0, 500)}»

Devuelve el json.`,
    },
  ];
}

export function leerEntrada(texto: string, p: PeticionEntrada): { completadas: string[]; extras: ExtraIA[] } {
  const r = parseJsonLoose(texto);
  const v = r.ok && r.value && typeof r.value === 'object' ? (r.value as Record<string, unknown>) : {};
  const validos = new Set(p.pendientes.map((x) => x.id));
  const completadas = [...new Set((Array.isArray(v.completadas) ? v.completadas : []).filter((x): x is string => typeof x === 'string' && validos.has(x)))];
  const extras: ExtraIA[] = [];
  for (const e of Array.isArray(v.extras) ? v.extras : []) {
    if (!e || typeof e !== 'object') continue;
    const x = e as Record<string, unknown>;
    const titulo = typeof x.titulo === 'string' ? x.titulo.trim().slice(0, 120) : '';
    const minutos = Math.round(Number(x.minutos));
    if (!titulo || !Number.isFinite(minutos) || minutos <= 0) continue;
    extras.push({ titulo, minutos: Math.min(minutos, 240), pereza: asPereza(x.pereza), zona: ZONAS_CASA.find((z) => z === x.zona) ?? 'general' });
  }
  return { completadas, extras: extras.slice(0, 10) };
}

/* --- 4. Cronista dominical ---------------------------------------------- */

export interface PeticionCronica {
  lunes: string;
  salud: number;
  diasBonus: number;
  personas: {
    id: PersonId;
    nombre: string;
    puntos: number;
    minutos: number;
    micro: number;
    tareas: number;
    kudosRecibidos: number;
    /** Lo mas pesado que hizo. */
    destacadas: string[];
    /** Lo pequeño y constante: "hizo la cama 6 de 7 dias". */
    constancia: string[];
    extras: string[];
  }[];
}

export function mensajesCronista(p: PeticionCronica): Mensaje[] {
  return [
    {
      role: 'system',
      content: `Eres el cronista de una casa compartida por una pareja. Cada domingo escribes un resumen breve de la semana para que los dos vean y agradezcan el trabajo del otro, sobre todo el invisible. Respondes SIEMPRE con un unico objeto json valido que cumple este JSON Schema, sin texto antes ni despues:
${schema(SCHEMA_CRONISTA)}

Reglas:
- Imparcial: dedica el mismo espacio y el mismo calor a las dos personas, aunque una haya sumado mas puntos.
- Valora por igual el esfuerzo pesado (puntos, tareas odiosas) y la constancia silenciosa (micro-tareas diarias, extras, cosas que nadie ve).
- Nombra cosas concretas de los datos; no inventes nada que no este.
- Nunca compares para reprochar ni digas quien "gano". Si el reparto esta desequilibrado, sugierelo en positivo para la semana que viene.
- Si la salud de la casa acabo por encima de 80, celebradlo como equipo.
${TONO}`,
    },
    {
      role: 'user',
      content: `Semana del ${p.lunes}. Salud de la casa al cierre: ${p.salud}/100. Dias con todas las diarias hechas: ${p.diasBonus}/7.
${p.personas
  .map(
    (x) => `- ${x.id} (${x.nombre}): ${x.puntos} puntos, ${x.minutos} min, ${x.tareas} tareas (${x.micro} micro-tareas), ${x.kudosRecibidos} gracias recibidas.
  Lo mas pesado: ${x.destacadas.join('; ') || 'nada'}
  Constancia: ${x.constancia.join('; ') || 'nada'}
  Extras: ${x.extras.join('; ') || 'ninguno'}`,
  )
  .join('\n')}

Devuelve el json.`,
    },
  ];
}

export function leerCronica(texto: string, p: PeticionCronica): { titulo: string; texto: string; destacados: Record<PersonId, string> } | null {
  const r = parseJsonLoose(texto);
  if (!r.ok || !r.value || typeof r.value !== 'object') return null;
  const v = r.value as Record<string, unknown>;
  if (typeof v.texto !== 'string' || !v.texto.trim()) return null;
  const ids = new Set(p.personas.map((x) => x.id));
  const destacados: Record<string, string> = {};
  if (v.destacados && typeof v.destacados === 'object') {
    for (const [k, d] of Object.entries(v.destacados as Record<string, unknown>)) {
      if (ids.has(k) && typeof d === 'string' && d.trim()) destacados[k] = d.trim().slice(0, 400);
    }
  }
  return {
    titulo: typeof v.titulo === 'string' && v.titulo.trim() ? v.titulo.trim().slice(0, 120) : 'La semana en casa',
    texto: v.texto.trim().slice(0, 4000),
    destacados,
  };
}

/* --- Validacion de las peticiones (lado servidor) ----------------------- */

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const esTexto = (v: unknown, max = 500): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

export function validarPeticionPlan(v: unknown): PeticionPlan | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as PeticionPlan;
  if (!ISO.test(p.lunes) || !Array.isArray(p.dias) || !p.dias.every((d) => ISO.test(d)) || p.dias.length > 7) return null;
  if (!Array.isArray(p.personas) || p.personas.length === 0 || p.personas.length > 4) return null;
  if (!Array.isArray(p.tareas) || p.tareas.length === 0 || p.tareas.length > 40) return null;
  if (!p.tareas.every((t) => esTexto(t.id, 80) && esTexto(t.nombre, 120) && Number.isFinite(t.minutos))) return null;
  return {
    lunes: p.lunes,
    dias: p.dias,
    personas: p.personas.map((x) => ({ id: String(x.id).slice(0, 40), nombre: String(x.nombre).slice(0, 40), fuera: Array.isArray(x.fuera) ? x.fuera.filter((d) => ISO.test(d)) : [] })),
    tareas: p.tareas.map((t) => ({ ...t, pereza: asPereza(t.pereza), puntos: Math.round(Number(t.puntos) || 0), vence: ISO.test(t.vence) ? t.vence : p.lunes })),
    cargaFija: p.cargaFija && typeof p.cargaFija === 'object' ? p.cargaFija : {},
    llevan: p.llevan && typeof p.llevan === 'object' ? p.llevan : {},
  };
}

export function validarPeticionEntrada(v: unknown): PeticionEntrada | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as PeticionEntrada;
  if (!esTexto(p.frase, 500) || !Array.isArray(p.pendientes) || p.pendientes.length > 60) return null;
  return { frase: p.frase, pendientes: p.pendientes.filter((x) => esTexto(x?.id, 120) && esTexto(x?.titulo, 120)) };
}

export function validarPeticionCronica(v: unknown): PeticionCronica | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as PeticionCronica;
  if (!ISO.test(p.lunes) || !Array.isArray(p.personas) || p.personas.length === 0 || p.personas.length > 4) return null;
  const lista = (xs: unknown) => (Array.isArray(xs) ? xs.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 120)).slice(0, 8) : []);
  return {
    lunes: p.lunes,
    salud: Math.round(Number(p.salud) || 0),
    diasBonus: Math.round(Number(p.diasBonus) || 0),
    personas: p.personas.map((x) => ({
      id: String(x.id).slice(0, 40),
      nombre: String(x.nombre).slice(0, 40),
      puntos: Math.round(Number(x.puntos) || 0),
      minutos: Math.round(Number(x.minutos) || 0),
      micro: Math.round(Number(x.micro) || 0),
      tareas: Math.round(Number(x.tareas) || 0),
      kudosRecibidos: Math.round(Number(x.kudosRecibidos) || 0),
      destacadas: lista(x.destacadas),
      constancia: lista(x.constancia),
      extras: lista(x.extras),
    })),
  };
}

