import { describe, expect, it } from 'vitest';
import type { Gasto } from '../types.js';
import { fechaCorta, historial, personaDe } from './historial.js';
import { defaultPeople } from './validate.js';

const g = (id: string, fecha: string, ajuste?: boolean): Gasto => ({
  id,
  fecha,
  concepto: id,
  cantidad: 1,
  pagadoPor: 'javi',
  imputadoA: ['javi', 'andrea'],
  ajuste,
});

const ids = (l: Gasto[]) => l.map((x) => x.id);

describe('historial', () => {
  it('separa lo posterior a las ultimas cuentas y agrupa el resto por mes', () => {
    const h = historial(
      [g('viejo', '2025-12-30'), g('nuevo', '2026-11-26'), g('cuentas', '2026-10-23', true), g('oct', '2026-10-02')],
      '2026-11-27',
    );
    expect(ids(h.desdeCuentas!)).toEqual(['nuevo']);
    expect(h.meses.map((m) => [m.titulo, ids(m.gastos)])).toEqual([
      ['Octubre', ['cuentas', 'oct']],
      ['Diciembre 2025', ['viejo']],
    ]);
  });

  it('un gasto con fecha anterior apuntado despues de las cuentas cuenta como nuevo', () => {
    const cuentas = { ...g('cuentas', '2026-11-27', true), updatedAt: '2026-11-27T10:00:00.000Z' };
    const ticket = { ...g('ayer', '2026-11-26'), updatedAt: '2026-11-27T11:00:00.000Z' };
    const antes = { ...g('antes', '2026-11-27'), updatedAt: '2026-11-27T09:00:00.000Z' };
    const h = historial([cuentas, ticket, antes], '2026-11-27');
    expect(ids(h.desdeCuentas!)).toEqual(['ayer']);
    expect(ids(h.meses[0].gastos)).toEqual(['cuentas', 'antes']);
  });

  it('sin cuentas hechas todo va por meses', () => {
    const h = historial([g('a', '2026-11-01')], '2026-11-27');
    expect(h.desdeCuentas).toBeNull();
    expect(h.meses).toHaveLength(1);
  });

  it('recien hechas las cuentas no queda nada pendiente', () => {
    expect(historial([g('c', '2026-11-27', true)], '2026-11-27').desdeCuentas).toEqual([]);
  });
});

describe('fechaCorta', () => {
  it('abrevia segun lo cerca que este', () => {
    expect(fechaCorta('2026-11-27', '2026-11-27')).toBe('Hoy');
    expect(fechaCorta('2026-11-26', '2026-11-27')).toBe('Ayer');
    expect(fechaCorta('2026-11-02', '2026-11-27')).toBe('2 nov');
    expect(fechaCorta('2025-08-02', '2026-11-27')).toBe('2 ago 2025');
  });
});

describe('personaDe', () => {
  it('reconoce la cuenta aunque no se llame igual que la persona', () => {
    expect(personaDe('javier', defaultPeople())).toBe('javi');
    expect(personaDe('andrea', defaultPeople())).toBe('andrea');
    expect(personaDe('otra', defaultPeople())).toBeNull();
    expect(personaDe(null, defaultPeople())).toBeNull();
  });
});
