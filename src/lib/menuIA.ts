import type { AppData, Objetivo, PersonId, Recipe, Slot } from '../types.js';
import { SLOTS } from '../types.js';
import { addDays, rangeFrom } from './dates.js';
import { dinersFor, entriesFor } from './plan.js';
import { macrosDeReceta, redondearAporte } from './nutricion.js';
import { parseJsonLoose, parseRecipe } from './validate.js';

/**
 * Asistente de menus: la parte que no depende de la red.
 *
 * Todo lo que habla con la IA pasa por aqui para poder probarlo sin llamarla:
 * montar el mensaje, entender la respuesta (que nunca es del todo fiable) y
 * calcular cuanto le toca a cada uno. El servidor (`api/menu.ts`) y la pantalla
 * comparten este fichero.
 */

/* --- Huecos --------------------------------------------------------------- */

export interface Hueco {
  fecha: string;
  slot: Slot;
}

export interface HuecosPlan {
  /** Se pueden planificar. */
  libres: Hueco[];
  /** Ya tienen una comida puesta. Se respetan o se sustituyen, a eleccion. */
  ocupados: Hueco[];
  /** Nadie come en casa (viaje, cena fuera...). */
  bloqueados: Hueco[];
}

/**
 * Reparte los huecos de los proximos `dias` en libres, ocupados y bloqueados.
 * Con `slots` se limita a comidas o cenas.
 */
export function huecosDelPlan(data: AppData, inicio: string, dias: number, slots: Slot[] = SLOTS): HuecosPlan {
  const out: HuecosPlan = { libres: [], ocupados: [], bloqueados: [] };
  for (const fecha of rangeFrom(inicio, dias)) {
    for (const slot of SLOTS) {
      if (!slots.includes(slot)) continue;
      const hueco = { fecha, slot };
      if (dinersFor(data, fecha, slot).length === 0) out.bloqueados.push(hueco);
      else if (entriesFor(data.plan, fecha, slot).length > 0) out.ocupados.push(hueco);
      else out.libres.push(hueco);
    }
  }
  return out;
}

/* --- Peticion al modelo ---------------------------------------------------- */

export interface PersonaMenu {
  id: PersonId;
  name: string;
  objetivos?: Objetivo;
}

export interface PeticionEsbozo {
  huecos: Hueco[];
  personas: PersonaMenu[];
  /** Ingredientes que tienen que aparecer en varios platos. */
  estrella: string[];
  /** Restos de la nevera: se tienen que gastar si o si. */
  gastar: string[];
  evitar: string[];
  minutosMax?: number;
  /** Etiquetas de estilo: "rapido", "tupper", "vegetariano"... */
  estilo: string[];
  /** Recetas que ya tenemos y que puede reutilizar. */
  conocidas: { id: string; name: string }[];
  notas?: string;
}

export interface PlatoEsbozo {
  fecha: string;
  slot: Slot;
  nombre: string;
  resumen: string;
  /** Calorias de una racion normal, a ojo. */
  kcalAprox?: number;
  /** Si es una receta que ya existe. */
  recetaId?: string;
}

export interface Mensaje {
  role: 'system' | 'user';
  content: string;
}

const lista = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);

function textoObjetivo(o?: Objetivo): string {
  if (!o) return 'sin objetivo (comida normal y equilibrada)';
  const partes = [`${o.kcal} kcal`];
  if (o.prot) partes.push(`${o.prot} g de proteina`);
  if (o.hc) partes.push(`${o.hc} g de hidratos`);
  if (o.grasa) partes.push(`${o.grasa} g de grasa`);
  return `${partes.join(', ')} al dia`;
}

