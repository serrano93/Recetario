/**
 * Modelo de datos del Recetario.
 *
 * Todo el estado de la app vive en un unico objeto `AppData` serializable a JSON.
 * Esto es intencionado: permite exportarlo entero, pegarselo a una IA para que lo
 * edite en lenguaje natural, y volver a sobrescribirlo de una pieza.
 */

export type PersonId = string;

/** Lo que quiere comer una persona al dia. Los macros son gramos. */
export interface Objetivo {
  kcal: number;
  prot?: number;
  hc?: number;
  grasa?: number;
}

export interface Person {
  id: PersonId;
  name: string;
  /** Color de acento para distinguir sus comidas en el calendario. */
  color: string;
  /** Calorias y macros diarios. Los usa el asistente de menus para ajustar raciones. */
  objetivos?: Objetivo;
}

/** Momento del dia en el que se come. */
export type Slot = 'comida' | 'cena';

export const SLOTS: Slot[] = ['comida', 'cena'];

export interface Ingredient {
  /** Nombre del ingrediente principal, en minusculas. Ej: "pechuga de pollo". */
  name: string;
  /** Cantidad para las raciones base de la receta. Opcional ("al gusto"). */
  qty?: number;
  /** Unidad libre: g, kg, ml, l, ud, lata, manojo... */
  unit?: string;
  /**
   * Si es true no se anade a la lista de la compra (sal, aceite, especias...).
   * Tambien se filtra automáticamente lo que este en `data.despensa`.
   */
  basico?: boolean;
}

export interface Recipe {
  id: string;
  name: string;
  /** Etiquetas libres: "rapido", "vegetariano", "batch cooking", "tupper"... */
  tags: string[];
  /** Raciones para las que estan calculadas las cantidades. */
  servings: number;
  /** Minutos aproximados de preparacion. */
  minutes?: number;
  ingredients: Ingredient[];
  /** Pasos en texto libre, una linea por paso. */
  steps: string;
  notes?: string;
  /**
   * Calorias y macros por racion que estimo la IA al crearla. Solo se usa si el
   * catalogo de alimentos no reconoce los ingredientes (ver `macrosDeReceta`).
   */
  nutricionIA?: { kcal: number; prot: number; hc: number; grasa: number };
  /** Slots para los que encaja la receta. Vacio = vale para todo. */
  fits: Slot[];
  /** Marcada como favorita, sale primero en el listado. */
  favorite?: boolean;
  /**
   * Lo que le pone cada uno, de 0,5 a 5 en medias estrellas.
   *
   * Un 0 no es "no valorada": es "la quito a proposito". Hace falta poder
   * distinguirlo, porque al fusionar con el otro movil una clave que
   * desaparece y una clave puesta a cero se resuelven al reves.
   */
  ratings?: Record<PersonId, number>;
  /** Ultima vez que se toco. Lo usa la fusion para saber que version gana. */
  updatedAt?: string;
}

/**
 * Una comida planificada en un dia y momento concretos.
 *
 * `people` decide para quien es: con los dos ids es una comida compartida,
 * con uno solo es una comida individual (cada uno lo suyo ese dia).
 */
export interface PlanEntry {
  id: string;
  /** Fecha ISO local, YYYY-MM-DD. */
  date: string;
  slot: Slot;
  people: PersonId[];
  /** Receta del recetario. Si falta, se usa `text`. */
  recipeId?: string;
  /** Texto libre cuando no hay receta: "sobras", "pizza congelada". */
  text?: string;
  /**
   * Cuanto come cada uno respecto a una racion base (1 = una racion). Falta =
   * 1 para todos. Lo rellena el asistente de menus segun los objetivos de cada
   * persona, y la lista de la compra suma las raciones, no las personas.
   */
  raciones?: Record<PersonId, number>;
  /** Ya cocinado/comido: se tacha y deja de contar para la compra. */
  done?: boolean;
  /**
   * Se cocina la tanda entera de la receta, no solo las raciones de quien come.
   * Media olla de lentejas no existe: con esto la compra pide los ingredientes
   * completos de la receta y sobra comida a proposito.
   */
  batch?: boolean;
  /**
   * Esta comida son las sobras de otra entrada del plan (su id).
   * No suma nada en la lista de la compra: ya se compro al cocinar la tanda.
   */
  leftoverOf?: string;
  /** Ultima vez que se toco. Lo usa la fusion para saber que version gana. */
  updatedAt?: string;
}

/**
 * Un plan que NO es una comida: viajes, comer fuera, invitados, cualquier cosa.
 *
 * Si `blocks` incluye un slot, esas personas no necesitan comida en casa ese dia
 * y el planificador lo marca como cubierto en vez de pedirte que cocines.
 */
