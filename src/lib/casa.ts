import type {
  CadenciaCasa,
  CanjeCasa,
  Person,
  PersonId,
  PerezaCasa,
  RecompensaCasa,
  RegistroCasa,
  TareaCasa,
  ZonaCasa,
} from '../types.js';
import { addDays, dayNumber, fromISO, monthName, rangeFrom, toISO } from './dates.js';

/**
 * La pestaña Casa: limpieza en pareja sin marcadores enfrentados.
 *
 * Todo lo de aqui es puro (sin React ni almacenamiento) para poder probarlo.
 * El calendario no guarda una fila por cada dia y tarea: las diarias y las
 * semanales que aun no se han tocado son "virtuales" y se materializan como
 * `RegistroCasa` en cuanto alguien las completa o las mueve. Sus ids son
 * deterministas, asi dos moviles que tocan la misma tarea no la duplican.
 */

/* --- Constantes ---------------------------------------------------------- */

/** Puntos de equipo por dia con todas las diarias hechas. */
export const BONUS_DIA = 10;
/** Una periodica aparece como comodin cuando le quedan estos dias o menos. */
export const DIAS_COMODIN = 5;
/** Zona de equilibrio de la barra de contribucion. */
export const EQUILIBRIO = { min: 0.45, max: 0.55 } as const;

export const NOMBRE_ZONA: Record<ZonaCasa, string> = {
  cocina: 'Cocina',
  banos: 'Baños',
  salon: 'Salón',
  dormitorio: 'Dormitorio',
  terraza: 'Terraza',
  mascotas: 'Mascotas',
  general: 'General',
};

export const EMOJI_ZONA: Record<ZonaCasa, string> = {
  cocina: '🍳',
  banos: '🛁',
  salon: '🛋️',
  dormitorio: '🛏️',
  terraza: '🪴',
  mascotas: '🐾',
  general: '🏠',
};

export const NOMBRE_PEREZA: Record<PerezaCasa, string> = {
  1: 'Ligera',
  1.5: 'Media',
  2: 'Pesada',
};

/* --- Puntos y fechas ----------------------------------------------------- */

export function puntos(minutos: number, pereza: PerezaCasa): number {
  return Math.round(minutos * pereza);
}

/** Lunes de la semana de `iso` (las semanas de la casa van de lunes a domingo). */
export function lunesDe(iso: string): string {
  const dia = fromISO(iso).getDay(); // 0 = domingo
  return addDays(iso, dia === 0 ? -6 : 1 - dia);
}

/** Dia local (YYYY-MM-DD) de un instante ISO con hora. */
export function diaDe(instante: string): string {
  return toISO(new Date(instante));
}

/** "19:40" en hora local. */
export function horaDe(instante: string): string {
  const d = new Date(instante);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Dias enteros entre dos fechas ISO (b - a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86_400_000);
}

/** "hoy", "ayer", "hace 6 días". */
export function haceDias(instante: string, hoy: string): string {
  const n = diasEntre(diaDe(instante), hoy);
  return n <= 0 ? 'hoy' : n === 1 ? 'ayer' : `hace ${n} días`;
}

/* --- Catalogo ------------------------------------------------------------ */

const t = (
  id: string,
  nombre: string,
  zona: ZonaCasa,
  minutos: number,
  pereza: PerezaCasa,
  cadencia: CadenciaCasa,
  cadaDias = cadencia === 'diaria' ? 1 : cadencia === 'semanal' ? 7 : 30,
): TareaCasa => ({ id, nombre, zona, minutos, pereza, cadencia, cadaDias });

/** Catalogo de partida. Se puede tocar todo despues. */
export const CATALOGO_BASE: TareaCasa[] = [
  // Diarias: la base de supervivencia.
  t('tc_lavavajillas', 'Poner y vaciar el lavavajillas', 'cocina', 10, 1, 'diaria'),
  t('tc_cama', 'Hacer la cama', 'dormitorio', 3, 1, 'diaria'),
  t('tc_mascotas', 'Comida y agua a las mascotas', 'mascotas', 5, 1, 'diaria'),
  t('tc_arenero', 'Recoger el arenero', 'mascotas', 4, 1, 'diaria'),
  t('tc_cocina_rapida', 'Recoger la cocina tras cenar', 'cocina', 10, 1, 'diaria'),
  // Semanales: la rotacion.
  t('tc_aspiradora', 'Pasar la aspiradora', 'salon', 25, 1.5, 'semanal'),
  t('tc_fregar', 'Fregar los suelos', 'general', 30, 2, 'semanal'),
  t('tc_banos', 'Limpiar los baños a fondo', 'banos', 35, 2, 'semanal'),
  t('tc_sabanas', 'Cambiar las sábanas', 'dormitorio', 15, 2, 'semanal'),
  t('tc_compra', 'Hacer la compra', 'general', 45, 1.5, 'semanal'),
  t('tc_ropa', 'Doblar y guardar la ropa', 'dormitorio', 20, 1.5, 'semanal'),
  t('tc_tender', 'Poner lavadora y tender', 'terraza', 15, 1, 'semanal'),
  t('tc_plantas', 'Regar las plantas', 'terraza', 10, 1, 'semanal'),
  t('tc_basura', 'Bajar reciclaje y vidrio', 'general', 10, 1, 'semanal'),
  // Periodicas: mantenimiento profundo.
  t('tc_horno', 'Limpiar el horno', 'cocina', 40, 2, 'periodica', 30),
  t('tc_nevera', 'Limpiar la nevera por dentro', 'cocina', 30, 2, 'periodica', 30),
  t('tc_arenero_fondo', 'Arenero a fondo (lavar y cambiar arena)', 'mascotas', 25, 2, 'periodica', 15),
  t('tc_cristales', 'Limpiar cristales', 'salon', 40, 1.5, 'periodica', 30),
  t('tc_campana', 'Desengrasar la campana y filtros', 'cocina', 30, 2, 'periodica', 90),
  t('tc_terraza', 'Barrer y baldear la terraza', 'terraza', 30, 1.5, 'periodica', 15),
];

