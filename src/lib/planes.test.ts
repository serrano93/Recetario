import { describe, expect, it } from 'vitest';
import type { AppData, Gasto, Pieza, Proyecto } from '../types.js';
import { merge, conLapidas } from './merge.js';
import { parsePieza, parseProyecto, sanitize, sanitizePartial } from './validate.js';
import {
  agendaDelDia,
  ahorroMensual,
  costeCompras,
  cuentaAtras,
  diasConPlanes,
  eventosTrasCambiar,
  gastadoEn,
  ordenarProyectos,
  progresoAhorro,
  proximoPlan,
  resumenProyecto,
  sortear,
} from './planes.js';

const base = (extra: Partial<AppData> = {}): AppData => ({
  version: 1,
  people: [
    { id: 'javi', name: 'Javi', color: '#000' },
    { id: 'andrea', name: 'Andrea', color: '#111' },
  ],
  recipes: [],
  plan: [],
  events: [],
  compra: [],
  compradosIds: [],
  despensa: [],
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...extra,
});

const proyecto = (extra: Partial<Proyecto> = {}): Proyecto => ({
  id: 'p1',
  tipo: 'viaje',
  titulo: 'Lisboa',
  estado: 'en-marcha',
  color: 'terracota',
  ...extra,
});

const pieza = (extra: Partial<Pieza> = {}): Pieza => ({
  id: 'z1',
  proyectoId: 'p1',
  tipo: 'parada',
  titulo: 'Torre de Belém',
  ...extra,
});

describe('validar planes', () => {
  it('un plan sin titulo se descarta y los valores raros se acotan', () => {
    expect(parseProyecto({ titulo: '  ' })).toBeNull();
    const p = parseProyecto({ titulo: 'Reforma', tipo: 'inventado', estado: 'x', color: 'rosa', presupuesto: -5, hasta: '2026-12-01', desde: '2026-12-10' });
    expect(p).toMatchObject({ tipo: 'libre', estado: 'idea', color: 'oliva', presupuesto: undefined, desde: '2026-12-10', hasta: '2026-12-10' });
  });

  it('solo se admiten enlaces http(s) en url, imagen y portada', () => {
    const z = parsePieza({ proyectoId: 'p', tipo: 'enlace', titulo: 'Sofá', url: 'javascript:alert(1)', imagen: 'data:image/png;base64,AAA' }, new Set());
    expect(z?.url).toBeUndefined();
    expect(z?.imagen).toBeUndefined();
    expect(parsePieza({ proyectoId: 'p', tipo: 'enlace', titulo: 'Sofá', url: 'https://ikea.es/sofa' }, new Set())?.url).toBe('https://ikea.es/sofa');
    expect(parseProyecto({ titulo: 'X', portada: 'ftp://x/y.png' })?.portada).toBeUndefined();
  });

  it('una pieza necesita plan, titulo y un tipo conocido', () => {
    expect(parsePieza({ titulo: 'a', tipo: 'parada' }, new Set())).toBeNull();
    expect(parsePieza({ proyectoId: 'p', tipo: 'rara', titulo: 'a' }, new Set())).toBeNull();
    const z = parsePieza({ proyectoId: 'p', tipo: 'idea', titulo: 'Cena', nivel: 9, hora: '25', quien: 'intruso', valoraciones: { javi: 4, fantasma: 5 } }, new Set(['javi']));
    expect(z).toMatchObject({ nivel: undefined, hora: undefined, quien: undefined, valoraciones: { javi: 4 } });
  });

  it('sanitize conserva planes y piezas y tira las piezas huerfanas', () => {
    const { data } = sanitize({
      people: [{ id: 'javi', name: 'Javi' }],
      proyectos: [proyecto()],
      piezas: [pieza(), pieza({ id: 'z2', proyectoId: 'no-existe' })],
    });
    expect(data.proyectos).toHaveLength(1);
    expect(data.piezas?.map((p) => p.id)).toEqual(['z1']);
  });

  it('sanitizePartial acepta planes y piezas sueltos', () => {
    const { patch, counts } = sanitizePartial({ proyectos: [proyecto()], piezas: [pieza()] }, new Set());
    expect(patch.proyectos).toHaveLength(1);
    expect(counts.piezas).toBe(1);
  });

  it('un gasto conserva el plan al que pertenece', () => {
    const { data } = sanitize({
      people: [{ id: 'javi', name: 'Javi' }],
      gastos: [{ concepto: 'Hotel', cantidad: 200, pagadoPor: 'javi', proyecto: 'p1' }],
    });
    expect(data.gastos?.[0].proyecto).toBe('p1');
  });
});

