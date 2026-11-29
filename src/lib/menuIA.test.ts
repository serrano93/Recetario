import { describe, expect, it } from 'vitest';
import type { AppData, Recipe } from '../types.js';
import {
  huecosDelPlan,
  inicioSugerido,
  kcalDeReceta,
  kcalDelDia,
  leerEsbozo,
  leerReceta,
  mensajesDetalle,
  mensajesEsbozo,
  racionesPorPersona,
} from './menuIA.js';

const personas = [
  { id: 'javi', name: 'Javi', objetivos: { kcal: 2400 } },
  { id: 'andrea', name: 'Andrea', objetivos: { kcal: 1700 } },
];

const datos = (extra: Partial<AppData> = {}): AppData =>
  ({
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
    updatedAt: '',
    ...extra,
  }) as AppData;

describe('huecosDelPlan', () => {
  it('separa libres, ocupados y bloqueados', () => {
    const data = datos({
      plan: [{ id: 'e1', date: '2026-12-01', slot: 'comida', people: ['javi', 'andrea'], text: 'sobras' }],
      events: [
        { id: 'v', title: 'Viaje', people: [], from: '2026-12-02', to: '2026-12-02', blocks: ['comida', 'cena'] },
      ],
    });
    const h = huecosDelPlan(data, '2026-12-01', 3);
    expect(h.ocupados).toEqual([{ fecha: '2026-12-01', slot: 'comida' }]);
    expect(h.bloqueados).toEqual([
      { fecha: '2026-12-02', slot: 'comida' },
      { fecha: '2026-12-02', slot: 'cena' },
    ]);
    expect(h.libres).toHaveLength(3);
  });

  it('puede limitarse a las cenas', () => {
    const h = huecosDelPlan(datos(), '2026-12-01', 2, ['cena']);
    expect(h.libres.map((x) => x.slot)).toEqual(['cena', 'cena']);
  });

  it('un solo viajero no bloquea el hueco para el otro', () => {
    const data = datos({
      events: [{ id: 'v', title: 'Andrea de viaje', people: ['andrea'], from: '2026-12-01', to: '2026-12-01', blocks: ['cena'] }],
    });
    expect(huecosDelPlan(data, '2026-12-01', 1).bloqueados).toEqual([]);
  });
});

describe('mensajes', () => {
  const base = {
    huecos: [{ fecha: '2026-12-01', slot: 'cena' as const }],
    personas,
    estrella: ['calabacin'],
    gastar: ['  espinacas ', ''],
    evitar: ['picante'],
    estilo: ['rapido'],
    conocidas: [{ id: 'r1', name: 'Lentejas' }],
  };

  it('el esbozo lleva los huecos, los objetivos y los ingredientes', () => {
    const [sistema, usuario] = mensajesEsbozo(base);
    expect(sistema.role).toBe('system');
    expect(sistema.content).toContain('json');
    expect(usuario.content).toContain('2026-12-01 cena');
    expect(usuario.content).toContain('Javi: 2400 kcal');
    expect(usuario.content).toContain('Hay que gastar si o si: espinacas');
    expect(usuario.content).toContain('r1: Lentejas');
  });

  it('sin objetivos lo dice, y sin ingredientes tambien', () => {
    const [, u] = mensajesEsbozo({ ...base, personas: [{ id: 'a', name: 'A' }], estrella: [], gastar: [], evitar: [], conocidas: [] });
    expect(u.content).toContain('A: sin objetivo');
    expect(u.content).toContain('Ingredientes estrella: ninguno');
    expect(u.content).not.toContain('Recetas que ya tenemos');
  });

  it('el detalle pide la receta de un plato', () => {
    const [s, u] = mensajesDetalle({ plato: { nombre: 'Tortilla', resumen: 'de patata' }, slot: 'cena', comensales: 2, usar: ['cebolla'], evitar: [] });
    expect(s.content).toContain('json');
    expect(u.content).toContain('Tortilla (de patata)');
    expect(u.content).toContain('cebolla');
  });
});