export const RECOMPENSAS_BASE: RecompensaCasa[] = [
  { id: 'rw_cocinar', titulo: 'Librarme de cocinar un día', coste: 120, emoji: '🍕' },
  { id: 'rw_masaje', titulo: 'Masaje de 20 minutos', coste: 200, emoji: '💆' },
  { id: 'rw_pasar', titulo: 'Pasar una tarea pesada al otro', coste: 150, emoji: '🔁' },
  { id: 'rw_finde', titulo: 'Elegir el plan del finde', coste: 250, emoji: '🎟️' },
  { id: 'rw_desayuno', titulo: 'Desayuno en la cama', coste: 180, emoji: '🥐' },
];

/* --- Historial ----------------------------------------------------------- */

const hecho = (r: RegistroCasa): r is RegistroCasa & { hechoPor: PersonId; hechoEn: string } =>
  !!r.hechoPor && !!r.hechoEn;

/** La ultima vez que se hizo una tarea (cualquier semana). */
export function ultimaVez(registros: RegistroCasa[], tareaId: string): RegistroCasa | undefined {
  let mejor: RegistroCasa | undefined;
  for (const r of registros) {
    if (r.tareaId !== tareaId || !hecho(r)) continue;
    if (!mejor || r.hechoEn! > mejor.hechoEn!) mejor = r;
  }
  return mejor;
}

/**
 * Cuando vuelve a tocar. El ciclo arranca de la fecha REAL en que se hizo,
 * no de la que estaba planificada: si el baño se limpio el jueves en vez del
 * martes, el siguiente toca el jueves que viene. Nunca hecha = toca hoy.
 */
export function vencimiento(tarea: TareaCasa, registros: RegistroCasa[], hoy: string, pausas: PeriodoPausa[] = []): string {
  const u = ultimaVez(registros, tarea.id);
  if (!u) return siguienteActivo(hoy, pausas);
  if (pausas.length === 0) return addDays(diaDe(u.hechoEn!), tarea.cadaDias);
  // Los dias de viaje no corren: el reloj de la tarea se para mientras no estais.
  let d = diaDe(u.hechoEn!);
  for (let n = 0; n < tarea.cadaDias; ) {
    d = addDays(d, 1);
    if (!pausaDe(d, pausas)) n++;
  }
  return d;
}

/* --- Pausas (viajes) ----------------------------------------------------- */

/** Un periodo en que no estais ninguno de los dos: no toca nada. */
export interface PeriodoPausa {
  desde: string;
  hasta: string;
  motivo?: string;
}

export function pausaDe(fecha: string, pausas: PeriodoPausa[] = []): PeriodoPausa | undefined {
  return pausas.find((p) => fecha >= p.desde && fecha <= p.hasta);
}

/** El primer dia desde `fecha` (incluido) que no esta en pausa. */
export function siguienteActivo(fecha: string, pausas: PeriodoPausa[] = []): string {
  let d = fecha;
  for (let p = pausaDe(d, pausas); p; p = pausaDe(d, pausas)) d = addDays(p.hasta, 1);
  return d;
}

/** Dias que dura una pausa. */
export const diasDePausa = (p: PeriodoPausa) => diasEntre(p.desde, p.hasta) + 1;

const fechaCorta = (iso: string) => `${dayNumber(iso)} ${monthName(iso).slice(0, 3)}`;

/** "12 ago – 18 ago · 7 días" */
export function rangoPausa(p: PeriodoPausa): string {
  const n = diasDePausa(p);
  const rango = p.desde === p.hasta ? fechaCorta(p.desde) : `${fechaCorta(p.desde)} – ${fechaCorta(p.hasta)}`;
  return `${rango} · ${n} ${n === 1 ? 'día' : 'días'}`;
}

/* --- La semana ----------------------------------------------------------- */

export type OrigenInstancia = CadenciaCasa | 'extra';

/** Una tarea tal y como se pinta en el calendario. */
export interface Instancia extends RegistroCasa {
  cadencia: OrigenInstancia;
  puntos: number;
  /** Ya existe como registro (si no, es virtual y se crea al tocarla). */
  guardada: boolean;
  /** Para las periodicas: el dia en que vence. */
  vence?: string;
}

export interface DiaCasa {
  fecha: string;
  items: Instancia[];
  minutos: number;
  puntos: number;
  /** Todas las diarias del dia hechas: bonus de equipo. */
  bonus: boolean;
  /** Dia de viaje: no toca nada. */
  pausa?: PeriodoPausa;
}

export interface SemanaCasa {
  lunes: string;
  dias: DiaCasa[];
  /** Periodicas a punto de vencer, sin dia asignado: "¿Tienes 15 min extra?". */
  comodines: Instancia[];
  /** Semanales que se han repartido solas y aun no estan guardadas. */
  porGuardar: RegistroCasa[];
}

export interface DatosCasa {
  tareas: TareaCasa[];
  registros: RegistroCasa[];
  pausas?: PeriodoPausa[];
}