describe('fusionar planes entre dos moviles', () => {
  it('lo que anade cada uno al mismo plan se junta', () => {
    const a = base({ proyectos: [proyecto()], piezas: [pieza({ id: 'a' })] });
    const b = base({ proyectos: [proyecto()], piezas: [pieza({ id: 'b', titulo: 'Alfama' })] });
    expect(merge(a, b).piezas?.map((p) => p.id).sort()).toEqual(['a', 'b']);
  });

  it('gana la edicion mas reciente', () => {
    const a = base({ proyectos: [proyecto({ titulo: 'Lisboa', updatedAt: '2026-11-02T00:00:00.000Z' })] });
    const b = base({ proyectos: [proyecto({ titulo: 'Oporto', updatedAt: '2026-11-03T00:00:00.000Z' })] });
    expect(merge(a, b).proyectos?.[0].titulo).toBe('Oporto');
  });

  it('lo borrado con lapida no resucita', () => {
    const viejo = base({ proyectos: [proyecto()], piezas: [pieza()] });
    const borrado = base({ proyectos: [], piezas: [], deleted: conLapidas(viejo, ['p1', 'z1']) });
    const r = merge(borrado, viejo);
    expect(r.proyectos).toEqual([]);
    expect(r.piezas).toEqual([]);
  });

  it('un documento antiguo sin planes sigue fusionando', () => {
    const r = merge(base(), base({ proyectos: [proyecto()] }));
    expect(r.proyectos).toHaveLength(1);
  });
});

describe('viaje y calendario de comidas', () => {
  it('un viaje con fechas crea un plan que bloquea comida y cena', () => {
    const { events, eventoId } = eventosTrasCambiar([], proyecto({ desde: '2026-12-05', hasta: '2026-12-08' }));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: eventoId, title: 'Lisboa', from: '2026-12-05', to: '2026-12-08', blocks: ['comida', 'cena'], people: [] });
  });

  it('cambiar las fechas actualiza el mismo plan, sin duplicar', () => {
    const uno = eventosTrasCambiar([], proyecto({ desde: '2026-12-05' }));
    const dos = eventosTrasCambiar(uno.events, proyecto({ desde: '2026-12-06', hasta: '2026-12-09', eventoId: uno.eventoId, titulo: 'Lisboa y Sintra' }));
    expect(dos.events).toHaveLength(1);
    expect(dos.events[0]).toMatchObject({ id: uno.eventoId, from: '2026-12-06', to: '2026-12-09', title: 'Lisboa y Sintra' });
  });

  it('sin fechas, o ya hecho, el plan vinculado desaparece; los demas no se tocan', () => {
    const ajeno = { id: 'otro', title: 'Cena', people: [], from: '2026-12-01', to: '2026-12-01', blocks: [] };
    const uno = eventosTrasCambiar([ajeno], proyecto({ desde: '2026-12-05' }));
    expect(eventosTrasCambiar(uno.events, proyecto({ eventoId: uno.eventoId })).events).toEqual([ajeno]);
    expect(eventosTrasCambiar(uno.events, proyecto({ eventoId: uno.eventoId, desde: '2026-12-05', estado: 'hecho' })).events).toEqual([ajeno]);
  });

  it('una casa o una meta no crean plan aunque tengan fechas', () => {
    expect(eventosTrasCambiar([], proyecto({ tipo: 'casa', desde: '2026-12-05' })).events).toEqual([]);
  });
});