describe('leerEsbozo', () => {
  const huecos = [
    { fecha: '2026-12-01', slot: 'comida' as const },
    { fecha: '2026-12-01', slot: 'cena' as const },
  ];

  it('acepta un json normal y lo ordena', () => {
    const txt = JSON.stringify({
      platos: [
        { fecha: '2026-12-01', slot: 'cena', nombre: 'Crema', resumen: 'de calabaza', kcalAprox: 450 },
        { fecha: '2026-12-01', slot: 'comida', nombre: 'Lentejas', kcalAprox: '700', recetaId: 'r1' },
      ],
    });
    const { platos, avisos } = leerEsbozo(txt, huecos, [{ id: 'r1' }]);
    expect(avisos).toEqual([]);
    expect(platos.map((p) => p.nombre)).toEqual(['Lentejas', 'Crema']);
    expect(platos[0]).toMatchObject({ kcalAprox: 700, recetaId: 'r1' });
  });

  it('tolera las vallas de codigo', () => {
    const txt = '```json\n{"platos":[{"fecha":"2026-12-01","slot":"cena","nombre":"Sopa"}]}\n```';
    expect(leerEsbozo(txt, huecos).platos).toHaveLength(1);
  });

  it('descarta huecos no pedidos, repetidos y recetaId inventados, y avisa de los que faltan', () => {
    const txt = JSON.stringify({
      platos: [
        { fecha: '2026-12-01', slot: 'cena', nombre: 'Sopa', recetaId: 'inventada' },
        { fecha: '2026-12-01', slot: 'cena', nombre: 'Otra sopa' },
        { fecha: '2026-12-09', slot: 'cena', nombre: 'Fuera de rango' },
        { fecha: 'mañana', slot: 'cena', nombre: 'Sin fecha' },
        { fecha: '2026-12-01', slot: 'desayuno', nombre: 'Tostada' },
      ],
    });
    const { platos, avisos } = leerEsbozo(txt, huecos);
    expect(platos).toHaveLength(1);
    expect(platos[0].recetaId).toBeUndefined();
    expect(avisos).toEqual(['La IA no propuso 1 hueco.']);
  });

  it('con basura no lanza', () => {
    expect(leerEsbozo('no es json', huecos).platos).toEqual([]);
    expect(leerEsbozo('{"platos":"nada"}', huecos).platos).toEqual([]);
    expect(leerEsbozo('null', huecos).platos).toEqual([]);
  });
});

describe('leerReceta', () => {
  it('convierte la respuesta en una receta con nutricion', () => {
    const r = leerReceta(
      JSON.stringify({
        name: 'Pollo con arroz',
        servings: 2,
        minutes: 30,
        ingredients: [{ name: 'pechuga de pollo', qty: 300, unit: 'g' }],
        steps: 'Uno\nDos',
        nutricion: { kcal: 610, prot: 42, hc: 55, grasa: 22 },
      }),
      new Set(['javi']),
    );
    expect(r?.name).toBe('Pollo con arroz');
    expect(r?.nutricionIA).toEqual({ kcal: 610, prot: 42, hc: 55, grasa: 22 });
    expect(r?.id).toBeTruthy();
  });

  it('sin ingredientes no sirve', () => {
    expect(leerReceta('{"name":"Vacia","ingredients":[]}', new Set())).toBeNull();
    expect(leerReceta('no json', new Set())).toBeNull();
  });
});

describe('racionesPorPersona', () => {
  it('a mas objetivo, mas racion; redondeado al cuarto', () => {
    // Comida: 40 % del dia. Javi 960 kcal, Andrea 680 kcal, plato de 700 kcal.
    const r = racionesPorPersona(personas, 'comida', 700);
    expect(r.javi).toBe(1.25);
    expect(r.andrea).toBe(1);
  });

  it('se acota por arriba y por abajo', () => {
    expect(racionesPorPersona(personas, 'comida', 100).javi).toBe(1.75);
    expect(racionesPorPersona(personas, 'cena', 5000).andrea).toBe(0.5);
  });

  it('sin objetivo o sin calorias vale 1', () => {
    expect(racionesPorPersona([{ id: 'x', name: 'X' }], 'comida', 700).x).toBe(1);
    expect(racionesPorPersona(personas, 'comida', undefined)).toEqual({ javi: 1, andrea: 1 });
  });
});

describe('kcalDeReceta y kcalDelDia', () => {
  const receta = (extra: Partial<Recipe>): Recipe => ({
    id: 'r', name: 'R', tags: [], servings: 2, ingredients: [{ name: 'cosa rarisima', qty: 1, unit: 'ud' }], steps: '', fits: [], ...extra,
  });

  it('si el catalogo no reconoce nada usa la estimacion de la IA', () => {
    expect(kcalDeReceta(receta({ nutricionIA: { kcal: 640, prot: 1, hc: 1, grasa: 1 } }))).toBe(640);
    expect(kcalDeReceta(receta({}))).toBeUndefined();
  });

  it('el total del dia suma las raciones de cada uno', () => {
    const total = kcalDelDia(
      [
        { slot: 'comida', kcal: 700, raciones: { javi: 1.25, andrea: 1 } },
        { slot: 'cena', kcal: 400, raciones: { javi: 1, andrea: 0.75 } },
      ],
      personas,
    );
    expect(total).toEqual({ javi: 1275, andrea: 1000 });
  });
});

describe('inicioSugerido', () => {
  it('hoy, mañana y el lunes que viene', () => {
    // 2026-11-29 es domingo.
    expect(inicioSugerido('2026-11-29', 'hoy')).toBe('2026-11-29');
    expect(inicioSugerido('2026-11-29', 'manana')).toBe('2026-11-30');
    expect(inicioSugerido('2026-11-29', 'lunes')).toBe('2026-11-30');
    // Un lunes, "el lunes que viene" es el siguiente, no hoy.
    expect(inicioSugerido('2026-11-30', 'lunes')).toBe('2026-12-07');
    // Un miercoles.
    expect(inicioSugerido('2026-12-02', 'lunes')).toBe('2026-12-07');
  });
});