export const idDiaria = (tareaId: string, fecha: string) => `rc_${tareaId}_${fecha}`;
export const idSemanal = (tareaId: string, lunes: string) => `rc_${tareaId}_s${lunes}`;
export const idPeriodica = (tareaId: string, vence: string) => `rc_${tareaId}_v${vence}`;

/** Copia de la tarea para un dia: el registro aun sin autor. */
export function registroDe(tarea: TareaCasa, id: string, fecha: string): RegistroCasa {
  return { id, tareaId: tarea.id, titulo: tarea.nombre, zona: tarea.zona, fecha, minutos: tarea.minutos, pereza: tarea.pereza };
}

function instancia(r: RegistroCasa, cadencia: OrigenInstancia, guardada: boolean, vence?: string): Instancia {
  return { ...r, cadencia, puntos: puntos(r.minutos, r.pereza), guardada, vence };
}

/**
 * Reparte las semanales que no tienen dia: cada una cerca del dia en que le
 * toca (±3), en el dia con menos carga. Las mas pesadas van primero, que son
 * las que mas descuadran. Es determinista: con los mismos datos sale lo mismo.
 */
export function repartir(
  pendientes: { tarea: TareaCasa; vence: string }[],
  dias: string[],
  carga: Map<string, number>,
): { tarea: TareaCasa; fecha: string }[] {
  if (dias.length === 0) return [];
  const primero = dias[0];
  const ultimo = dias[dias.length - 1];
  const orden = [...pendientes].sort(
    (a, b) => puntos(b.tarea.minutos, b.tarea.pereza) - puntos(a.tarea.minutos, a.tarea.pereza) || a.tarea.id.localeCompare(b.tarea.id),
  );
  const salida: { tarea: TareaCasa; fecha: string }[] = [];
  for (const { tarea, vence } of orden) {
    const centro = vence < primero ? primero : vence > ultimo ? ultimo : vence;
    let mejor = centro;
    let mejorCoste = Infinity;
    for (const d of dias) {
      const distancia = Math.abs(diasEntre(centro, d));
      if (distancia > 3) continue;
      // Un minuto de diferencia de carga pesa mas que un dia de distancia,
      // pero a igualdad gana el dia que tocaba.
      const coste = (carga.get(d) ?? 0) * 10 + distancia;
      if (coste < mejorCoste) {
        mejorCoste = coste;
        mejor = d;
      }
    }
    carga.set(mejor, (carga.get(mejor) ?? 0) + tarea.minutos);
    salida.push({ tarea, fecha: mejor });
  }
  return salida;
}

/** El calendario de la semana que empieza en `lunes`. */
export function semanaCasa({ tareas, registros, pausas = [] }: DatosCasa, lunes: string, hoy: string): SemanaCasa {
  const fechas = rangeFrom(lunes, 7);
  const domingo = fechas[6];
  const activas = tareas.filter((x) => !x.pausada);
  const porId = new Map(tareas.map((x) => [x.id, x]));
  const enSemana = registros.filter((r) => r.fecha >= lunes && r.fecha <= domingo);
  const porDia = new Map<string, Instancia[]>(fechas.map((f) => [f, []]));
  const pausado = (f: string) => !!pausaDe(f, pausas);

  // 1. Lo que ya esta guardado: hechas, movidas, extras.
  const conRegistro = new Set<string>();
  for (const r of enSemana) {
    // En un dia de viaje solo queda lo que de verdad se hizo (o un extra).
    // Lo pendiente desaparece y, si es una semanal, se vuelve a repartir.
    if (pausado(r.fecha) && !r.hechoPor && !r.extra) continue;
    const tarea = r.tareaId ? porId.get(r.tareaId) : undefined;
    const cadencia: OrigenInstancia = r.extra || !tarea ? 'extra' : tarea.cadencia;
    porDia.get(r.fecha)!.push(instancia(r, cadencia, true));
    if (r.tareaId) conRegistro.add(tarea?.cadencia === 'diaria' ? `${r.tareaId}@${r.fecha}` : r.tareaId);
  }
  // La semanal de esta semana puede vivir en otro dia fuera de ella (la movio
  // "Hoy no llego" un domingo): ya existe y no se vuelve a crear con su mismo id.
  const ids = new Set(registros.map((r) => r.id));
  for (const tarea of activas) {
    if (tarea.cadencia === 'semanal' && ids.has(idSemanal(tarea.id, lunes))) {
      const r = registros.find((x) => x.id === idSemanal(tarea.id, lunes))!;
      if (r.fecha < lunes || r.fecha > domingo) conRegistro.add(tarea.id);
    }
  }

  // 2. Diarias que aun nadie ha tocado: una por dia.
  for (const tarea of activas.filter((x) => x.cadencia === 'diaria')) {
    for (const f of fechas) {
      if (pausado(f) || conRegistro.has(`${tarea.id}@${f}`)) continue;
      porDia.get(f)!.push(instancia(registroDe(tarea, idDiaria(tarea.id, f), f), 'diaria', false));
    }
  }

  // 3. Semanales sin dia: solo en semanas que aun no han terminado.
  const porGuardar: RegistroCasa[] = [];
  if (domingo >= hoy) {
    const desde = lunes > hoy ? lunes : hoy;
    const libres = fechas.filter((f) => f >= desde && !pausado(f));
    const carga = new Map<string, number>();
    for (const [f, items] of porDia) {
      carga.set(f, items.filter((i) => i.cadencia !== 'diaria').reduce((s, i) => s + i.minutos, 0));
    }
    const pendientes = activas
      .filter((x) => x.cadencia === 'semanal' && !conRegistro.has(x.id))
      .map((tarea) => ({ tarea, vence: vencimiento(tarea, registros, hoy, pausas) }))
      // Si se hizo hace poco, en esta semana ya no toca.
      .filter((p) => p.vence <= domingo);
    for (const { tarea, fecha } of repartir(pendientes, libres, carga)) {
      const r = registroDe(tarea, idSemanal(tarea.id, lunes), fecha);
      porGuardar.push(r);
      porDia.get(fecha)!.push(instancia(r, 'semanal', false));
    }
  }

  // 4. Periodicas a punto de vencer: comodines.
  const comodines: Instancia[] = [];
  if (domingo >= hoy) {
    const limite = lunes > hoy ? domingo : addDays(hoy, DIAS_COMODIN);
    for (const tarea of activas.filter((x) => x.cadencia === 'periodica' && !conRegistro.has(x.id))) {
      const vence = vencimiento(tarea, registros, hoy, pausas);
      if (vence > limite) continue;
      const tope = vence < hoy ? hoy : vence > domingo ? domingo : vence < lunes ? lunes : vence;
      // Si cae en un viaje, al primer dia de vuelta; si la vuelta es la semana que viene, ya saldra alli.
      const fecha = siguienteActivo(tope, pausas);
      if (fecha > domingo) continue;
      comodines.push(instancia(registroDe(tarea, idPeriodica(tarea.id, vence), fecha), 'periodica', false, vence));
    }
    comodines.sort((a, b) => (a.vence ?? '').localeCompare(b.vence ?? '') || b.puntos - a.puntos);
  }

  const orden: Record<OrigenInstancia, number> = { diaria: 0, semanal: 1, periodica: 2, extra: 3 };
  const dias = fechas.map((fecha): DiaCasa => {
    const items = porDia.get(fecha)!.sort(
      (a, b) => orden[a.cadencia] - orden[b.cadencia] || a.titulo.localeCompare(b.titulo, 'es'),
    );
    const cuentan = items.filter((i) => !i.noAplica);
    const diarias = cuentan.filter((i) => i.cadencia === 'diaria');
    return {
      fecha,
      items,
      minutos: cuentan.reduce((s, i) => s + i.minutos, 0),
      puntos: cuentan.reduce((s, i) => s + i.puntos, 0),
      bonus: diarias.length > 0 && diarias.every((i) => i.hechoPor),
      pausa: pausaDe(fecha, pausas),
    };
  });

  return { lunes, dias, comodines, porGuardar };
}

