import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedData } from '../../src/lib/seed.js';
import { CATALOGO_BASE } from '../../src/lib/casa.js';
import { leerEstado, sincronizar, usarConsulta } from './db.js';
import { cronCasa } from './casaCron.js';

const pg = new PGlite();

beforeAll(async () => {
  await pg.exec(readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8'));
  usarConsulta(async (sql, params = []) => (await pg.query(sql, params)).rows as Record<string, unknown>[]);
});

beforeEach(async () => {
  await pg.exec('delete from documento; delete from gastos; delete from usuarios');
  await sincronizar({ base: null, data: { ...seedData(), tareasCasa: CATALOGO_BASE, updatedAt: '2026-12-01T10:00:00.000Z' } });
});

describe('cronCasa', () => {
  it('el domingo reparte la semana siguiente entre los dos, sin IA, y no repite', async () => {
    const hecho = await cronCasa('2026-12-06', undefined);
    expect(hecho[0]).toContain('2026-12-07');
    const regs = (await leerEstado()).data!.registrosCasa!;
    expect(regs.length).toBeGreaterThan(5);
    expect(regs.every((r) => r.fecha >= '2026-12-07' && r.fecha <= '2026-12-13' && r.para)).toBe(true);
    expect(new Set(regs.map((r) => r.para)).size).toBe(2);
    expect(await cronCasa('2026-12-06', undefined)).toEqual([]);
  });

  it('entre semana no hace nada', async () => {
    expect(await cronCasa('2026-12-03', undefined)).toEqual([]);
    expect((await leerEstado()).data!.registrosCasa).toEqual([]);
  });

  it('el lunes escribe la crónica de la semana pasada con la IA', async () => {
    const estado = await leerEstado();
    await sincronizar({
      base: estado.version,
      data: {
        ...estado.data!,
        registrosCasa: [{ id: 'r1', tareaId: 'tc_banos', titulo: 'Baños', zona: 'banos', fecha: '2026-12-02', minutos: 30, pereza: 2, hechoPor: 'andrea', hechoEn: '2026-12-02T18:00:00.000Z', updatedAt: '2026-12-02T18:00:00.000Z' }],
        updatedAt: '2026-12-02T18:00:00.000Z',
      },
    });
    const ia = {
      planificar: async () => ({ asignaciones: [], resumen: '' }),
      cronica: async () => ({ titulo: 'Semana de baños', texto: 'Gracias, Andrea.', destacados: { andrea: 'Los baños' } }),
    };
    expect(await cronCasa('2026-12-07', ia)).toEqual(['crónica de la semana del 2026-11-30']);
    const c = (await leerEstado()).data!.cronicasCasa!;
    expect(c).toMatchObject([{ id: 'cr_2026-11-30', semana: '2026-11-30', titulo: 'Semana de baños' }]);
  });
});
