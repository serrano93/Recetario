import { CADENCIAS_CASA, COLORES_PROYECTO, CURRENT_VERSION, SLOTS, TIPOS_PROYECTO, ZONAS_CASA } from '../types.js';
import type {
  AjustesGoogle,
  CanjeCasa,
  CronicaCasa,
  PausaCasa,
  PerezaCasa,
  RecompensaCasa,
  RegistroCasa,
  TareaCasa,
  AppData,
  Gasto,
  Ingredient,
  ManualItem,
  Objetivo,
  Pieza,
  Proyecto,
  Person,
  PersonId,
  PlanEntry,
  PlanEvent,
  Recipe,
  Slot,
  Tombstone,
  EstadoCompra,
  EstadoProyecto,
  TipoPieza,
} from '../types.js';
import { DESPENSA_POR_DEFECTO } from './ingredients.js';
import { today } from './dates.js';

/**
 * Saneado de datos que vienen de fuera (import de JSON, respuesta de una IA,
 * fila de Supabase). Nunca lanza por un campo suelto: descarta lo que no
 * entiende y rellena lo que falta, para que un JSON imperfecto siga cargando.
 */

export interface ValidationResult {
  data: AppData;
  /** Avisos legibles sobre lo que se ha corregido o descartado. */
  warnings: string[];
}

