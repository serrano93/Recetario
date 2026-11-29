import { describe, expect, it } from 'vitest';
import type { AppData, PlanEntry, Recipe } from '../types.js';
import { buildShoppingList } from './ingredients.js';

const receta: Recipe = {
  id: 'r1',
  name: 'Arroz con pollo',
  tags: [],
  servings: 2,
  ingredients: [{ name: 'pechuga de pollo', qty: 400, unit: 'g' }],
  steps: '',
  fits: [],
};

const datos = (plan: PlanEntry[], events: AppData['events'] = []): AppData =>
  ({
    version: 1,
    people: [
      { id: 'javi', name: 'Javi', color: '#000' },
      { id: 'andrea', name: 'Andrea', color: '#111' },
    ],
    recipes: [receta],
    plan,
    events,
    compra: [],
    compradosIds: [],
    despensa: [],
    updatedAt: '',
  }) as AppData;

const entrada = (extra: Partial<PlanEntry> = {}): PlanEntry => ({
  id: 'e1',
  date: '2026-12-01',
  slot: 'comida',
  people: ['javi', 'andrea'],
  recipeId: 'r1',
  ...extra,
});

const gramos = (data: AppData) => buildShoppingList(data, ['2026-12-01'])[0]?.amounts[0]?.qty;

describe('buildShoppingList: raciones por persona', () => {
  it('sin raciones cuenta una por persona, como siempre', () => {
    expect(gramos(datos([entrada()]))).toBe(400);
  });

  it('suma raciones, no personas', () => {
    // 1,25 + 1 = 2,25 raciones sobre una receta de 2.
    expect(gramos(datos([entrada({ raciones: { javi: 1.25, andrea: 1 } })]))).toBe(450);
  });

  it('una racion pequeña compra menos', () => {
    expect(gramos(datos([entrada({ raciones: { javi: 1, andrea: 0.5 } })]))).toBe(300);
  });

  it('quien come fuera no cuenta aunque tenga racion', () => {
    const viaje = { id: 'v', title: 'Andrea de viaje', people: ['andrea'], from: '2026-12-01', to: '2026-12-01', blocks: ['comida' as const] };
    expect(gramos(datos([entrada({ raciones: { javi: 1.5, andrea: 1.5 } })], [viaje]))).toBe(300);
  });

  it('cocinar la tanda entera ignora las raciones', () => {
    expect(gramos(datos([entrada({ batch: true, raciones: { javi: 2, andrea: 2 } })]))).toBe(400);
  });
});