describe('dinero de un plan', () => {
  const gasto = (cantidad: number, proyecto?: string): Gasto => ({ id: String(cantidad), fecha: '2026-12-01', concepto: 'x', cantidad, pagadoPor: 'javi', imputadoA: ['javi'], proyecto });

  it('lo gastado es la suma de sus gastos, sin errores de coma flotante', () => {
    expect(gastadoEn([gasto(0.1, 'p1'), gasto(0.2, 'p1'), gasto(50, 'otro'), gasto(7)], 'p1')).toBe(0.3);
  });

  it('el ahorro suma aportaciones y calcula la fraccion', () => {
    const piezas = [pieza({ tipo: 'aportacion', precio: 300 }), pieza({ id: 'b', tipo: 'aportacion', precio: 200.5 }), pieza({ id: 'c', tipo: 'tarea', precio: 99 })];
    expect(progresoAhorro(piezas, 1000)).toEqual({ ahorrado: 500.5, fraccion: 0.5005 });
    expect(progresoAhorro(piezas, 100).fraccion).toBe(1);
    expect(progresoAhorro([], undefined).fraccion).toBe(0);
  });

  it('cuanto ahorrar al mes', () => {
    // 1.200 € que faltan en 6 meses (183 dias) = 200 €/mes.
    expect(ahorroMensual(1500, 300, '2027-06-01', '2026-12-01')).toBe(200);
    expect(ahorroMensual(1500, 1500, '2027-06-01', '2026-12-01')).toBeNull();
    expect(ahorroMensual(1500, 0, '2026-11-01', '2026-12-01')).toBeNull();
    expect(ahorroMensual(1500, 0, undefined)).toBeNull();
  });

  it('el coste de la casa separa lo previsto de lo que ya esta', () => {
    const piezas = [
      pieza({ tipo: 'compra', precio: 400, estado: 'en-casa' }),
      pieza({ id: 'b', tipo: 'compra', precio: 250.5, estado: 'pedido' }),
      pieza({ id: 'c', tipo: 'compra', estado: 'idea' }),
    ];
    expect(costeCompras(piezas)).toEqual({ previsto: 650.5, encasa: 400 });
  });
});

describe('cuenta atras y resumen', () => {
  it('habla de dias, de mañana y de en curso', () => {
    expect(cuentaAtras('2026-12-05', '2026-12-08', '2026-12-01')).toBe('en 4 días');
    expect(cuentaAtras('2026-12-02', undefined, '2026-12-01')).toBe('mañana');
    expect(cuentaAtras('2026-12-05', '2026-12-08', '2026-12-06')).toBe('en curso');
    expect(cuentaAtras('2026-12-05', '2026-12-08', '2026-12-09')).toBe('terminado');
    expect(cuentaAtras(undefined, undefined)).toBeNull();
  });

  it('cada tipo resume lo suyo', () => {
    const hoy = '2026-12-01';
    expect(resumenProyecto(proyecto({ desde: '2026-12-05', hasta: '2026-12-08' }), [pieza({ tipo: 'tarea', hecho: true }), pieza({ id: 'b', tipo: 'tarea' })], [], hoy)).toEqual({
      linea: 'en 4 días · 5/12–8/12',
      progreso: 0.5,
    });
    expect(resumenProyecto(proyecto({ tipo: 'meta', objetivoAhorro: 1000 }), [pieza({ tipo: 'aportacion', precio: 250 })], [], hoy)).toEqual({ linea: '250 € de 1000 €', progreso: 0.25 });
    expect(resumenProyecto(proyecto({ tipo: 'citas' }), [pieza({ tipo: 'idea' }), pieza({ id: 'b', tipo: 'idea', hecho: true })], [], hoy).linea).toBe('1 por hacer · 1 hechas');
    expect(resumenProyecto(proyecto({ tipo: 'casa' }), [], [], hoy).linea).toBe('Sin compras todavía');
  });

  it('ordena lo proximo primero y lo hecho al final', () => {
    const r = ordenarProyectos([
      proyecto({ id: 'hecho', titulo: 'A', estado: 'hecho' }),
      proyecto({ id: 'tarde', titulo: 'B', desde: '2027-01-01' }),
      proyecto({ id: 'pronto', titulo: 'C', desde: '2026-12-05' }),
      proyecto({ id: 'idea', titulo: 'D', estado: 'idea' }),
    ]);
    expect(r.map((p) => p.id)).toEqual(['pronto', 'tarde', 'idea', 'hecho']);
  });
});