export interface PlanEvent {
  id: string;
  /** Titulo libre: "Javi come fuera", "Andrea de viaje", "Cena con Marta". */
  title: string;
  /** A quien afecta. Vacio = a los dos. */
  people: PersonId[];
  /** Fecha ISO de inicio (incluida). */
  from: string;
  /** Fecha ISO de fin (incluida). Igual a `from` si es de un solo dia. */
  to: string;
  /** Slots en los que esas personas no comen en casa. Vacio = solo es una nota. */
  blocks: Slot[];
  notes?: string;
  /**
   * De donde sale. 'google' = importado del calendario, y se refresca solo en
   * cada sincronizacion. Al editarlo a mano pasa a 'app' y deja de tocarse.
   */
  origen?: 'app' | 'google';
  /** Id del evento en Google, para reconocerlo entre sincronizaciones. */
  externalId?: string;
  /**
   * Desde que cuenta de Google se trajo. NO es lo mismo que `people`: en un
   * calendario compartido, la cuenta de Javi puede traer un viaje de Andrea.
   * Sirve para saber que refrescar en cada sincronizacion.
   */
  importadoPor?: PersonId;
  /** Ultima vez que se toco. Lo usa la fusion para saber que version gana. */
  updatedAt?: string;
}

/** Item añadido a mano a la lista de la compra (no viene de ninguna receta). */
export interface ManualItem {
  id: string;
  name: string;
  qty?: number;
  unit?: string;
  /** Ultima vez que se toco. Lo usa la fusion para saber que version gana. */
  updatedAt?: string;
}

/**
 * Un gasto de la casa. `pagadoPor` dice de donde salio el dinero (una persona o
 * la cuenta conjunta, que es de los dos al 50 %), e `imputadoA` a quien se le
 * carga el gasto: una sola persona (es suyo) o las dos (se comparte a medias).
 *
 * El balance que se enseña en la pestana Gastos sale de combinar esas dos
 * senales; las reglas exactas viven en `src/lib/gastos.ts`.
 */
export interface Gasto {
  id: string;
  /** Fecha ISO local, YYYY-MM-DD. */
  fecha: string;
  /** "Compra del super", "Cena con Marta"... */
  concepto: string;
  /** Euros, > 0. */
  cantidad: number;
  /** Quien puso el dinero: un id de persona, o 'conjunta' (cuenta de los dos). */
  pagadoPor: PersonId | 'conjunta';
  /** A quien se imputa: una persona (suyo) o las dos (compartido 50/50). */
  imputadoA: PersonId[];
  /**
   * Fila creada por el boton "Hacer cuentas": apunta la liquidacion con la que
   * el balance vuelve a cero sin borrar el historial. Es solo una marca de
   * estilo; en el balance se comporta como cualquier otro gasto.
   */
  ajuste?: boolean;
  /** Plan al que pertenece el gasto (un viaje, la reforma...): su `id` de Proyecto. */
  proyecto?: string;
  /** Ultima vez que se toco. Lo usa la fusion para saber que version gana. */
  updatedAt?: string;
}

/* --- Planes: viajes, casa, citas y metas --------------------------------- */

export type TipoProyecto = 'viaje' | 'casa' | 'citas' | 'meta' | 'libre';
export type EstadoProyecto = 'idea' | 'en-marcha' | 'hecho';
/** Color de la tarjeta: nombres de la paleta, no hexadecimales. */
export type ColorProyecto = 'oliva' | 'terracota' | 'salvia' | 'arcilla' | 'negro';

export const TIPOS_PROYECTO: TipoProyecto[] = ['viaje', 'casa', 'citas', 'meta', 'libre'];
export const COLORES_PROYECTO: ColorProyecto[] = ['oliva', 'terracota', 'salvia', 'arcilla', 'negro'];

/**
 * Algo que se planea durante un tiempo: un viaje, reformar el salon, una lista
 * de citas, un ahorro. Las cosas que contiene (paradas, compras, ideas...) son
 * `Pieza` aparte, para que dos moviles anadiendo a la vez no se pisen.
 */
export interface Proyecto {
  id: string;
  tipo: TipoProyecto;
  titulo: string;
  estado: EstadoProyecto;
  color: ColorProyecto;
  /** Fechas ISO. En un viaje, de salida y vuelta. En una meta, `hasta` es la fecha limite. */
  desde?: string;
  hasta?: string;
  /** Euros previstos. */
  presupuesto?: number;
  /** Euros que se quieren ahorrar (solo metas). */
  objetivoAhorro?: number;
  /** Foto de portada (URL). */
  portada?: string;
  notas?: string;
  /** Id del `PlanEvent` que bloquea las comidas durante un viaje. */
  eventoId?: string;
  updatedAt?: string;
}

