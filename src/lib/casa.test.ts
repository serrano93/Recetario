import { describe, expect, it } from 'vitest';
import type { RegistroCasa, TareaCasa } from '../types.js';
import { trabajoDominical } from './casaDominical.js';
import {
  alternarKudos,
  asignarPersonas,
  bitacora,
  borrarEntrada,
  graciasRecibidas,
  balance,
  balanceTotal,
  CATALOGO_BASE,
  completar,
  deshacer,
  marcarNoAplica,
  sePuedeMover,
  ejemplo,
  hoyNoLlego,
  idSemanal,
  lunesDe,
  puntos,
  radar,
  repartir,
  salud,
  saldo,
  semanaCasa,
  siguienteActivo,
  sinPisarHechas,
  vencimiento,
} from './casa.js';
import { defaultPeople } from './validate.js';
import { merge } from './merge.js';
import { sanitize } from './validate.js';

const personas = defaultPeople();
// Miercoles 2 de diciembre de 2026: la semana va del 30-nov al 6-dic.
const HOY = '2026-12-02';
const LUNES = '2026-11-30';

const tarea = (id: string, extra: Partial<TareaCasa> = {}): TareaCasa => ({
  id,
  nombre: id,
  zona: 'general',
  minutos: 20,
  pereza: 1,
  cadencia: 'semanal',
  cadaDias: 7,
  ...extra,
});

const hecha = (tareaId: string, fecha: string, quien = 'javi', extra: Partial<RegistroCasa> = {}): RegistroCasa => ({
  id: `r_${tareaId}_${fecha}`,
  tareaId,
  titulo: tareaId,
  zona: 'general',
  fecha,
  minutos: 20,
  pereza: 1,
  hechoPor: quien,
  hechoEn: `${fecha}T18:00:00`,
  ...extra,
});

describe('puntos y semanas', () => {
  it('puntos = minutos x pereza', () => {
    expect(puntos(30, 2)).toBe(60);
    expect(puntos(25, 1.5)).toBe(38);
  });

  it('la semana empieza en lunes, tambien desde un domingo', () => {
    expect(lunesDe('2026-12-02')).toBe(LUNES);
    expect(lunesDe('2026-12-06')).toBe(LUNES);
    expect(lunesDe('2026-11-30')).toBe(LUNES);
  });
});

describe('vencimiento (reseteo dinamico)', () => {
  it('cuenta desde el dia real en que se hizo', () => {
    const t = tarea('banos');
    // Estaba para el martes pero se hizo el jueves: el siguiente, el jueves que viene.
    const r = hecha('banos', '2026-11-24', 'javi', { hechoEn: '2026-11-26T20:00:00' });
    expect(vencimiento(t, [r], HOY)).toBe('2026-12-03');
  });

  it('nunca hecha: toca hoy', () => {
    expect(vencimiento(tarea('x'), [], HOY)).toBe(HOY);
  });
});