/* --- Equilibrio y salud -------------------------------------------------- */

export interface Aporte {
  persona: PersonId;
  puntos: number;
  minutos: number;
  /** Micro-tareas: diarias, ligeras y extras. La constancia que no se ve. */
  micro: number;
  tareas: number;
  /** Gracias recibidas. */
  kudos: number;
}

export interface Balance {
  aportes: Aporte[];
  total: number;
  /** Fraccion de la primera persona (0..1); 0,5 si nadie ha hecho nada. */
  fraccion: number;
  equilibrado: boolean;
  /** Dias con todas las diarias hechas. */
  diasBonus: number;
  puntosEquipo: number;
}

const esMicro = (i: Instancia) => i.cadencia === 'diaria' || i.cadencia === 'extra' || i.pereza === 1;

export function balance(semana: SemanaCasa, personas: Person[]): Balance {
  const aportes = personas.slice(0, 2).map(
    (p): Aporte => ({ persona: p.id, puntos: 0, minutos: 0, micro: 0, tareas: 0, kudos: 0 }),
  );
  const de = new Map(aportes.map((a) => [a.persona, a]));
  for (const d of semana.dias) {
    for (const i of d.items) {
      const a = i.hechoPor ? de.get(i.hechoPor) : undefined;
      if (!a) continue;
      a.puntos += i.puntos;
      a.minutos += i.minutos;
      a.tareas += 1;
      if (esMicro(i)) a.micro += 1;
      a.kudos += Object.entries(i.kudos ?? {}).filter(([k, v]) => v && k !== i.hechoPor).length;
    }
  }
  const total = aportes.reduce((s, a) => s + a.puntos, 0);
  const fraccion = total > 0 && aportes[0] ? aportes[0].puntos / total : 0.5;
  const diasBonus = semana.dias.filter((d) => d.bonus).length;
  return {
    aportes,
    total,
    fraccion,
    equilibrado: fraccion >= EQUILIBRIO.min && fraccion <= EQUILIBRIO.max,
    diasBonus,
    puntosEquipo: diasBonus * BONUS_DIA,
  };
}

/**
 * El balance de siempre: todo lo hecho desde el primer dia, semana tras
 * semana. Los puntos no se reinician el lunes; si no, el que se ha matado
 * una semana empieza la siguiente igual que el otro y el equilibrio no
 * significa nada. Se calcula semana a semana para contar bien los bonus.
 */