export type TipoPieza =
  | 'tarea' // hito, o cosa que meter en la maleta
  | 'parada' // itinerario
  | 'reserva'
  | 'compra' // casa
  | 'idea' // citas
  | 'aportacion' // ahorro
  | 'medida'
  | 'foto'
  | 'enlace';

export type EstadoCompra = 'idea' | 'elegido' | 'pedido' | 'en-casa';

export interface Pieza {
  id: string;
  proyectoId: string;
  tipo: TipoPieza;
  titulo: string;
  hecho?: boolean;
  notas?: string;
  fecha?: string;
  /** HH:MM. */
  hora?: string;
  lugar?: string;
  url?: string;
  /** Foto subida (URL). */
  imagen?: string;
  /** Euros. En una aportacion, lo ahorrado. */
  precio?: number;
  estado?: EstadoCompra;
  /** Habitacion o zona (casa), categoria (citas) o bloque (maleta). */
  zona?: string;
  /** Persona o 'compartido'. */
  quien?: string;
  /** Nivel de gasto de una idea, de 1 (€) a 3 (€€€). */
  nivel?: number;
  /** De 0,5 a 5, lo que le puso cada uno a algo que ya hicisteis. */
  valoraciones?: Record<PersonId, number>;
  orden?: number;
  updatedAt?: string;
}

/* --- Casa: limpieza y tareas del hogar ----------------------------------- */

/** Diaria (se reinicia cada dia), semanal (ciclo de 7) o periodica (15, 30, 90 dias...). */
export type CadenciaCasa = 'diaria' | 'semanal' | 'periodica';
export type ZonaCasa = 'cocina' | 'banos' | 'salon' | 'dormitorio' | 'terraza' | 'mascotas' | 'general';
/** Factor pereza: ligera (x1), media (x1,5), pesada u odiosa (x2). */
export type PerezaCasa = 1 | 1.5 | 2;

export const CADENCIAS_CASA: CadenciaCasa[] = ['diaria', 'semanal', 'periodica'];
export const ZONAS_CASA: ZonaCasa[] = ['cocina', 'banos', 'salon', 'dormitorio', 'terraza', 'mascotas', 'general'];
export const PEREZAS_CASA: PerezaCasa[] = [1, 1.5, 2];

/** Una tarea del catalogo: lo que hay que hacer y cada cuanto. */
export interface TareaCasa {
  id: string;
  nombre: string;
  zona: ZonaCasa;
  /** Minutos estimados. Puntos = minutos x pereza. */
  minutos: number;
  pereza: PerezaCasa;
  cadencia: CadenciaCasa;
  /** Dias del ciclo: 1 en las diarias, 7 en las semanales, 15/30/90 en las periodicas. */
  cadaDias: number;
  /** Pausada: no se planifica ni resta salud, pero conserva su historial. */
  pausada?: boolean;
  updatedAt?: string;
}

/**
 * Una tarea en el calendario: planificada, movida y/o hecha. Tambien las
 * "extra" que se apuntan sobre la marcha (sin `tareaId`).
 *
 * Los minutos, la pereza y el titulo se copian de la tarea al crearla: si
 * mañana se cambia el catalogo, la semana pasada no se reescribe.
 */
export interface RegistroCasa {
  id: string;
  tareaId?: string;
  titulo: string;
  zona: ZonaCasa;
  /** Dia del calendario (YYYY-MM-DD): donde esta planificada o donde se hizo. */
  fecha: string;
  minutos: number;
  pereza: PerezaCasa;
  /** A quien se la ha propuesto el planificador. Es una sugerencia: la puede hacer cualquiera. */
  para?: PersonId;
  /** Quien la hizo. Sin esto esta pendiente. */
  hechoPor?: PersonId;
  /** Momento real en que se hizo (ISO con hora). De aqui arranca el siguiente ciclo. */
  hechoEn?: string;
  /** Apuntada sobre la marcha con "+ Extra". */
  extra?: boolean;
  /**
   * "No aplica": ese dia no tocaba (cenamos fuera, no hay que cocinar). No
   * suma a nadie, no resta salud y no cuenta para el bonus de las diarias.
   * Guarda quien lo marco y cuando, para que se vea en la bitacora.
   */
  noAplica?: { por: PersonId; en: string };
  /** Gracias recibidas: quien las dio y cuando. Cada uno las suyas. */
  kudos?: Record<PersonId, string>;
  updatedAt?: string;
}

/** Comodin de la tienda: se paga con puntos propios. */
export interface RecompensaCasa {
  id: string;
  titulo: string;
  coste: number;
  emoji?: string;
  updatedAt?: string;
}

/** Un canje de la tienda. Resta puntos a quien lo hizo. */
export interface CanjeCasa {
  id: string;
  recompensaId: string;
  titulo: string;
  coste: number;
  quien: PersonId;
  fecha: string;
  /** Ya disfrutado. */
  usado?: boolean;
  updatedAt?: string;
}