let contador = 0;
export function newId(prefix = 'id'): string {
  contador += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${contador.toString(36)}${rand}`;
}

function asString(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const n = Number(v.replace(',', '.'));
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asStringArray(v: unknown): string[] {
  return asArray(v).map((x) => asString(x)).filter(Boolean);
}

function asSlots(v: unknown): Slot[] {
  return asStringArray(v)
    .map((s) => s.toLowerCase().trim())
    .filter((s): s is Slot => (SLOTS as string[]).includes(s));
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function asDate(v: unknown, fallback: string): string {
  const s = asString(v).trim();
  return ISO_RE.test(s) ? s : fallback;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseIngredient(v: unknown): Ingredient | null {
  if (typeof v === 'string') {
    const name = v.trim();
    return name ? { name } : null;
  }
  if (!isRecord(v)) return null;
  const name = asString(v.name ?? v.nombre).trim();
  if (!name) return null;
  const qty = asNumber(v.qty ?? v.cantidad);
  const unit = asString(v.unit ?? v.unidad).trim() || undefined;
  const ing: Ingredient = { name };
  if (qty !== undefined && qty > 0) ing.qty = qty;
  if (unit) ing.unit = unit;
  if (v.basico === true) ing.basico = true;
  return ing;
}

/**
 * Valoraciones: solo de gente que existe, y en medias estrellas de 0 a 5.
 * Un JSON de fuera puede traer 7, "muy buena" o a un tercero.
 */
function parseRatings(v: unknown, peopleIds: Set<string>): Record<string, number> | undefined {
  if (!isRecord(v)) return undefined;
  const out: Record<string, number> = {};
  for (const [id, valor] of Object.entries(v)) {
    if (!peopleIds.has(id)) continue;
    const n = asNumber(valor);
    if (n === undefined || n < 0) continue;
    out[id] = Math.min(5, Math.round(n * 2) / 2);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Un numero positivo y razonable, o nada. */
function positivo(v: unknown, max: number): number | undefined {
  const n = asNumber(v);
  return n !== undefined && n > 0 && n <= max ? Math.round(n) : undefined;
}

function parseObjetivos(v: unknown): Objetivo | undefined {
  if (!isRecord(v)) return undefined;
  const kcal = positivo(v.kcal, 8000);
  if (!kcal) return undefined;
  return {
    kcal,
    prot: positivo(v.prot, 600),
    hc: positivo(v.hc, 1000),
    grasa: positivo(v.grasa, 500),
  };
}

function parsePerson(v: unknown, i: number): Person | null {
  if (!isRecord(v)) return null;
  const name = asString(v.name ?? v.nombre).trim();
  if (!name) return null;
  return {
    id: asString(v.id).trim() || newId('p'),
    name,
    color: asString(v.color).trim() || (i === 0 ? '#3a4425' : '#b4532f'),
    objetivos: parseObjetivos(v.objetivos),
  };
}

/** Raciones por persona: de un cuarto de racion a tres, en pasos de 0,25. */
function parseRaciones(v: unknown, peopleIds: Set<string>): Record<string, number> | undefined {
  if (!isRecord(v)) return undefined;
  const out: Record<string, number> = {};
  for (const [id, valor] of Object.entries(v)) {
    if (!peopleIds.has(id)) continue;
    const n = asNumber(valor);
    if (n === undefined || n <= 0) continue;
    out[id] = Math.min(3, Math.max(0.25, Math.round(n * 4) / 4));
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseNutricionIA(v: unknown): Recipe['nutricionIA'] {
  if (!isRecord(v)) return undefined;
  const kcal = positivo(v.kcal, 5000);
  if (!kcal) return undefined;
  const g = (x: unknown) => {
    const n = asNumber(x);
    return n !== undefined && n >= 0 && n <= 1000 ? Math.round(n) : 0;
  };
  return { kcal, prot: g(v.prot), hc: g(v.hc), grasa: g(v.grasa) };
}

export function parseRecipe(v: unknown, peopleIds: Set<string>): Recipe | null {
  if (!isRecord(v)) return null;
  const name = asString(v.name ?? v.nombre).trim();
  if (!name) return null;
  const servings = asNumber(v.servings ?? v.raciones);
  const minutes = asNumber(v.minutes ?? v.minutos);
  return {
    id: asString(v.id).trim() || newId('r'),
    name,
    tags: asStringArray(v.tags ?? v.etiquetas),
    servings: servings && servings > 0 ? servings : 2,
    minutes: minutes && minutes > 0 ? minutes : undefined,
    ingredients: asArray(v.ingredients ?? v.ingredientes)
      .map(parseIngredient)
      .filter((x): x is Ingredient => x !== null),
    steps: asString(v.steps ?? v.pasos),
    notes: asString(v.notes ?? v.notas) || undefined,
    nutricionIA: parseNutricionIA(v.nutricionIA ?? v.nutricion),
    fits: asSlots(v.fits ?? v.encaja),
    favorite: v.favorite === true || v.favorita === true ? true : undefined,
    ratings: parseRatings(v.ratings ?? v.valoraciones, peopleIds),
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

export function parseEntry(v: unknown, peopleIds: Set<string>): PlanEntry | null {
  if (!isRecord(v)) return null;
  const date = asString(v.date ?? v.fecha).trim();
  if (!ISO_RE.test(date)) return null;
  const slot = asSlots([v.slot ?? v.momento])[0];
  if (!slot) return null;

  const people = asStringArray(v.people ?? v.personas).filter((id) => peopleIds.has(id));
  const recipeId = asString(v.recipeId ?? v.receta).trim() || undefined;
  const text = asString(v.text ?? v.texto).trim() || undefined;
  if (!recipeId && !text) return null;

  return {
    id: asString(v.id).trim() || newId('e'),
    date,
    slot,
    people: people.length ? people : [...peopleIds],
    recipeId,
    text,
    raciones: parseRaciones(v.raciones, peopleIds),
    done: v.done === true || v.hecho === true ? true : undefined,
    batch: v.batch === true || v.tanda === true ? true : undefined,
    leftoverOf: asString(v.leftoverOf ?? v.sobrasDe).trim() || undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

function parseEvent(v: unknown, peopleIds: Set<string>): PlanEvent | null {
  if (!isRecord(v)) return null;
  const title = asString(v.title ?? v.titulo).trim();
  if (!title) return null;
  const from = asDate(v.from ?? v.desde, today());
  const to = asDate(v.to ?? v.hasta, from);
  return {
    id: asString(v.id).trim() || newId('ev'),
    title,
    people: asStringArray(v.people ?? v.personas).filter((id) => peopleIds.has(id)),
    from,
    to: to < from ? from : to,
    blocks: asSlots(v.blocks ?? v.bloquea),
    notes: asString(v.notes ?? v.notas) || undefined,
    origen: v.origen === 'google' ? 'google' : undefined,
    externalId: asString(v.externalId).trim() || undefined,
    importadoPor: asString(v.importadoPor).trim() || undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

/** Ajustes de Google. Nunca lleva secretos: los tokens viven en el servidor. */
function parseGoogle(v: unknown): AjustesGoogle | undefined {
  if (!isRecord(v)) return undefined;
  const reglas = isRecord(v.reglas) ? v.reglas : {};
  const hora = (x: unknown, porDefecto: string) => {
    const s = asString(x).trim();
    return /^\d{2}:\d{2}$/.test(s) ? s : porDefecto;
  };
  return {
    leer: v.leer !== false,
    escribir: v.escribir === true,
    horaComida: hora(v.horaComida, '14:00'),
    horaCena: hora(v.horaCena, '21:00'),
    reglas: {
      todoElDia: asStringArray(reglas.todoElDia),
      bloqueaComida: asStringArray(reglas.bloqueaComida),
      bloqueaCena: asStringArray(reglas.bloqueaCena),
    },
    ignorados: asStringArray(v.ignorados),
    calendarios: isRecord(v.calendarios)
      ? Object.fromEntries(
          Object.entries(v.calendarios).map(([k, x]) => [
            k,
            x === 'ignorar' ? ('ignorar' as const) : asStringArray(x),
          ]),
        )
      : undefined,
    vistos: asArray(v.vistos)
      .map((x) =>
        isRecord(x) && asString(x.id)
          ? { id: asString(x.id), nombre: asString(x.nombre), cuenta: asString(x.cuenta) }
          : null,
      )
      .filter((x): x is { id: string; nombre: string; cuenta: string } => x !== null),
    ultimaSync: asString(v.ultimaSync) || undefined,
  };
}

function parseManual(v: unknown): ManualItem | null {
  if (typeof v === 'string') {
    const name = v.trim();
    return name ? { id: newId('c'), name } : null;
  }
  if (!isRecord(v)) return null;
  const name = asString(v.name ?? v.nombre).trim();
  if (!name) return null;
  const qty = asNumber(v.qty ?? v.cantidad);
  return {
    id: asString(v.id).trim() || newId('c'),
    name,
    qty: qty && qty > 0 ? qty : undefined,
    unit: asString(v.unit ?? v.unidad).trim() || undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

/**
 * Gastos de la casa. La gente a la que se imputa o que pago tiene que existir
 * (o ser 'conjunta'); si el JSON trae a alguien desconocido, se descarta a esa
 * persona pero se conserva el gasto con lo que quede. Sin imputacion valida o
 * sin cantidad, el gasto no significa nada y se tira.
 */
function parseGasto(v: unknown, peopleIds: Set<string>): Gasto | null {
  if (!isRecord(v)) return null;
  const concepto = asString(v.concepto ?? v.nombre ?? v.descripcion).trim();
  if (!concepto) return null;
  const cantidad = asNumber(v.cantidad ?? v.importe ?? v.amount);
  if (cantidad === undefined || cantidad <= 0) return null;
  const pagadoPor = asString(v.pagadoPor ?? v.pagador ?? v.pagado_por ?? v.quienPago).trim();
  const esConjunta = pagadoPor === 'conjunta' || pagadoPor === 'los dos' || pagadoPor === 'ambos';
  const pagadorValido = esConjunta || peopleIds.has(pagadoPor);
  if (!pagadorValido) return null;

  const crudo = asArray(v.imputadoA ?? v.imputado_a ?? v.imputarA ?? v.para ?? v.aQuien);
  // Si no se dice, por defecto es de los dos: es la pestana de gastos comunes.
  const imputadoA = (crudo.length > 0 ? crudo : [...peopleIds])
    .map((x) => asString(x).trim())
    .filter((id) => peopleIds.has(id));
  if (imputadoA.length === 0) return null;

  return {
    id: asString(v.id).trim() || newId('g'),
    fecha: asDate(v.fecha ?? v.date, today()),
    concepto,
    cantidad,
    pagadoPor: esConjunta ? 'conjunta' : (pagadoPor as PersonId),
    imputadoA,
    ajuste: v.ajuste === true || v.liquidacion === true ? true : undefined,
    proyecto: corto(v.proyecto, 80),
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

/* --- Planes --------------------------------------------------------------- */

const ESTADOS_PROYECTO: EstadoProyecto[] = ['idea', 'en-marcha', 'hecho'];
const TIPOS_PIEZA: TipoPieza[] = [
  'tarea', 'parada', 'reserva', 'compra', 'idea', 'aportacion', 'medida', 'foto', 'enlace',
];
const ESTADOS_COMPRA: EstadoCompra[] = ['idea', 'elegido', 'pedido', 'en-casa'];

/** Solo se admiten enlaces http(s): lo demas (javascript:, data:) no se guarda. */
function asUrl(v: unknown): string | undefined {
  const s = asString(v).trim();
  if (!s || s.length > 2000) return undefined;
  try {
    const u = new URL(s);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Euros no negativos con dos decimales. */
function asEuros(v: unknown): number | undefined {
  const n = asNumber(v);
  return n !== undefined && n >= 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : undefined;
}

const corto = (v: unknown, max: number): string | undefined => asString(v).trim().slice(0, max) || undefined;

export function parseProyecto(v: unknown): Proyecto | null {
  if (!isRecord(v)) return null;
  const titulo = corto(v.titulo ?? v.title ?? v.nombre, 120);
  if (!titulo) return null;
  const tipo = TIPOS_PROYECTO.find((t) => t === v.tipo) ?? 'libre';
  const estado = ESTADOS_PROYECTO.find((e) => e === v.estado) ?? 'idea';
  const color = COLORES_PROYECTO.find((c) => c === v.color) ?? 'oliva';
  const desde = ISO_RE.test(asString(v.desde)) ? asString(v.desde) : undefined;
  const hasta = ISO_RE.test(asString(v.hasta)) ? asString(v.hasta) : undefined;
  return {
    id: asString(v.id).trim() || newId('pr'),
    tipo,
    titulo,
    estado,
    color,
    desde,
    hasta: desde && hasta && hasta < desde ? desde : hasta,
    presupuesto: asEuros(v.presupuesto),
    objetivoAhorro: asEuros(v.objetivoAhorro),
    portada: asUrl(v.portada),
    notas: corto(v.notas, 4000),
    eventoId: corto(v.eventoId, 80),
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

export function parsePieza(v: unknown, peopleIds: Set<string>): Pieza | null {
  if (!isRecord(v)) return null;
  const proyectoId = asString(v.proyectoId).trim();
  const titulo = corto(v.titulo ?? v.title ?? v.nombre, 160);
  if (!proyectoId || !titulo) return null;
  const tipo = TIPOS_PIEZA.find((t) => t === v.tipo);
  if (!tipo) return null;
  const nivel = asNumber(v.nivel);
  const orden = asNumber(v.orden);
  const quien = asString(v.quien).trim();
  const hora = asString(v.hora).trim();
  return {
    id: asString(v.id).trim() || newId('pz'),
    proyectoId,
    tipo,
    titulo,
    hecho: v.hecho === true ? true : undefined,
    notas: corto(v.notas, 4000),
    fecha: ISO_RE.test(asString(v.fecha)) ? asString(v.fecha) : undefined,
    hora: /^\d{2}:\d{2}$/.test(hora) ? hora : undefined,
    lugar: corto(v.lugar, 160),
    url: asUrl(v.url),
    imagen: asUrl(v.imagen),
    precio: asEuros(v.precio),
    estado: ESTADOS_COMPRA.find((e) => e === v.estado),
    zona: corto(v.zona, 60),
    quien: quien === 'compartido' || peopleIds.has(quien) ? quien : undefined,
    nivel: nivel !== undefined && nivel >= 1 && nivel <= 3 ? Math.round(nivel) : undefined,
    valoraciones: parseRatings(v.valoraciones, peopleIds),
    orden: orden !== undefined && Number.isFinite(orden) ? orden : undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

/* --- Casa ----------------------------------------------------------------- */

/** 1,2 -> 1; 1,6 -> 1,5; 3 -> 2. Cualquier numero cae en el escalon mas cercano. */
export function asPereza(v: unknown): PerezaCasa {
  const n = asNumber(v) ?? 1;
  if (n >= 1.75) return 2;
  if (n >= 1.25) return 1.5;
  return 1;
}

function asMinutos(v: unknown, fallback: number): number {
  const n = asNumber(v);
  return n !== undefined && n > 0 ? Math.min(Math.round(n), 600) : fallback;
}

export function parseTareaCasa(v: unknown): TareaCasa | null {
  if (!isRecord(v)) return null;
  const nombre = corto(v.nombre ?? v.titulo ?? v.name, 120);
  if (!nombre) return null;
  const cadencia = CADENCIAS_CASA.find((c) => c === v.cadencia) ?? 'semanal';
  const dias = asNumber(v.cadaDias);
  const cadaDias = cadencia === 'diaria' ? 1 : cadencia === 'semanal' ? 7 : dias && dias >= 2 ? Math.min(Math.round(dias), 365) : 30;
  return {
    id: asString(v.id).trim() || newId('tc'),
    nombre,
    zona: ZONAS_CASA.find((z) => z === v.zona) ?? 'general',
    minutos: asMinutos(v.minutos, 10),
    pereza: asPereza(v.pereza),
    cadencia,
    cadaDias,
    pausada: v.pausada === true ? true : undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

function parseKudos(v: unknown, peopleIds: Set<string>): Record<string, string> | undefined {
  if (!isRecord(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, at] of Object.entries(v)) {
    // '' = gracias retiradas. Se guarda (no se borra la clave) para que la fusion no las resucite.
    if (peopleIds.has(k) && typeof at === 'string') out[k] = at;
  }
  return Object.keys(out).length ? out : undefined;
}

export function parseRegistroCasa(v: unknown, peopleIds: Set<string>): RegistroCasa | null {
  if (!isRecord(v)) return null;
  const titulo = corto(v.titulo ?? v.nombre, 120);
  const fecha = asString(v.fecha);
  if (!titulo || !ISO_RE.test(fecha)) return null;
  const hechoPor = asString(v.hechoPor).trim();
  const hechoEn = asString(v.hechoEn).trim();
  const hecho = peopleIds.has(hechoPor);
  return {
    id: asString(v.id).trim() || newId('rc'),
    tareaId: corto(v.tareaId, 80),
    titulo,
    zona: ZONAS_CASA.find((z) => z === v.zona) ?? 'general',
    fecha,
    minutos: asMinutos(v.minutos, 10),
    pereza: asPereza(v.pereza),
    para: peopleIds.has(asString(v.para)) ? asString(v.para) : undefined,
    hechoPor: hecho ? hechoPor : undefined,
    hechoEn: hecho && !Number.isNaN(Date.parse(hechoEn)) ? hechoEn : hecho ? `${fecha}T12:00:00.000Z` : undefined,
    extra: v.extra === true ? true : undefined,
    noAplica:
      !hecho && isRecord(v.noAplica) && peopleIds.has(asString(v.noAplica.por)) && !Number.isNaN(Date.parse(asString(v.noAplica.en)))
        ? { por: asString(v.noAplica.por), en: asString(v.noAplica.en) }
        : undefined,
    kudos: parseKudos(v.kudos, peopleIds),
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

export function parseRecompensaCasa(v: unknown): RecompensaCasa | null {
  if (!isRecord(v)) return null;
  const titulo = corto(v.titulo, 80);
  const coste = asNumber(v.coste);
  if (!titulo || coste === undefined || coste <= 0) return null;
  return {
    id: asString(v.id).trim() || newId('rw'),
    titulo,
    coste: Math.round(coste),
    emoji: corto(v.emoji, 8),
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

export function parseCanjeCasa(v: unknown, peopleIds: Set<string>): CanjeCasa | null {
  if (!isRecord(v)) return null;
  const quien = asString(v.quien).trim();
  const titulo = corto(v.titulo, 80);
  const coste = asNumber(v.coste);
  const fecha = asString(v.fecha);
  if (!peopleIds.has(quien) || !titulo || coste === undefined || !ISO_RE.test(fecha)) return null;
  return {
    id: asString(v.id).trim() || newId('cj'),
    recompensaId: asString(v.recompensaId).trim(),
    titulo,
    coste: Math.max(0, Math.round(coste)),
    quien,
    fecha,
    usado: v.usado === true ? true : undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

export function parseCronicaCasa(v: unknown, peopleIds: Set<string>): CronicaCasa | null {
  if (!isRecord(v)) return null;
  const semana = asString(v.semana);
  const texto = corto(v.texto, 4000);
  if (!ISO_RE.test(semana) || !texto) return null;
  const destacados: Record<string, string> = {};
  if (isRecord(v.destacados)) {
    for (const [k, t] of Object.entries(v.destacados)) {
      const d = corto(t, 400);
      if (peopleIds.has(k) && d) destacados[k] = d;
    }
  }
  return {
    id: asString(v.id).trim() || `cr_${semana}`,
    semana,
    titulo: corto(v.titulo, 120) ?? 'La semana en casa',
    texto,
    destacados: Object.keys(destacados).length ? destacados : undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

export function parsePausaCasa(v: unknown): PausaCasa | null {
  if (!isRecord(v)) return null;
  let desde = asString(v.desde);
  let hasta = asString(v.hasta);
  if (!ISO_RE.test(desde) || !ISO_RE.test(hasta)) return null;
  if (hasta < desde) [desde, hasta] = [hasta, desde];
  return {
    id: asString(v.id).trim() || `pz_${desde}`,
    desde,
    hasta,
    motivo: corto(v.motivo, 80) || undefined,
    updatedAt: asString(v.updatedAt) || undefined,
  };
}

function parseTombstones(v: unknown): Tombstone[] {
  return asArray(v)
    .map((x) => {
      if (!isRecord(x)) return null;
      const id = asString(x.id).trim();
      const at = asString(x.at).trim();
      return id && at ? { id, at } : null;
    })
    .filter((x): x is Tombstone => x !== null);
}

/** Convierte cualquier cosa en un `AppData` valido, contando lo que se descarto. */
export function sanitize(input: unknown): ValidationResult {
  const warnings: string[] = [];
  const raw = isRecord(input) ? input : {};
  if (!isRecord(input)) warnings.push('El JSON no era un objeto; se ha cargado un recetario vacío.');

  let people = asArray(raw.people ?? raw.personas)
    .map(parsePerson)
    .filter((x): x is Person => x !== null);

  if (people.length === 0) {
    people = defaultPeople();
    warnings.push('No había personas válidas; se han restaurado Javi y Andrea.');
  }
  const peopleIds = new Set(people.map((p) => p.id));

  const recipesRaw = asArray(raw.recipes ?? raw.recetas);
  const recipes = recipesRaw.map((v) => parseRecipe(v, peopleIds)).filter((x): x is Recipe => x !== null);
  if (recipes.length < recipesRaw.length) {
    warnings.push(`Se descartaron ${recipesRaw.length - recipes.length} recetas sin nombre.`);
  }
  const recipeIds = new Set(recipes.map((r) => r.id));

  const planRaw = asArray(raw.plan);
  let plan = planRaw.map((v) => parseEntry(v, peopleIds)).filter((x): x is PlanEntry => x !== null);
  const huerfanas = plan.filter((e) => e.recipeId && !recipeIds.has(e.recipeId));
  if (huerfanas.length) {
    // La receta ya no existe: se conserva la comida como texto libre en vez de perderla.
    plan = plan.map((e) =>
      e.recipeId && !recipeIds.has(e.recipeId)
        ? { ...e, recipeId: undefined, text: e.text ?? 'receta eliminada' }
        : e,
    );
    warnings.push(`${huerfanas.length} comidas apuntaban a recetas inexistentes; se dejaron como texto.`);
  }
  if (plan.length < planRaw.length) {
    warnings.push(`Se descartaron ${planRaw.length - plan.length} comidas mal formadas.`);
  }

  const eventsRaw = asArray(raw.events ?? raw.eventos ?? raw.planes);
  const events = eventsRaw.map((v) => parseEvent(v, peopleIds)).filter((x): x is PlanEvent => x !== null);
  if (events.length < eventsRaw.length) {
    warnings.push(`Se descartaron ${eventsRaw.length - events.length} planes sin título.`);
  }

  const compra = asArray(raw.compra ?? raw.shopping)
    .map(parseManual)
    .filter((x): x is ManualItem => x !== null);

  const proyectos = asArray(raw.proyectos)
    .map(parseProyecto)
    .filter((x): x is Proyecto => x !== null);
  const idsProyecto = new Set(proyectos.map((p) => p.id));
  // Una pieza sin plan no se puede ver en ningun sitio: no tiene sentido guardarla.
  const piezas = asArray(raw.piezas)
    .map((v) => parsePieza(v, peopleIds))
    .filter((x): x is Pieza => x !== null && idsProyecto.has(x.proyectoId));

  const lista = <T,>(v: unknown, fn: (x: unknown) => T | null): T[] =>
    asArray(v)
      .map(fn)
      .filter((x): x is T => x !== null);
  const tareasCasa = lista(raw.tareasCasa, parseTareaCasa);
  const registrosCasa = lista(raw.registrosCasa, (x) => parseRegistroCasa(x, peopleIds));
  const recompensasCasa = lista(raw.recompensasCasa, parseRecompensaCasa);
  const canjesCasa = lista(raw.canjesCasa, (x) => parseCanjeCasa(x, peopleIds));
  const cronicasCasa = lista(raw.cronicasCasa, (x) => parseCronicaCasa(x, peopleIds));
  const pausasCasa = lista(raw.pausasCasa, parsePausaCasa);

  const gastosRaw = asArray(raw.gastos);
  const gastos = gastosRaw.map((v) => parseGasto(v, peopleIds)).filter((x): x is Gasto => x !== null);
  if (gastos.length < gastosRaw.length) {
    warnings.push(`Se descartaron ${gastosRaw.length - gastos.length} gastos mal formados.`);
  }

  const despensaRaw = raw.despensa ?? raw.pantry;
  const despensa = despensaRaw === undefined ? [...DESPENSA_POR_DEFECTO] : asStringArray(despensaRaw);

  return {
    warnings,
    data: {
      version: CURRENT_VERSION,
      people,
      recipes,
      plan,
      events,
      compra,
      proyectos,
      piezas,
      tareasCasa,
      registrosCasa,
      recompensasCasa,
      canjesCasa,
      cronicasCasa,
      pausasCasa,
      gastos,
      porConfirmar: asArray(raw.porConfirmar)
        .map((v) => parseGasto(v, peopleIds))
        .filter((x): x is Gasto => x !== null),
      deleted: parseTombstones(raw.deleted),
      integraciones: isRecord(raw.integraciones)
        ? { google: parseGoogle(raw.integraciones.google) }
        : undefined,
      compradosIds: asStringArray(raw.compradosIds ?? raw.comprados),
      despensa,
      updatedAt: asString(raw.updatedAt) || new Date().toISOString(),
    },
  };
}

/**
 * Saneado de un documento PARCIAL, para el modo fusionar del import.
 *
 * Pedirle a una IA que devuelva el documento entero se rompe en cuanto el
 * recetario crece: trunca, se inventa ids o pierde recetas. Con esto puede
 * devolver solo lo que cambia, por ejemplo `{"recipes": [...]}`.
 *
 * Solo se miran las claves presentes: lo que no venga, no se toca.
 */
export function sanitizePartial(
  input: unknown,
  peopleIds: Set<string>,
): { patch: Partial<AppData>; warnings: string[]; counts: Record<string, number> } {
  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  const patch: Partial<AppData> = {};
  if (!isRecord(input)) {
    return { patch, warnings: ['El JSON no era un objeto.'], counts };
  }

  const recipesRaw = input.recipes ?? input.recetas;
  if (recipesRaw !== undefined) {
    const recipes = asArray(recipesRaw)
      .map((v) => parseRecipe(v, peopleIds))
      .filter((x): x is Recipe => x !== null);
    if (recipes.length < asArray(recipesRaw).length) {
      warnings.push(`Se descartaron ${asArray(recipesRaw).length - recipes.length} recetas sin nombre.`);
    }
    patch.recipes = recipes;
    counts.recetas = recipes.length;
  }

  const planRaw = input.plan;
  if (planRaw !== undefined) {
    const plan = asArray(planRaw)
      .map((v) => parseEntry(v, peopleIds))
      .filter((x): x is PlanEntry => x !== null);
    if (plan.length < asArray(planRaw).length) {
      warnings.push(`Se descartaron ${asArray(planRaw).length - plan.length} comidas mal formadas.`);
    }
    patch.plan = plan;
    counts.comidas = plan.length;
  }

  const eventsRaw = input.events ?? input.eventos ?? input.planes;
  if (eventsRaw !== undefined) {
    const events = asArray(eventsRaw)
      .map((v) => parseEvent(v, peopleIds))
      .filter((x): x is PlanEvent => x !== null);
    patch.events = events;
    counts.planes = events.length;
  }

  const proyectosRaw = input.proyectos;
  if (proyectosRaw !== undefined) {
    const proyectos = asArray(proyectosRaw)
      .map(parseProyecto)
      .filter((x): x is Proyecto => x !== null);
    patch.proyectos = proyectos;
    counts.planes_nuevos = proyectos.length;
  }

  const piezasRaw = input.piezas;
  if (piezasRaw !== undefined) {
    const piezas = asArray(piezasRaw)
      .map((v) => parsePieza(v, peopleIds))
      .filter((x): x is Pieza => x !== null);
    patch.piezas = piezas;
    counts.piezas = piezas.length;
  }

  const compraRaw = input.compra ?? input.shopping;
  if (compraRaw !== undefined) {
    const compra = asArray(compraRaw).map(parseManual).filter((x): x is ManualItem => x !== null);
    patch.compra = compra;
    counts['items de compra'] = compra.length;
  }

  const despensaRaw = input.despensa ?? input.pantry;
  if (despensaRaw !== undefined) patch.despensa = asStringArray(despensaRaw);

  if (Object.keys(patch).length === 0) {
    warnings.push('El JSON no traía ninguna sección reconocible (recipes, plan, events, compra).');
  }

  return { patch, warnings, counts };
}

export function defaultPeople(): Person[] {
  return [
    { id: 'javi', name: 'Javi', color: '#3a4425' },
    { id: 'andrea', name: 'Andrea', color: '#b4532f' },
  ];
}

/** Parsea texto JSON tolerando bloques ```json que suelen devolver las IAs. */
export function parseJsonLoose(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  if (fence) t = fence[1].trim();
  if (!t) return { ok: false, error: 'No has pegado nada.' };
  try {
    return { ok: true, value: JSON.parse(t) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'JSON inválido.' };
  }
}