export function balanceTotal(datos: DatosCasa, personas: Person[], hoy: string): Balance {
  const hechas = datos.registros.filter((r) => r.hechoPor);
  const total = balance({ lunes: lunesDe(hoy), dias: [], comodines: [], porGuardar: [] }, personas);
  if (hechas.length === 0) return total;
  const primero = lunesDe(hechas.reduce((m, r) => (r.fecha < m ? r.fecha : m), hoy));
  const ultimo = lunesDe(hechas.reduce((m, r) => (r.fecha > m ? r.fecha : m), hoy));
  const de = new Map(total.aportes.map((a) => [a.persona, a]));
  for (let l = primero; l <= ultimo; l = addDays(l, 7)) {
    const b = balance(semanaCasa(datos, l, hoy), personas);
    for (const x of b.aportes) {
      const a = de.get(x.persona)!;
      a.puntos += x.puntos;
      a.minutos += x.minutos;
      a.micro += x.micro;
      a.tareas += x.tareas;
      a.kudos += x.kudos;
    }
    total.diasBonus += b.diasBonus;
  }
  total.total = total.aportes.reduce((s, a) => s + a.puntos, 0);
  total.fraccion = total.total > 0 && total.aportes[0] ? total.aportes[0].puntos / total.total : 0.5;
  total.equilibrado = total.fraccion >= EQUILIBRIO.min && total.fraccion <= EQUILIBRIO.max;
  total.puntosEquipo = total.diasBonus * BONUS_DIA;
  return total;
}

/**
 * Salud de la casa (0-100). Empieza la semana al 100 y cada cosa que se queda
 * sin hacer resta: una diaria olvidada 2, una semanal pasada de su dia 4, 6 u
 * 8 segun lo pesada que sea, y una periodica vencida 2 por dia (maximo 10).
 */
export function salud(semana: SemanaCasa, { tareas, registros, pausas = [] }: DatosCasa, hoy: string): number {
  let resta = 0;
  // Los dias anteriores al primer registro no cuentan: la casa aun no se llevaba aqui.
  const inicio = registros.reduce((m, r) => (r.fecha < m ? r.fecha : m), hoy);
  for (const d of semana.dias) {
    if (d.fecha >= hoy || d.fecha < inicio || d.pausa) continue;
    for (const i of d.items) {
      if (i.hechoPor || i.noAplica || i.cadencia === 'extra') continue;
      resta += i.cadencia === 'diaria' ? 2 : 4 * i.pereza;
    }
  }
  const domingo = addDays(semana.lunes, 6);
  const corte = hoy > domingo ? addDays(domingo, 1) : hoy;
  for (const tarea of tareas) {
    if (tarea.pausada || tarea.cadencia !== 'periodica') continue;
    if (!ultimaVez(registros, tarea.id)) continue; // Nunca hecha: no hay retraso que medir.
    const vence = vencimiento(tarea, registros, hoy, pausas);
    // Los dias de viaje entre medias no cuentan como retraso.
    const tarde = vence < corte ? rangeFrom(vence, diasEntre(vence, corte)).filter((f) => !pausaDe(f, pausas)).length : 0;
    if (tarde > 0) resta += Math.min(tarde * 2, 10);
  }
  return Math.max(0, Math.min(100, Math.round(100 - resta)));
}

/* --- Frescura por zonas -------------------------------------------------- */

export type Frescura = 'verde' | 'amarillo' | 'rojo';

export interface EstadoZona {
  zona: ZonaCasa;
  frescura: Frescura;
  ultima?: RegistroCasa;
}

/**
 * Verde si todas sus tareas no diarias estan al dia, amarillo si alguna vence
 * en 2 dias o menos, rojo si alguna esta vencida.
 */
export function radar({ tareas, registros, pausas = [] }: DatosCasa, hoy: string): EstadoZona[] {
  const zonas = new Map<ZonaCasa, EstadoZona>();
  for (const tarea of tareas) {
    if (tarea.pausada || tarea.cadencia === 'diaria') continue;
    const e = zonas.get(tarea.zona) ?? { zona: tarea.zona, frescura: 'verde' as Frescura };
    const u = ultimaVez(registros, tarea.id);
    if (u && (!e.ultima || u.hechoEn! > e.ultima.hechoEn!)) e.ultima = u;
    const quedan = diasEntre(hoy, vencimiento(tarea, registros, hoy, pausas));
    const f: Frescura = quedan < 0 ? 'rojo' : quedan <= 2 ? 'amarillo' : 'verde';
    if (f === 'rojo' || (f === 'amarillo' && e.frescura === 'verde')) e.frescura = f;
    zonas.set(tarea.zona, e);
  }
  return [...zonas.values()];
}

/* --- Acciones ------------------------------------------------------------ */

/** Marca hecha: autor y momento real. */
export function completar(i: RegistroCasa, quien: PersonId, ahora = new Date()): RegistroCasa {
  return { ...soloRegistro(i), hechoPor: quien, hechoEn: ahora.toISOString() };
}

/** Deshace "hecha" y "no aplica": vuelve a estar pendiente. */
export function deshacer(i: RegistroCasa): RegistroCasa {
  return { ...soloRegistro(i), hechoPor: undefined, hechoEn: undefined, noAplica: undefined };
}

/** Ese dia no tocaba. Se queda en el calendario tachada, sin autor ni puntos. */
export function marcarNoAplica(i: RegistroCasa, quien: PersonId, ahora = new Date()): RegistroCasa {
  return { ...soloRegistro(i), hechoPor: undefined, hechoEn: undefined, kudos: undefined, noAplica: { por: quien, en: ahora.toISOString() } };
}

/** Ni hecha ni descartada: lo que de verdad queda por hacer. */
export const pendiente = (i: RegistroCasa) => !i.hechoPor && !i.noAplica;

/** Las gracias van y vienen con un toque. Quitar guarda '' para que la fusion no las devuelva. */
export function alternarKudos(i: RegistroCasa, quien: PersonId, ahora = new Date()): RegistroCasa {
  const kudos = { ...(i.kudos ?? {}) };
  kudos[quien] = kudos[quien] ? '' : ahora.toISOString();
  return { ...soloRegistro(i), kudos };
}