describe('agenda', () => {
  const data = base({
    events: [
      { id: 'ev-viaje', title: 'Lisboa', people: [], from: '2026-12-05', to: '2026-12-07', blocks: ['comida', 'cena'] },
      { id: 'ev-cena', title: 'Cena con Marta', people: [], from: '2026-12-05', to: '2026-12-05', blocks: [] },
    ],
    proyectos: [proyecto({ desde: '2026-12-05', hasta: '2026-12-07', eventoId: 'ev-viaje' }), proyecto({ id: 'p2', tipo: 'citas', titulo: 'Citas', color: 'arcilla' })],
    piezas: [
      pieza({ fecha: '2026-12-05', hora: '10:00' }),
      pieza({ id: 'b', fecha: '2026-12-05', titulo: 'Cena', tipo: 'idea', proyectoId: 'p2' }),
      pieza({ id: 'c', fecha: '2026-12-05', hecho: true, titulo: 'Hecha' }),
      pieza({ id: 'd', fecha: '2026-12-06', titulo: 'Otro dia' }),
    ],
  });

  it('junta viaje, paradas y planes sueltos, sin duplicar el viaje; lo que no tiene hora va primero', () => {
    const titulos = agendaDelDia(data, '2026-12-05').map((i) => i.titulo);
    expect(titulos).toEqual(['Cena', 'Cena con Marta', 'Lisboa', 'Torre de Belém']);
  });

  it('lo hecho y lo de otros dias no sale', () => {
    expect(agendaDelDia(data, '2026-12-06').map((i) => i.titulo)).toEqual(['Lisboa', 'Otro dia']);
  });

  it('marca los dias con algo', () => {
    const m = diasConPlanes(data, ['2026-12-04', '2026-12-05', '2026-12-08']);
    expect([...m.keys()]).toEqual(['2026-12-05']);
  });
});

describe('sortear', () => {
  const ideas = [
    pieza({ id: '1', tipo: 'idea', titulo: 'Sushi', zona: 'Restaurante', nivel: 2, lugar: 'fuera' }),
    pieza({ id: '2', tipo: 'idea', titulo: 'Peli', zona: 'Peli o serie', nivel: 1, lugar: 'casa' }),
    pieza({ id: '3', tipo: 'idea', titulo: 'Hecha', hecho: true }),
    pieza({ id: '4', tipo: 'tarea', titulo: 'No es idea' }),
  ];

  it('solo entre las ideas por hacer', () => {
    expect(sortear(ideas, {}, () => 0)?.titulo).toBe('Sushi');
    expect(sortear(ideas, {}, () => 0.99)?.titulo).toBe('Peli');
  });

  it('respeta los filtros', () => {
    expect(sortear(ideas, { nivelMax: 1 })?.titulo).toBe('Peli');
    expect(sortear(ideas, { categoria: 'Restaurante' })?.titulo).toBe('Sushi');
    expect(sortear(ideas, { lugar: 'casa' })?.titulo).toBe('Peli');
    expect(sortear(ideas, { categoria: 'Escapada' })).toBeNull();
    expect(sortear([])).toBeNull();
  });
});

describe('proximoPlan', () => {
  it('es lo primero que aparece en la agenda a partir de hoy', () => {
    const data = base({
      events: [{ id: 'e', title: 'Cena con Marta', people: [], from: '2026-12-09', to: '2026-12-09', blocks: [] }],
      proyectos: [proyecto({ id: 'p2', tipo: 'citas', color: 'arcilla' })],
      piezas: [pieza({ id: 'x', proyectoId: 'p2', tipo: 'idea', titulo: 'Cine', fecha: '2026-12-05' })],
    });
    expect(proximoPlan(data, '2026-12-01')).toMatchObject({ fecha: '2026-12-05', item: { titulo: 'Cine' } });
    expect(proximoPlan(data, '2026-12-06')).toMatchObject({ fecha: '2026-12-09' });
  });

  it('sin nada por delante, null', () => {
    expect(proximoPlan(base(), '2026-12-01')).toBeNull();
  });
});