export function mensajesEsbozo(p: PeticionEsbozo): Mensaje[] {
  const estrella = lista(p.estrella);
  const gastar = lista(p.gastar);
  const evitar = lista(p.evitar);
  const estilo = lista(p.estilo);

  const system = `Eres un cocinero y nutricionista que planifica menus caseros para una pareja que vive en Espana. Respondes SIEMPRE con un unico objeto json valido, sin texto antes ni despues.

Formato de la respuesta (json):
{"platos":[{"fecha":"YYYY-MM-DD","slot":"comida"|"cena","nombre":"Nombre corto del plato","resumen":"Una frase: de que va y con que ingredientes principales","kcalAprox":620,"recetaId":"solo si reutilizas una receta de la lista de conocidas"}]}

Reglas:
- Un plato por cada hueco que te doy, ni mas ni menos, con su fecha y su slot exactos.
- No repitas platos ni la misma proteina dos veces seguidas. Mezcla carne, pescado, legumbre, huevo y verdura.
- Platos caseros, de supermercado normal, con nombres claros.
- La comida es mas contundente que la cena. kcalAprox es lo que tomaria UNA persona en una racion normal.
- Los ingredientes de "hay que gastar" tienen que usarse TODOS al menos una vez, preferiblemente en los primeros dias porque se estropean.
- Los ingredientes "estrella" tienen que aparecer en varios platos.
- Nunca uses nada de la lista de "evitar".
- Escribe en castellano.`;

  const conocidas = p.conocidas.length
    ? `\nRecetas que ya tenemos (puedes reutilizar alguna si encaja, poniendo su recetaId; no es obligatorio):\n${p.conocidas
        .map((r) => `- ${r.id}: ${r.name}`)
        .join('\n')}`
    : '';

  const user = `Planifica estos huecos:
${p.huecos.map((h) => `- ${h.fecha} ${h.slot}`).join('\n')}

Personas y objetivos diarios (el menu de cada dia debe acercarse a la media de los dos; las raciones se ajustan despues por persona):
${p.personas.map((x) => `- ${x.name}: ${textoObjetivo(x.objetivos)}`).join('\n')}

Ingredientes estrella: ${estrella.length ? estrella.join(', ') : 'ninguno'}
Hay que gastar si o si: ${gastar.length ? gastar.join(', ') : 'nada'}
Evitar: ${evitar.length ? evitar.join(', ') : 'nada'}
Tiempo maximo por plato: ${p.minutosMax ? `${p.minutosMax} minutos` : 'sin limite'}
Estilo: ${estilo.length ? estilo.join(', ') : 'variado'}${p.notas?.trim() ? `\nOtras indicaciones: ${p.notas.trim()}` : ''}${conocidas}

Devuelve el json.`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

export interface PeticionDetalle {
  plato: { nombre: string; resumen?: string };
  slot: Slot;
  comensales: number;
  /** Ingredientes que tiene que llevar si encajan (los de gastar y estrella). */
  usar: string[];
  evitar: string[];
  minutosMax?: number;
}

export function mensajesDetalle(p: PeticionDetalle): Mensaje[] {
  const system = `Eres un cocinero que escribe recetas caseras claras para una pareja en Espana. Respondes SIEMPRE con un unico objeto json valido, sin texto antes ni despues.

Formato (json):
{"name":"Nombre del plato","tags":["rapido"],"servings":2,"minutes":30,"ingredients":[{"name":"pechuga de pollo","qty":300,"unit":"g"}],"steps":"Un paso por linea.\\nOtro paso.","notes":"","nutricion":{"kcal":610,"prot":42,"hc":55,"grasa":22}}

Reglas:
- "servings" es el numero de raciones para las que estan las cantidades.
- Solo ingredientes principales. NADA de sal, pimienta, aceite, vinagre ni especias, que ya los tenemos.
- Nombra los ingredientes en singular y en castellano llano ("pechuga de pollo", "arroz", "brocoli", "calabacin"): la app los reconoce por el nombre y calcula con ellos.
- Las cantidades de carne, pescado, arroz y pasta van EN CRUDO. Unidades: g, kg, ml, l o ud.
- De referencia, una comida es mas o menos mitad proteina, un cuarto verdura y un cuarto hidrato; una cena, mitad verdura y un cuarto de cada.
- "nutricion" es lo que lleva UNA racion (kcal y gramos de proteina, hidratos y grasa).
- Pasos cortos y concretos, entre 3 y 7.
- Escribe en castellano.`;

  const user = `Receta: ${p.plato.nombre}${p.plato.resumen ? ` (${p.plato.resumen})` : ''}
Momento: ${p.slot}
Raciones: ${p.comensales}
${p.usar.length ? `Tiene que llevar, si encaja: ${p.usar.join(', ')}\n` : ''}${p.evitar.length ? `Evitar: ${p.evitar.join(', ')}\n` : ''}${p.minutosMax ? `Tiempo maximo: ${p.minutosMax} minutos\n` : ''}
Devuelve el json.`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/* --- Respuesta del modelo ------------------------------------------------- */

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Entiende la respuesta del esbozo. Nunca lanza: lo que no sirve se descarta
 * y se avisa. Solo valen los huecos que se pidieron, una vez cada uno.
 */
export function leerEsbozo(
  texto: string,
  huecos: Hueco[],
  conocidas: { id: string }[] = [],
): { platos: PlatoEsbozo[]; avisos: string[] } {
  const avisos: string[] = [];
  const parsed = parseJsonLoose(texto);
  if (!parsed.ok) return { platos: [], avisos: ['La IA no devolvio un json valido.'] };

  const v = parsed.value as { platos?: unknown } | unknown[];
  const bruto = Array.isArray(v) ? v : Array.isArray(v?.platos) ? v.platos : [];
  const pedidos = new Set(huecos.map((h) => `${h.fecha}|${h.slot}`));
  const idsConocidos = new Set(conocidas.map((c) => c.id));
  const vistos = new Set<string>();
  const platos: PlatoEsbozo[] = [];

  for (const x of bruto) {
    if (typeof x !== 'object' || x === null) continue;
    const o = x as Record<string, unknown>;
    const fecha = typeof o.fecha === 'string' ? o.fecha.trim() : '';
    const slot = o.slot === 'comida' || o.slot === 'cena' ? o.slot : null;
    const nombre = typeof o.nombre === 'string' ? o.nombre.trim() : '';
    if (!ISO_RE.test(fecha) || !slot || !nombre) continue;
    const clave = `${fecha}|${slot}`;
    if (!pedidos.has(clave) || vistos.has(clave)) continue;
    vistos.add(clave);

    const kcal = typeof o.kcalAprox === 'number' ? o.kcalAprox : Number(o.kcalAprox);
    const recetaId = typeof o.recetaId === 'string' && idsConocidos.has(o.recetaId) ? o.recetaId : undefined;
    platos.push({
      fecha,
      slot,
      nombre: nombre.slice(0, 120),
      resumen: typeof o.resumen === 'string' ? o.resumen.trim().slice(0, 240) : '',
      kcalAprox: Number.isFinite(kcal) && kcal > 0 && kcal < 3000 ? Math.round(kcal) : undefined,
      recetaId,
    });
  }

  const faltan = huecos.filter((h) => !vistos.has(`${h.fecha}|${h.slot}`)).length;
  if (faltan > 0) avisos.push(`La IA no propuso ${faltan} ${faltan === 1 ? 'hueco' : 'huecos'}.`);
  platos.sort((a, b) => a.fecha.localeCompare(b.fecha) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  return { platos, avisos };
}

/** Entiende la receta detallada. Devuelve null si no hay nada aprovechable. */
export function leerReceta(texto: string, ids: Set<string>): Recipe | null {
  const parsed = parseJsonLoose(texto);
  if (!parsed.ok) return null;
  const crudo = parsed.value;
  if (typeof crudo !== 'object' || crudo === null) return null;
  const receta = parseRecipe({ ...(crudo as object), id: '' }, ids);
  if (!receta || receta.ingredients.length === 0) return null;
  return receta;
}

/* --- Raciones por persona -------------------------------------------------- */

/** Parte de las calorias del dia que se toma en cada momento. */
export const REPARTO_SLOT: Record<Slot, number> = { comida: 0.4, cena: 0.3 };

const MIN_RACION = 0.5;
const MAX_RACION = 1.75;

/**
 * Cuanto le toca de una receta a cada persona, respecto a una racion base.
 *
 * Si la receta da `kcalPorRacion` y a la persona le tocan `objetivo * reparto`
 * calorias en ese momento, su racion es el cociente. Se acota (nadie se come
 * un tercio de plato ni dos y medio) y se redondea al cuarto.
 */
export function racionesPorPersona(
  personas: PersonaMenu[],
  slot: Slot,
  kcalPorRacion: number | undefined,
): Record<PersonId, number> {
  const out: Record<PersonId, number> = {};
  for (const p of personas) {
    if (!p.objetivos || !kcalPorRacion || kcalPorRacion <= 0) {
      out[p.id] = 1;
      continue;
    }
    const bruto = (p.objetivos.kcal * REPARTO_SLOT[slot]) / kcalPorRacion;
    const acotado = Math.min(MAX_RACION, Math.max(MIN_RACION, bruto));
    out[p.id] = Math.round(acotado * 4) / 4;
  }
  return out;
}

/** Calorias por racion de una receta: la del catalogo si fia, si no la de la IA. */
export function kcalDeReceta(receta: Recipe): number | undefined {
  const n = macrosDeReceta(receta);
  if (n.cobertura >= 0.66) return redondearAporte(n.porRacion).kcal;
  return receta.nutricionIA?.kcal;
}

/**
 * Calorias que tomaria cada persona un dia, sumando las raciones que le tocan.
 * `kcalPlato` da las calorias por racion de cada plato (por fecha|slot).
 */
export function kcalDelDia(
  platos: { slot: Slot; kcal?: number; raciones: Record<PersonId, number> }[],
  personas: PersonaMenu[],
): Record<PersonId, number> {
  const out: Record<PersonId, number> = {};
  for (const p of personas) {
    out[p.id] = Math.round(platos.reduce((t, pl) => t + (pl.kcal ?? 0) * (pl.raciones[p.id] ?? 1), 0));
  }
  return out;
}

/** Primer dia posible para planificar: hoy, mañana o el lunes que viene. */
export function inicioSugerido(hoy: string, opcion: 'hoy' | 'manana' | 'lunes'): string {
  if (opcion === 'hoy') return hoy;
  if (opcion === 'manana') return addDays(hoy, 1);
  const d = new Date(`${hoy}T12:00:00`);
  const hastaLunes = (8 - d.getDay()) % 7 || 7;
  return addDays(hoy, hastaLunes);
}

/* --- Entrada del servidor -------------------------------------------------- */

const MAX_HUECOS = 28;

const texto = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function textos(v: unknown, max: number, items: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => texto(x, max))
    .filter(Boolean)
    .slice(0, items);
}

function entero(v: unknown, min: number, max: number): number | undefined {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : undefined;
}

function persona(v: unknown): PersonaMenu | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const id = texto(o.id, 40);
  const name = texto(o.name, 40);
  if (!id || !name) return null;
  const ob = typeof o.objetivos === 'object' && o.objetivos !== null ? (o.objetivos as Record<string, unknown>) : null;
  const kcal = ob ? entero(ob.kcal, 500, 8000) : undefined;
  return {
    id,
    name,
    objetivos: kcal
      ? { kcal, prot: entero(ob?.prot, 1, 600), hc: entero(ob?.hc, 1, 1000), grasa: entero(ob?.grasa, 1, 500) }
      : undefined,
  };
}

/** Lo que llega del movil no se fia: se recorta, se acota y se limpia. */
export function validarEsbozo(v: unknown): PeticionEsbozo | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;

  const huecos: Hueco[] = (Array.isArray(o.huecos) ? o.huecos : [])
    .map((h): Hueco | null => {
      if (typeof h !== 'object' || h === null) return null;
      const x = h as Record<string, unknown>;
      return typeof x.fecha === 'string' && ISO_RE.test(x.fecha) && (x.slot === 'comida' || x.slot === 'cena')
        ? { fecha: x.fecha, slot: x.slot }
        : null;
    })
    .filter((h): h is Hueco => h !== null)
    .slice(0, MAX_HUECOS);
  if (huecos.length === 0) return null;

  const personas = (Array.isArray(o.personas) ? o.personas : [])
    .map(persona)
    .filter((p): p is PersonaMenu => p !== null)
    .slice(0, 4);
  if (personas.length === 0) return null;

  const conocidas = (Array.isArray(o.conocidas) ? o.conocidas : [])
    .map((c) => {
      const x = typeof c === 'object' && c !== null ? (c as Record<string, unknown>) : {};
      return { id: texto(x.id, 60), name: texto(x.name, 80) };
    })
    .filter((c) => c.id && c.name)
    .slice(0, 80);

  return {
    huecos,
    personas,
    estrella: textos(o.estrella, 60, 20),
    gastar: textos(o.gastar, 60, 20),
    evitar: textos(o.evitar, 60, 20),
    minutosMax: entero(o.minutosMax, 5, 240),
    estilo: textos(o.estilo, 40, 8),
    conocidas,
    notas: texto(o.notas, 300) || undefined,
  };
}

export function validarDetalle(v: unknown): PeticionDetalle | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const plato = typeof o.plato === 'object' && o.plato !== null ? (o.plato as Record<string, unknown>) : null;
  const nombre = texto(plato?.nombre, 120);
  if (!nombre || (o.slot !== 'comida' && o.slot !== 'cena')) return null;
  return {
    plato: { nombre, resumen: texto(plato?.resumen, 240) || undefined },
    slot: o.slot,
    comensales: entero(o.comensales, 1, 8) ?? 2,
    usar: textos(o.usar, 60, 20),
    evitar: textos(o.evitar, 60, 20),
    minutosMax: entero(o.minutosMax, 5, 240),
  };
}