/** Cronica dominical escrita por la IA. Una por semana (id = `cr_` + lunes). */
export interface CronicaCasa {
  id: string;
  /** Lunes de la semana (YYYY-MM-DD). */
  semana: string;
  titulo: string;
  texto: string;
  /** Lo que la IA destaca de cada uno. */
  destacados?: Record<PersonId, string>;
  updatedAt?: string;
}

/** Casa: un viaje de los dos. Esos dias no toca nada ni cuentan para nada. */
export interface PausaCasa {
  id: string;
  /** Primer y ultimo dia de la pausa, incluidos (YYYY-MM-DD). */
  desde: string;
  hasta: string;
  motivo?: string;
  updatedAt?: string;
}

/**
 * Lapida de algo borrado.
 *
 * Sin esto, al fusionar con el otro movil lo borrado reaparece: para el otro
 * lado es simplemente "un elemento que yo tengo y tu no".
 */
export interface Tombstone {
  id: string;
  /** Momento del borrado, en ISO. */
  at: string;
}

/**
 * Ajustes de la sincronizacion con Google Calendar.
 * Aqui NO hay secretos: los tokens viven en la tabla `integraciones` de
 * la base de datos, a la que el navegador no llega. Esto se sirve al cliente entero.
 */
export interface AjustesGoogle {
  /** Traer del calendario quien no come en casa. */
  leer: boolean;
  /** Publicar las comidas como eventos en el calendario principal. */
  escribir: boolean;
  /** Hora a la que se publican, en formato "14:00". */
  horaComida: string;
  horaCena: string;
  /** Palabras clave que deciden que bloquea cada evento. */
  reglas: {
    todoElDia: string[];
    bloqueaComida: string[];
    bloqueaCena: string[];
  };
  /** Ids de eventos de Google que no queremos volver a importar. */
  ignorados: string[];
  /**
   * A quien afecta cada calendario, por su id. 'ignorar' lo deja fuera.
   * Sin entrada, se asume que es de quien conecto la cuenta.
   */
  calendarios?: Record<string, PersonId[] | 'ignorar'>;
  /** Calendarios encontrados en la ultima sincronizacion, para poder listarlos. */
  vistos?: { id: string; nombre: string; cuenta: PersonId }[];
  /** Ultima sincronizacion correcta, en ISO. */
  ultimaSync?: string;
}

export interface AppData {
  /** Version del esquema. Sube si el formato cambia de forma incompatible. */
  version: 1;
  people: Person[];
  recipes: Recipe[];
  plan: PlanEntry[];
  events: PlanEvent[];
  /** Items sueltos de la compra: papel de cocina, cervezas... */
  compra: ManualItem[];
  /**
   * Gastos de la casa. Opcional por compatibilidad: los documentos anteriores a
   * esta pestana no lo traen; el saneado lo rellena con [] al cargar.
   * Se gestiona solo desde la app: el export para la IA no lo incluye.
   */
  gastos?: Gasto[];
  /**
   * Gastos que han llegado por foto y esperan un si. No cuentan en el balance.
   * Los crea el servidor; confirmar es pasarlos a `gastos`.
   */
  porConfirmar?: Gasto[];
  /** Ids borrados, para que la fusion no los resucite. Se podan a los 30 dias. */
  deleted?: Tombstone[];
  /** Ajustes de integraciones. Sin secretos: se sirve al navegador entero. */
  integraciones?: { google?: AjustesGoogle };
  /** Planes en marcha: viajes, casa, citas y metas. */
  proyectos?: Proyecto[];
  /** Lo que contiene cada plan. */
  piezas?: Pieza[];
  /** Casa: catalogo de tareas de limpieza y mantenimiento. */
  tareasCasa?: TareaCasa[];
  /** Casa: tareas planificadas y hechas (con autor y hora). */
  registrosCasa?: RegistroCasa[];
  /** Casa: la tienda de comodines y lo canjeado. */
  recompensasCasa?: RecompensaCasa[];
  canjesCasa?: CanjeCasa[];
  /** Casa: cronicas semanales de la IA. */
  cronicasCasa?: CronicaCasa[];
  /** Casa: viajes en los que todo se pausa. */
  pausasCasa?: PausaCasa[];
  /** Ingredientes marcados como comprados (clave normalizada del ingrediente). */
  compradosIds: string[];
  /**
   * Cosas que siempre hay en casa y nunca van a la lista de la compra.
   * Se comparan en minusculas y sin acentos.
   */
  despensa: string[];
  /** ISO timestamp de la ultima modificacion. Lo usa la sincronizacion. */
  updatedAt: string;
}

export const CURRENT_VERSION = 1 as const;