export function tieneKudos(i: RegistroCasa, quien: PersonId): boolean {
  return !!i.kudos?.[quien];
}

/**
 * Lo que se genera solo (semanales repartidas, plan del domingo) nunca pisa
 * algo ya hecho o marcado como "no aplica": eso es de una persona y no se pierde.
 */
export function sinPisarHechas(existentes: RegistroCasa[], nuevos: RegistroCasa[]): RegistroCasa[] {
  const cerradas = new Set(existentes.filter((r) => r.hechoPor || r.noAplica).map((r) => r.id));
  return nuevos.filter((r) => !cerradas.has(r.id));
}

/** Quita lo que solo existe en pantalla (cadencia, puntos...) antes de guardar. */
export function soloRegistro(i: RegistroCasa | Instancia): RegistroCasa {
  const { id, tareaId, titulo, zona, fecha, minutos, pereza, para, hechoPor, hechoEn, extra, noAplica, kudos, updatedAt } = i;
  const r: RegistroCasa = { id, tareaId, titulo, zona, fecha, minutos, pereza, para, hechoPor, hechoEn, extra, noAplica, kudos, updatedAt };
  for (const k of Object.keys(r) as (keyof RegistroCasa)[]) if (r[k] === undefined) delete r[k];
  return r;
}

/** Una diaria no se mueve: es de ese dia. */
export const sePuedeMover = (i: Instancia) => i.cadencia !== 'diaria' && pendiente(i);

/**
 * "Hoy no llego": lo no urgente de hoy pasa a los huecos mas ligeros de los
 * 3 dias siguientes. Las diarias se quedan (mañana tendran las suyas) y las
 * tareas que ya van tarde (vencidas hace 3 dias o mas) tambien.
 */
export function hoyNoLlego(datos: DatosCasa, hoy: string): RegistroCasa[] {
  // Los 3 siguientes dias en casa (los de viaje se saltan).
  const siguientes: string[] = [];
  for (let d = siguienteActivo(addDays(hoy, 1), datos.pausas); siguientes.length < 3; d = siguienteActivo(addDays(d, 1), datos.pausas)) {
    siguientes.push(d);
  }
  const carga = new Map<string, number>(siguientes.map((f) => [f, 0]));
  // Carga de esos dias en las semanas que toquen (pueden ser dos).
  const semanas = [...new Set(siguientes.map(lunesDe))];
  for (const l of semanas) {
    for (const d of semanaCasa(datos, l, hoy).dias) {
      if (carga.has(d.fecha)) carga.set(d.fecha, d.items.filter(pendiente).reduce((s, i) => s + i.minutos, 0));
    }
  }
  const hoyDia = semanaCasa(datos, lunesDe(hoy), hoy).dias.find((d) => d.fecha === hoy)!;
  const porId = new Map(datos.tareas.map((x) => [x.id, x]));
  const salida: RegistroCasa[] = [];
  const mover = hoyDia.items
    .filter(sePuedeMover)
    .filter((i) => {
      const tarea = i.tareaId ? porId.get(i.tareaId) : undefined;
      return !tarea || diasEntre(vencimiento(tarea, datos.registros, hoy, datos.pausas), hoy) < 3;
    })
    .sort((a, b) => b.minutos - a.minutos);
  for (const i of mover) {
    let mejor = siguientes[0];
    for (const f of siguientes) if (carga.get(f)! < carga.get(mejor)!) mejor = f;
    carga.set(mejor, carga.get(mejor)! + i.minutos);
    salida.push({ ...soloRegistro(i), fecha: mejor });
  }
  return salida;
}

/* --- Tienda -------------------------------------------------------------- */

/** Puntos para gastar: todo lo hecho por esa persona menos lo canjeado. */
export function saldo(registros: RegistroCasa[], canjes: CanjeCasa[], quien: PersonId): number {
  const ganado = registros.filter((r) => r.hechoPor === quien).reduce((s, r) => s + puntos(r.minutos, r.pereza), 0);
  const gastado = canjes.filter((c) => c.quien === quien).reduce((s, c) => s + c.coste, 0);
  return ganado - gastado;
}

/* --- Datos de ejemplo ---------------------------------------------------- */

/**
 * Una semana realista para ver la pestaña sin haber apuntado nada: los dos
 * hacen cosas, hay gracias dadas, un extra y una semana anterior para que
 * "Última vez" tenga algo que contar. No se guarda en ningun sitio.
 */
