import { describe, expect, it } from 'vitest';
import type { AppData, PlanEntry } from '../types.js';
import { diasHasta, etiquetaComida, proximasComidas } from './inicio.js';

const entrada = (id: string, date: string, slot: 'comida' | 'cena', extra: Partial<PlanEntry> = {}): PlanEntry => ({
  id,
  date,
  slot,
  people: ['javi', 'andrea'],
  text: id,
  ...extra,
});

const datos = (plan: PlanEntry[]) => ({ plan, events: [] }) as unknown as AppData;

describe('proximasComidas', () => {
  const plan = [
    entrada('ayer', '2026-11-28', 'cena'),
    entrada('hoy-comida', '2026-11-29', 'comida'),
    entrada('hoy-cena', '2026-11-29', 'cena'),
    entrada('manana', '2026-11-30', 'comida'),
    entrada('hecha', '2026-11-29', 'cena', { done: true }),
  ];

  it('descarta lo pasado y lo hecho, y ordena por dia y momento', () => {
    const ids = proximasComidas(datos(plan), '2026-11-29', 10).map((e) => e.id);
    expect(ids).toEqual(['hoy-comida', 'hoy-cena', 'manana']);
  });

  it('por la tarde la comida de hoy ya no cuenta', () => {
    const ids = proximasComidas(datos(plan), '2026-11-29', 17).map((e) => e.id);
    expect(ids).toEqual(['hoy-cena', 'manana']);
  });
});

describe('etiquetaComida', () => {
  const dia = () => 'lunes 5';
  it('habla de hoy, esta noche y mañana', () => {
    expect(etiquetaComida(entrada('a', '2026-11-29', 'cena'), '2026-11-29', dia)).toBe('Cena de esta noche');
    expect(etiquetaComida(entrada('a', '2026-11-29', 'comida'), '2026-11-29', dia)).toBe('Comida de hoy');
    expect(etiquetaComida(entrada('a', '2026-11-30', 'comida'), '2026-11-29', dia)).toBe('Comida de mañana');
    expect(etiquetaComida(entrada('a', '2026-12-05', 'cena'), '2026-11-29', dia)).toBe('Cena del lunes 5');
  });
});

describe('diasHasta', () => {
  it('cuenta dias', () => {
    expect(diasHasta('2026-12-05', '2026-11-29')).toBe(6);
    expect(diasHasta('2026-11-29', '2026-11-29')).toBe(0);
    expect(diasHasta('2026-11-27', '2026-11-29')).toBe(-2);
  });
});