describe('semanaCasa', () => {
  it('pinta una diaria en cada dia de la semana', () => {
    const s = semanaCasa({ tareas: [tarea('cama', { cadencia: 'diaria', cadaDias: 1 })], registros: [] }, LUNES, HOY);
    expect(s.dias.map((d) => d.items.length)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(s.dias[0].items[0].guardada).toBe(false);
  });

  it('una diaria hecha sustituye a la virtual de ese dia', () => {
    const t = tarea('cama', { cadencia: 'diaria', cadaDias: 1 });
    const r = hecha('cama', LUNES);
    const s = semanaCasa({ tareas: [t], registros: [r] }, LUNES, HOY);
    expect(s.dias[0].items).toHaveLength(1);
    expect(s.dias[0].items[0].hechoPor).toBe('javi');
    expect(s.dias[0].bonus).toBe(true);
    expect(s.dias[1].bonus).toBe(false);
  });

  it('reparte las semanales sin amontonarlas y nunca en dias pasados', () => {
    const tareas = ['a', 'b', 'c', 'd'].map((id) => tarea(id, { minutos: 30 }));
    const s = semanaCasa({ tareas, registros: [] }, LUNES, HOY);
    const fechas = s.porGuardar.map((r) => r.fecha);
    expect(fechas.every((f) => f >= HOY)).toBe(true);
    expect(new Set(fechas).size).toBe(4);
    expect(s.porGuardar.map((r) => r.id)).toContain(idSemanal('a', LUNES));
  });

  it('no repite una semanal que ya tiene dia esta semana', () => {
    const r: RegistroCasa = { ...hecha('a', '2026-12-04'), hechoPor: undefined, hechoEn: undefined };
    const s = semanaCasa({ tareas: [tarea('a')], registros: [r] }, LUNES, HOY);
    expect(s.porGuardar).toHaveLength(0);
    expect(s.dias[4].items.map((i) => i.id)).toEqual([r.id]);
  });

  it('una semanal hecha hace poco no vuelve hasta la semana siguiente', () => {
    const r = hecha('a', '2026-11-29');
    const s = semanaCasa({ tareas: [tarea('a')], registros: [r] }, LUNES, HOY);
    expect(s.porGuardar.map((x) => x.fecha)).toEqual(['2026-12-06']);
    const s2 = semanaCasa({ tareas: [tarea('a')], registros: [{ ...r, fecha: '2026-11-29', hechoEn: '2026-11-30T09:00:00' }] }, LUNES, HOY);
    // Hecha el lunes 30 pero apuntada en la semana anterior: vence el 7, fuera de esta semana.
    expect(s2.porGuardar).toHaveLength(0);
  });

  it('las periodicas a 5 dias o menos salen como comodin', () => {
    const horno = tarea('horno', { cadencia: 'periodica', cadaDias: 30 });
    const lejos = tarea('campana', { cadencia: 'periodica', cadaDias: 90 });
    const registros = [hecha('horno', '2026-11-05'), hecha('campana', '2026-11-20')];
    const s = semanaCasa({ tareas: [horno, lejos], registros }, LUNES, HOY);
    expect(s.comodines.map((c) => c.tareaId)).toEqual(['horno']);
    expect(s.comodines[0].vence).toBe('2026-12-05');
  });

  it('en semanas pasadas no se inventa nada', () => {
    const s = semanaCasa({ tareas: [tarea('a')], registros: [] }, '2026-11-23', HOY);
    expect(s.porGuardar).toHaveLength(0);
    expect(s.comodines).toHaveLength(0);
  });
});

describe('repartir', () => {
  it('a igualdad de carga, el dia que tocaba', () => {
    const r = repartir([{ tarea: tarea('a'), vence: '2026-12-04' }], ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'], new Map());
    expect(r[0].fecha).toBe('2026-12-04');
  });

  it('huye de un dia cargado', () => {
    const carga = new Map([['2026-12-04', 90]]);
    const r = repartir([{ tarea: tarea('a'), vence: '2026-12-04' }], ['2026-12-03', '2026-12-04', '2026-12-05'], carga);
    expect(r[0].fecha).not.toBe('2026-12-04');
  });
});

describe('balance', () => {
  it('reparte el 100 % entre los dos y cuenta micro-tareas', () => {
    const tareas = [tarea('cama', { cadencia: 'diaria', cadaDias: 1, minutos: 5 }), tarea('banos', { minutos: 30, pereza: 2 })];
    const registros = [
      hecha('cama', LUNES, 'andrea', { minutos: 5, id: 'rc_cama_' + LUNES }),
      hecha('banos', '2026-12-01', 'javi', { minutos: 30, pereza: 2, kudos: { andrea: '2026-12-01T21:00:00' } }),
    ];
    const b = balance(semanaCasa({ tareas, registros }, LUNES, HOY), personas);
    expect(b.total).toBe(65);
    expect(b.aportes[0]).toMatchObject({ persona: 'javi', puntos: 60, micro: 0, kudos: 1 });
    expect(b.aportes[1]).toMatchObject({ persona: 'andrea', puntos: 5, micro: 1 });
    expect(b.equilibrado).toBe(false);
  });

  it('sin nada hecho la barra esta al 50 %', () => {
    const b = balance(semanaCasa({ tareas: [], registros: [] }, LUNES, HOY), personas);
    expect(b.fraccion).toBe(0.5);
  });
});

describe('salud', () => {
  it('resta lo que se quedo sin hacer en dias pasados', () => {
    const tareas = [tarea('cama', { cadencia: 'diaria', cadaDias: 1 })];
    const datos = { tareas, registros: [hecha('cama', '2026-11-29')] };
    // Lunes y martes sin hacer la cama: -4.
    expect(salud(semanaCasa(datos, LUNES, HOY), datos, HOY)).toBe(96);
  });

  it('lo anterior a empezar a usar la casa no resta', () => {
    const tareas = [tarea('cama', { cadencia: 'diaria', cadaDias: 1 })];
    const datos = { tareas, registros: [] };
    expect(salud(semanaCasa(datos, LUNES, HOY), datos, HOY)).toBe(100);
  });

  it('una periodica vencida resta por dia, con tope', () => {
    const tareas = [tarea('horno', { cadencia: 'periodica', cadaDias: 30 })];
    const datos = { tareas, registros: [hecha('horno', '2026-10-01')] };
    expect(salud(semanaCasa(datos, LUNES, HOY), datos, HOY)).toBe(90);
  });
});

describe('hoyNoLlego', () => {
  it('mueve lo de hoy a los 3 dias siguientes, al mas ligero, y deja las diarias', () => {
    const tareas = [
      tarea('cama', { cadencia: 'diaria', cadaDias: 1 }),
      tarea('fregar', { minutos: 30 }),
      tarea('ropa', { minutos: 20 }),
    ];
    const pendiente = (id: string, fecha: string): RegistroCasa => ({ ...hecha(id, fecha), hechoPor: undefined, hechoEn: undefined, id: `p_${id}` });
    const registros = [hecha('fregar', '2026-11-25'), hecha('ropa', '2026-11-25'), pendiente('fregar', HOY), pendiente('ropa', HOY)];
    const movidas = hoyNoLlego({ tareas, registros }, HOY);
    expect(movidas.map((r) => r.id).sort()).toEqual(['p_fregar', 'p_ropa']);
    expect(movidas.every((r) => r.fecha > HOY && r.fecha <= '2026-12-05')).toBe(true);
    expect(new Set(movidas.map((r) => r.fecha)).size).toBe(2);
  });
});

describe('acciones', () => {
  it('completar sella autor y hora; las gracias van y vienen', () => {
    const r = completar(hecha('a', HOY, 'javi', { hechoPor: undefined, hechoEn: undefined }), 'andrea', new Date('2026-12-02T19:40:00'));
    expect(r.hechoPor).toBe('andrea');
    const k = alternarKudos(r, 'javi');
    expect(k.kudos?.javi).toBeTruthy();
    expect(alternarKudos(k, 'javi').kudos?.javi).toBe('');
  });

  it('las gracias de cada uno sobreviven a la fusion', () => {
    const base = sanitize({}).data;
    const r = hecha('a', HOY);
    const local = { ...base, registrosCasa: [{ ...r, kudos: { andrea: 'x' }, updatedAt: '2026-12-02T10:00:00Z' }] };
    const remoto = { ...base, registrosCasa: [{ ...r, kudos: { javi: 'y' }, updatedAt: '2026-12-02T11:00:00Z' }] };
    expect(merge(local, remoto).registrosCasa?.[0].kudos).toEqual({ andrea: 'x', javi: 'y' });
  });

  it('el saldo de la tienda descuenta lo canjeado', () => {
    const regs = [hecha('a', HOY, 'javi', { minutos: 30, pereza: 2 })];
    expect(saldo(regs, [{ id: 'c', recompensaId: 'x', titulo: 'x', coste: 25, quien: 'javi', fecha: HOY }], 'javi')).toBe(35);
  });
});

describe('datos de ejemplo', () => {
  it('sobreviven al saneado y dan una semana con los dos colores', () => {
    const e = ejemplo(HOY, personas);
    const data = sanitize({ tareasCasa: e.tareas, registrosCasa: e.registros }).data;
    expect(data.tareasCasa).toHaveLength(CATALOGO_BASE.length);
    expect(data.registrosCasa).toHaveLength(e.registros.length);
    const b = balance(semanaCasa(e, LUNES, HOY), personas);
    expect(b.aportes.every((a) => a.puntos > 0)).toBe(true);
    expect(radar(e, HOY).length).toBeGreaterThan(3);
  });
});

describe('asignarPersonas', () => {
  it('equilibra puntos y respeta a quien esta fuera', () => {
    const r = (id: string, fecha: string, minutos: number): RegistroCasa => ({ id, titulo: id, zona: 'general', fecha, minutos, pereza: 1 });
    const out = asignarPersonas(
      [r('a', '2026-12-03', 60), r('b', '2026-12-04', 30), r('c', '2026-12-04', 30)],
      [{ id: 'javi', fuera: ['2026-12-03'] }, { id: 'andrea', fuera: [] }],
      {},
    );
    expect(out.map((x) => x.para)).toEqual(['andrea', 'javi', 'javi']);
  });
});

describe('bitacora y gracias', () => {
  const regs: RegistroCasa[] = [
    hecha('a', '2026-12-01', 'javi', { hechoEn: '2026-12-01T10:00:00', kudos: { andrea: '2026-12-01T12:00:00', javi: '2026-12-01T12:00:00' } }),
    hecha('b', '2026-12-02', 'andrea', { hechoEn: '2026-12-02T09:00:00', kudos: { javi: '' } }),
  ];

  it('ordena hechas, gracias y canjes de lo mas reciente a lo mas antiguo', () => {
    const b = bitacora(regs, [{ id: 'c', recompensaId: 'x', titulo: 'Masaje', coste: 50, quien: 'javi', fecha: '2026-11-25' }], '2026-11-20', '2026-12-02');
    expect(b.map((e) => e.tipo)).toEqual(['hecha', 'gracias', 'hecha', 'canje']);
    expect(b[1]).toMatchObject({ quien: 'andrea', para: 'javi' });
  });

  it('solo cuentan las gracias de otros, posteriores a la ultima vez que se miro', () => {
    expect(graciasRecibidas(regs, 'javi').map((g) => g.de)).toEqual(['andrea']);
    expect(graciasRecibidas(regs, 'javi', '2026-12-01T13:00:00')).toEqual([]);
    expect(graciasRecibidas(regs, 'andrea')).toEqual([]);
  });
});

describe('trabajoDominical', () => {
  const data = (extra = {}) => ({ ...sanitize({}).data, tareasCasa: [tarea('a', { minutos: 30 }), tarea('b')], ...extra });

  it('el domingo reparte la semana siguiente; si la IA falla, igual', async () => {
    const ia = { planificar: async () => { throw new Error('sin saldo'); }, cronica: async () => null };
    const r = await trabajoDominical(data(), '2026-12-06', ia);
    expect(r.registros.map((x) => x.para).sort()).toEqual(['andrea', 'javi']);
    expect(r.registros.every((x) => x.fecha >= '2026-12-07')).toBe(true);
  });

  it('usa lo que diga la IA cuando es valido', async () => {
    const ia = {
      planificar: async () => ({ asignaciones: [{ tareaId: idSemanal('a', '2026-12-07'), fecha: '2026-12-10', persona: 'andrea' }], resumen: '' }),
      cronica: async () => null,
    };
    const r = await trabajoDominical(data(), '2026-12-06', ia);
    expect(r.registros.find((x) => x.tareaId === 'a')).toMatchObject({ fecha: '2026-12-10', para: 'andrea' });
    expect(r.registros.find((x) => x.tareaId === 'b')?.para).toBe('javi');
  });
});

describe('no aplica', () => {
  const cena = tarea('cena', { cadencia: 'diaria', cadaDias: 1, minutos: 40, pereza: 1.5 });
  const cama = tarea('cama', { cadencia: 'diaria', cadaDias: 1, minutos: 5 });

  it('no suma a nadie, no resta salud ni bloquea el bonus del dia', () => {
    const base = { ...hecha('cena', LUNES), id: `rc_cena_${LUNES}`, hechoPor: undefined, hechoEn: undefined };
    const registros = [
      marcarNoAplica(base, 'javi', new Date('2026-11-30T20:00:00')),
      { ...hecha('cama', LUNES, 'andrea', { minutos: 5 }), id: `rc_cama_${LUNES}` },
      hecha('cama', '2026-11-29'),
    ];
    const datos = { tareas: [cena, cama], registros };
    const s = semanaCasa(datos, LUNES, HOY);
    expect(s.dias[0].bonus).toBe(true);
    expect(s.dias[0].minutos).toBe(5);
    const b = balance(s, personas);
    expect(b.aportes.find((a) => a.persona === 'javi')?.puntos).toBe(0);
    // Martes sin hacer nada: cena y cama restan 2 cada una; el lunes no resta.
    expect(salud(s, datos, HOY)).toBe(96);
  });

  it('se deshace y queda pendiente; no se puede mover; sale en la bitacora', () => {
    const r = marcarNoAplica(hecha('a', HOY, 'javi', { hechoPor: undefined, hechoEn: undefined }), 'andrea', new Date('2026-12-02T10:00:00'));
    expect(r.hechoPor).toBeUndefined();
    expect(deshacer(r).noAplica).toBeUndefined();
    const s = semanaCasa({ tareas: [tarea('a')], registros: [r] }, LUNES, HOY);
    expect(sePuedeMover(s.dias[2].items[0])).toBe(false);
    expect(bitacora([r], [], LUNES, HOY)[0]).toMatchObject({ tipo: 'noaplica', quien: 'andrea' });
  });

  it('sobrevive al saneado y una hecha no puede estar a la vez como no aplica', () => {
    const r = marcarNoAplica(hecha('a', HOY, 'javi', { hechoPor: undefined, hechoEn: undefined }), 'andrea');
    expect(sanitize({ registrosCasa: [r] }).data.registrosCasa?.[0].noAplica?.por).toBe('andrea');
    expect(sanitize({ registrosCasa: [{ ...hecha('a', HOY), noAplica: r.noAplica }] }).data.registrosCasa?.[0].noAplica).toBeUndefined();
  });
});

describe('viajes (casa en pausa)', () => {
  // Jueves 3 a sabado 5 fuera.
  const viaje = { desde: '2026-12-03', hasta: '2026-12-05', motivo: 'Lisboa' };
  const cama = tarea('cama', { cadencia: 'diaria', cadaDias: 1, minutos: 5 });

  it('los dias de viaje no tienen diarias ni semanales y salen marcados', () => {
    const tareas = [cama, ...['a', 'b', 'c'].map((id) => tarea(id, { minutos: 30 }))];
    const s = semanaCasa({ tareas, registros: [hecha('cama', '2026-11-29')], pausas: [viaje] }, LUNES, HOY);
    const fuera = s.dias.filter((d) => d.pausa);
    expect(fuera.map((d) => d.fecha)).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
    expect(fuera.every((d) => d.items.length === 0 && d.minutos === 0)).toBe(true);
    expect(fuera[0].pausa?.motivo).toBe('Lisboa');
    // Las semanales caen en miercoles o domingo.
    expect(s.porGuardar.every((r) => r.fecha === HOY || r.fecha === '2026-12-06')).toBe(true);
    expect(s.porGuardar).toHaveLength(3);
  });

  it('lo pendiente ya guardado en un dia de viaje se recoloca; lo hecho se queda', () => {
    const pendiente = { ...hecha('a', '2026-12-04'), id: idSemanal('a', LUNES), hechoPor: undefined, hechoEn: undefined };
    const extra = { ...hecha('x', '2026-12-04', 'andrea'), tareaId: undefined, extra: true, id: 'ex' };
    const s = semanaCasa({ tareas: [tarea('a')], registros: [pendiente, extra], pausas: [viaje] }, LUNES, HOY);
    expect(s.dias[4].items.map((i) => i.id)).toEqual(['ex']);
    expect(s.porGuardar.map((r) => r.id)).toEqual([idSemanal('a', LUNES)]);
    expect(s.porGuardar[0].fecha).not.toBe('2026-12-04');
  });

  it('el reloj de las periodicas se para durante el viaje', () => {
    const t = tarea('horno', { cadencia: 'periodica', cadaDias: 3 });
    const registros = [hecha('horno', '2026-12-01')];
    expect(vencimiento(t, registros, HOY)).toBe('2026-12-04');
    // 2 de diciembre cuenta, 3-5 no: el tercer dia en casa es el 7.
    expect(vencimiento(t, registros, HOY, [viaje])).toBe('2026-12-07');
    // Nunca hecha y hoy de viaje: toca el primer dia de vuelta.
    expect(vencimiento(t, [], '2026-12-04', [viaje])).toBe('2026-12-06');
    expect(siguienteActivo('2026-12-03', [viaje, { desde: '2026-12-06', hasta: '2026-12-06' }])).toBe('2026-12-07');
  });

  it('un comodin que vence en el viaje pasa al dia de vuelta', () => {
    const t = tarea('horno', { cadencia: 'periodica', cadaDias: 30 });
    const s = semanaCasa({ tareas: [t], registros: [hecha('horno', '2026-11-02')], pausas: [{ desde: '2026-12-01', hasta: '2026-12-03' }] }, LUNES, HOY);
    // Vencia el 2; los 3 dias de pausa (1, 2 y 3) no corren: vence el 5.
    expect(s.comodines[0].fecha).toBe('2026-12-05');
  });

  it('los dias de viaje no restan salud', () => {
    const datos = { tareas: [cama], registros: [hecha('cama', '2026-11-29')], pausas: [{ desde: LUNES, hasta: '2026-12-01' }] };
    expect(salud(semanaCasa(datos, LUNES, HOY), datos, HOY)).toBe(100);
  });

  it('hoy no llego salta los dias de viaje', () => {
    const tareas = [tarea('fregar', { minutos: 30 })];
    const registros = [hecha('fregar', '2026-11-25'), { ...hecha('fregar', HOY), id: 'p', hechoPor: undefined, hechoEn: undefined }];
    const movidas = hoyNoLlego({ tareas, registros, pausas: [viaje] }, HOY);
    expect(movidas).toHaveLength(1);
    expect(movidas[0].fecha >= '2026-12-06').toBe(true);
  });

  it('sobrevive al saneado y a la fusion', () => {
    const p = { id: 'pz1', desde: '2026-12-10', hasta: '2026-12-03', motivo: 'Al reves', updatedAt: '2026-12-01T00:00:00Z' };
    const limpio = sanitize({ pausasCasa: [p, { id: 'mal', desde: 'ayer', hasta: 'hoy' }] }).data;
    expect(limpio.pausasCasa).toEqual([{ ...p, desde: '2026-12-03', hasta: '2026-12-10' }]);
    const a = { ...limpio, pausasCasa: [] };
    expect(merge(a, limpio).pausasCasa).toHaveLength(1);
  });
});

describe('borrar de la bitacora', () => {
  const extra = { ...hecha('x', HOY, 'andrea'), id: 'ex', tareaId: undefined, extra: true };
  const tareaHecha = { ...hecha('banos', HOY, 'javi'), id: 'rb', kudos: { andrea: '2026-12-02T19:00:00' } };
  const canje = { id: 'cj1', recompensaId: 'cine', titulo: 'Cine', coste: 50, quien: 'javi', fecha: HOY };
  const entradas = bitacora([extra, tareaHecha], [canje], LUNES, HOY);
  const entrada = (clave: string) => entradas.find((e) => e.clave === clave)!;
  const regs = [extra, tareaHecha];

  it('una extra desaparece', () => {
    expect(borrarEntrada(entrada('h_ex'), regs)?.borrar).toEqual({ tipo: 'registro', id: 'ex' });
  });

  it('una tarea del catalogo vuelve a pendiente sin sus gracias', () => {
    const b = borrarEntrada(entrada('h_rb'), regs)!;
    expect(b.guardar?.hechoPor).toBeUndefined();
    expect(b.guardar?.kudos).toEqual({ andrea: '' });
    expect(bitacora([b.guardar!], [], LUNES, HOY)).toHaveLength(0);
  });

  it('unas gracias se retiran y la tarea sigue hecha', () => {
    const b = borrarEntrada(entrada('k_rb_andrea'), regs)!;
    expect(b.guardar?.hechoPor).toBe('javi');
    expect(b.guardar?.kudos?.andrea).toBe('');
  });

  it('un canje se anula y un no aplica vuelve a pendiente', () => {
    expect(borrarEntrada(entrada('c_cj1'), regs)?.borrar).toEqual({ tipo: 'canje', id: 'cj1' });
    const na = marcarNoAplica({ ...tareaHecha, hechoPor: undefined, hechoEn: undefined }, 'andrea');
    const e = bitacora([na], [], LUNES, '2026-12-31')[0];
    expect(borrarEntrada(e, [na])?.guardar?.noAplica).toBeUndefined();
  });
});

describe('balance acumulado', () => {
  it('no se reinicia el lunes: suma todas las semanas', () => {
    const tareas = [tarea('banos', { minutos: 30 })];
    const registros = [
      { ...hecha('banos', '2026-11-18', 'javi', { minutos: 30 }), id: 'a' },
      { ...hecha('banos', '2026-11-25', 'javi', { minutos: 30 }), id: 'b' },
      { ...hecha('banos', HOY, 'andrea', { minutos: 30 }), id: 'c' },
    ];
    const datos = { tareas, registros };
    const semana = balance(semanaCasa(datos, LUNES, HOY), personas);
    const total = balanceTotal(datos, personas, HOY);
    expect(semana.aportes.map((a) => a.puntos)).toEqual([0, 30]);
    expect(total.aportes.map((a) => a.puntos)).toEqual([60, 30]);
    expect(total.total).toBe(90);
    expect(total.equilibrado).toBe(false);
  });

  it('sin nada hecho, a la mitad', () => {
    expect(balanceTotal({ tareas: [], registros: [] }, personas, HOY).fraccion).toBe(0.5);
  });
});

describe('no se pierde nada apuntado', () => {
  it('una semanal movida a la semana siguiente no se vuelve a crear ni se pisa', () => {
    // El domingo 29-nov "Hoy no llego" pasa la semanal al lunes 30 (otra semana).
    const movida = { ...hecha('banos', LUNES, 'javi'), id: idSemanal('banos', '2026-11-23') };
    const s = semanaCasa({ tareas: [tarea('banos')], registros: [movida] }, '2026-11-23', '2026-11-29');
    expect(s.porGuardar.map((r) => r.id)).not.toContain(idSemanal('banos', '2026-11-23'));
  });

  it('lo generado solo nunca pisa una hecha o un no aplica', () => {
    const h = { ...hecha('a', HOY), id: 'x' };
    const na = marcarNoAplica({ ...hecha('b', HOY), id: 'y', hechoPor: undefined, hechoEn: undefined }, 'javi');
    const libre = { ...hecha('c', HOY), id: 'z', hechoPor: undefined, hechoEn: undefined };
    const nuevos = [{ ...h, hechoPor: undefined, hechoEn: undefined }, { ...na, noAplica: undefined }, { ...libre, fecha: '2026-12-03' }];
    expect(sinPisarHechas([h, na, libre], nuevos).map((r) => r.id)).toEqual(['z']);
  });
});