export function ejemplo(hoy: string, personas: Person[]): DatosCasa & { canjes: CanjeCasa[] } {
  const [a, b] = [personas[0]?.id ?? 'javi', personas[1]?.id ?? 'andrea'];
  const lunes = lunesDe(hoy);
  const tareas = CATALOGO_BASE.map((x) => ({ ...x }));
  const porId = new Map(tareas.map((x) => [x.id, x]));
  const registros: RegistroCasa[] = [];
  const en = (fecha: string, hora: string) => {
    const [h, m] = hora.split(':').map(Number);
    const d = fromISO(fecha);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  };
  const hacer = (tareaId: string, id: string, fecha: string, quien: PersonId, hora: string, gracias?: PersonId) => {
    const r: RegistroCasa = { ...registroDe(porId.get(tareaId)!, id, fecha), hechoPor: quien, hechoEn: en(fecha, hora) };
    if (gracias) r.kudos = { [gracias]: en(fecha, '22:10') };
    registros.push(r);
  };

  // Semana pasada: historial para "Última vez" y para los vencimientos.
  const pasado = addDays(lunes, -7);
  const pasada: [string, number, PersonId, string][] = [
    ['tc_banos', 1, b, '11:20'],
    ['tc_fregar', 2, a, '19:05'],
    ['tc_sabanas', 5, b, '10:30'],
    ['tc_compra', 5, a, '12:00'],
    ['tc_aspiradora', 6, a, '18:15'],
    ['tc_ropa', 3, b, '21:00'],
  ];
  for (const [id, dia, quien, hora] of pasada) hacer(id, idSemanal(id, pasado), addDays(pasado, dia), quien, hora);
  hacer('tc_horno', idPeriodica('tc_horno', addDays(lunes, -40)), addDays(lunes, -27), a, '17:00');
  hacer('tc_arenero_fondo', idPeriodica('tc_arenero_fondo', addDays(lunes, -12)), addDays(lunes, -12), b, '10:00');
  hacer('tc_terraza', idPeriodica('tc_terraza', addDays(lunes, -20)), addDays(lunes, -11), a, '11:30');
  hacer('tc_nevera', idPeriodica('tc_nevera', addDays(lunes, -5)), addDays(lunes, -5), b, '20:00');
  hacer('tc_cristales', idPeriodica('tc_cristales', addDays(lunes, -9)), addDays(lunes, -9), a, '16:00');
  hacer('tc_campana', idPeriodica('tc_campana', addDays(lunes, -30)), addDays(lunes, -30), b, '18:00');

  // Esta semana, hasta ayer (y algo de hoy).
  const diarias: [string, PersonId, string][] = [
    ['tc_lavavajillas', a, '08:10'],
    ['tc_cama', b, '07:45'],
    ['tc_mascotas', b, '07:50'],
    ['tc_arenero', a, '21:30'],
    ['tc_cocina_rapida', b, '22:00'],
  ];
  const diasPasados = rangeFrom(lunes, 7).filter((f) => f <= hoy);
  diasPasados.forEach((f, n) => {
    diarias.forEach(([id, quien, hora], k) => {
      // Se van turnando, y algun dia se queda algo sin hacer.
      if (f === hoy && hora > '09:00') return;
      if (n === 1 && k === 4) return;
      const turno = (n + k) % 3 === 0 ? (quien === a ? b : a) : quien;
      hacer(id, idDiaria(id, f), f, turno, hora, (n + k) % 4 === 0 ? (turno === a ? b : a) : undefined);
    });
  });
  const semana: [string, number, PersonId | null, string, PersonId?][] = [
    ['tc_compra', 0, b, '19:40', a],
    ['tc_banos', 1, a, '20:15', b],
    ['tc_aspiradora', 2, b, '18:30'],
    ['tc_tender', 2, a, '09:00', b],
    ['tc_ropa', 3, null, ''],
    ['tc_fregar', 3, null, ''],
    ['tc_plantas', 4, null, ''],
    ['tc_sabanas', 5, null, ''],
    ['tc_basura', 6, null, ''],
  ];
  for (const [id, dia, quien, hora, gracias] of semana) {
    const fecha = addDays(lunes, dia);
    if (quien && fecha <= hoy) hacer(id, idSemanal(id, lunes), fecha, quien, hora, gracias);
    else registros.push(registroDe(porId.get(id)!, idSemanal(id, lunes), fecha > hoy || !quien ? fecha : hoy));
  }
  const ayer = addDays(hoy, -1) >= lunes ? addDays(hoy, -1) : hoy;
  registros.push({
    id: 'rc_extra_ejemplo',
    titulo: 'Recoger el zumo derramado',
    zona: 'cocina',
    fecha: ayer,
    minutos: 8,
    pereza: 1.5,
    extra: true,
    hechoPor: a,
    hechoEn: en(ayer, '13:25'),
    kudos: { [b]: en(ayer, '13:40') },
  });
  return { tareas, registros, canjes: [{ id: 'cj_ejemplo', recompensaId: 'rw_desayuno', titulo: 'Desayuno en la cama', coste: 180, quien: b, fecha: addDays(lunes, -2) }] };
}

/* --- Reparto entre personas sin IA -------------------------------------- */

/**
 * Propone quien hace cada tarea para que los puntos de la semana queden al
 * 50 %: las mas pesadas primero, cada una para quien lleve menos y no este
 * fuera ese dia. Es el plan de reserva cuando la IA no esta disponible.
 */
export function asignarPersonas(
  regs: RegistroCasa[],
  personas: { id: PersonId; fuera: string[] }[],
  llevan: Record<PersonId, number>,
): RegistroCasa[] {
  if (personas.length === 0) return regs;
  const cuenta = new Map(personas.map((p) => [p.id, llevan[p.id] ?? 0]));
  const orden = [...regs].sort((a, b) => puntos(b.minutos, b.pereza) - puntos(a.minutos, a.pereza) || a.id.localeCompare(b.id));
  const salida = new Map<string, RegistroCasa>();
  for (const r of orden) {
    const libres = personas.filter((p) => !p.fuera.includes(r.fecha));
    const candidatas = libres.length ? libres : personas;
    let mejor = candidatas[0];
    for (const p of candidatas) if (cuenta.get(p.id)! < cuenta.get(mejor.id)!) mejor = p;
    cuenta.set(mejor.id, cuenta.get(mejor.id)! + puntos(r.minutos, r.pereza));
    salida.set(r.id, { ...r, para: mejor.id });
  }
  return regs.map((r) => salida.get(r.id)!);
}

/* --- Bitacora ------------------------------------------------------------ */

export type TipoEntrada = 'hecha' | 'gracias' | 'canje' | 'noaplica';

export interface EntradaBitacora {
  clave: string;
  tipo: TipoEntrada;
  /** Instante ISO. */
  instante: string;
  /** Quien lo hizo (o quien dio las gracias, o quien canjeo). */
  quien: PersonId;
  /** A quien se le dieron las gracias. */
  para?: PersonId;
  texto: string;
  puntos?: number;
  extra?: boolean;
  registroId?: string;
}

/** Quien hizo que y cuando, de lo mas reciente a lo mas antiguo, entre dos fechas (incluidas). */
export function bitacora(registros: RegistroCasa[], canjes: CanjeCasa[], desde: string, hasta: string): EntradaBitacora[] {
  const dentro = (instante: string) => {
    const d = diaDe(instante);
    return d >= desde && d <= hasta;
  };
  const salida: EntradaBitacora[] = [];
  for (const r of registros) {
    if (!r.hechoPor || !r.hechoEn) continue;
    if (dentro(r.hechoEn)) {
      salida.push({
        clave: `h_${r.id}`,
        tipo: 'hecha',
        instante: r.hechoEn,
        quien: r.hechoPor,
        texto: r.titulo,
        puntos: puntos(r.minutos, r.pereza),
        extra: r.extra,
        registroId: r.id,
      });
    }
    for (const [de, at] of Object.entries(r.kudos ?? {})) {
      if (!at || de === r.hechoPor || !dentro(at)) continue;
      salida.push({ clave: `k_${r.id}_${de}`, tipo: 'gracias', instante: at, quien: de, para: r.hechoPor, texto: r.titulo, registroId: r.id });
    }
  }
  for (const r of registros) {
    if (!r.noAplica || !dentro(r.noAplica.en)) continue;
    salida.push({ clave: `n_${r.id}`, tipo: 'noaplica', instante: r.noAplica.en, quien: r.noAplica.por, texto: r.titulo, registroId: r.id });
  }
  for (const c of canjes) {
    if (c.fecha < desde || c.fecha > hasta) continue;
    // El canje solo guarda el dia: se coloca a mediodia para ordenarlo.
    const d = fromISO(c.fecha);
    d.setHours(12, 0, 0, 0);
    salida.push({ clave: `c_${c.id}`, tipo: 'canje', instante: d.toISOString(), quien: c.quien, texto: c.titulo, puntos: -c.coste });
  }
  return salida.sort((a, b) => b.instante.localeCompare(a.instante) || a.clave.localeCompare(b.clave));
}

/** Que pasa al borrar una entrada de la bitacora (algo apuntado por error). */
export interface Borrado {
  /** Registro que queda como nuevo estado. */
  guardar?: RegistroCasa;
  /** Registro (extra) o canje que desaparece. */
  borrar?: { tipo: 'registro' | 'canje'; id: string };
  /** Lo que se le cuenta a la persona antes de confirmar. */
  aviso: string;
}

/**
 * Borrar de la bitacora deshace lo apuntado: una extra desaparece, una tarea
 * del catalogo vuelve a pendiente (sin sus gracias), unas gracias se retiran,
 * un "no aplica" vuelve a pendiente y un canje se anula devolviendo los puntos.
 */
export function borrarEntrada(e: EntradaBitacora, registros: RegistroCasa[]): Borrado | null {
  if (e.tipo === 'canje') {
    return { borrar: { tipo: 'canje', id: e.clave.slice(2) }, aviso: `Se anula el canje y vuelven ${-(e.puntos ?? 0)} pts.` };
  }
  const r = registros.find((x) => x.id === e.registroId);
  if (!r) return null;
  if (e.tipo === 'gracias') {
    return { guardar: { ...soloRegistro(r), kudos: { ...(r.kudos ?? {}), [e.quien]: '' } }, aviso: 'Se quitan las gracias.' };
  }
  if (e.tipo === 'noaplica') return { guardar: deshacer(r), aviso: 'Vuelve a estar pendiente.' };
  if (r.extra || !r.tareaId) return { borrar: { tipo: 'registro', id: r.id }, aviso: `Se borra la extra y sus ${e.puntos ?? 0} pts.` };
  // Las gracias se vacian con '' para que la fusion no las devuelva.
  const kudos = r.kudos ? Object.fromEntries(Object.keys(r.kudos).map((k) => [k, ''])) : undefined;
  return { guardar: { ...deshacer(r), kudos }, aviso: `Vuelve a estar pendiente y se restan ${e.puntos ?? 0} pts.` };
}

/* --- Gracias recibidas --------------------------------------------------- */

export interface GraciaRecibida {
  clave: string;
  registroId: string;
  titulo: string;
  de: PersonId;
  instante: string;
}

/** Las gracias que ha recibido `yo` despues de `desde` (ISO), la mas reciente primero. */
export function graciasRecibidas(registros: RegistroCasa[], yo: PersonId, desde = ''): GraciaRecibida[] {
  const salida: GraciaRecibida[] = [];
  for (const r of registros) {
    if (r.hechoPor !== yo) continue;
    for (const [de, at] of Object.entries(r.kudos ?? {})) {
      if (at && de !== yo && at > desde) salida.push({ clave: `${r.id}_${de}`, registroId: r.id, titulo: r.titulo, de, instante: at });
    }
  }
  return salida.sort((a, b) => b.instante.localeCompare(a.instante));
}
