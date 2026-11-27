import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { conLapidas, sellar } from '../../src/lib/merge.js';
import { seedData } from '../../src/lib/seed.js';
import { leerEstado, sincronizar, usarConsulta } from './db.js';
import { porChat } from './porChat.js';

const pg = new PGlite();
const ahora = new Date('2026-11-27T12:00:00.000Z');
const luego = (min: number) => new Date(ahora.getTime() + min * 60_000);

beforeAll(async () => {
  await pg.exec(readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8'));
  usarConsulta(async (sql, params = []) => (await pg.query(sql, params)).rows as Record<string, unknown>[]);
});

beforeEach(async () => {
  await pg.exec('delete from documento; delete from gastos');
  await sincronizar({ data: seedData(), base: null });
});

const apuntar = (extra: object = {}, cuando = ahora) =>
  porChat({ accion: 'apuntar', quien: 'javi', concepto: 'Cena', importe: 42, ...extra }, cuando);

const estado = async () => (await leerEstado()).data!;

describe('gastos hablando', () => {
  it('sin decir mas, paga quien escribe y es de los dos', async () => {
    const r = await apuntar();
    expect(r.mensaje).toBe('Apuntado: Cena 42,00 € · pagó Javi · a medias. Andrea debe 21,00 € a Javi.');
    expect((await estado()).gastos).toHaveLength(1);
  });

  it('sube la version para que los moviles se enteren', async () => {
    const antes = (await leerEstado()).version;
    await apuntar();
    expect((await leerEstado()).version).toBe(antes + 1);
  });

  it('el mismo mensaje dos veces no duplica; mas tarde si es otro gasto', async () => {
    await apuntar();
    expect((await apuntar({}, luego(1))).mensaje).toContain('ya estaba apuntado');
    await apuntar({}, luego(10));
    expect((await estado()).gastos).toHaveLength(2);
  });

  it('lo de una foto no cuenta hasta confirmarlo', async () => {
    const r = await apuntar({ concepto: 'Mercadona', importe: '38,20', pendiente: true });
    expect(r.mensaje).toContain('¿Lo apunto?');
    expect(r.balance).toBe('Estáis en paz.');
    expect((await estado()).gastos).toEqual([]);
    expect((await estado()).porConfirmar).toHaveLength(1);

    const c = await porChat({ accion: 'confirmar', quien: 'javi' }, luego(1));
    expect(c.balance).toBe('Andrea debe 19,10 € a Javi.');
    expect((await estado()).porConfirmar).toEqual([]);
  });

  it('confirmar desde la app tambien vale, aunque el reloj del movil vaya atrasado', async () => {
    await apuntar({ pendiente: true });
    const datos = await estado();
    const g = { ...datos.porConfirmar![0], updatedAt: '2026-11-27T11:00:00.000Z' };
    await sincronizar({ data: { ...datos, gastos: [g], porConfirmar: [] }, base: null });
    expect((await estado()).gastos).toHaveLength(1);
    expect((await estado()).porConfirmar).toEqual([]);
  });

  it('descartar desde la app quita el pendiente', async () => {
    await apuntar({ pendiente: true });
    const datos = await estado();
    const id = datos.porConfirmar![0].id;
    await sincronizar({ data: { ...datos, porConfirmar: [], deleted: conLapidas(datos, [id]) }, base: null });
    expect((await estado()).porConfirmar).toEqual([]);
    expect((await estado()).gastos).toEqual([]);
  });

  it('corrige y borra el ultimo, y un movil atrasado no lo deshace', async () => {
    await apuntar();
    const movil = await estado();
    const c = await porChat({ accion: 'corregir', quien: 'javi', pagado_por: 'conjunta' }, luego(1));
    expect(c.mensaje).toContain('de la conjunta');
    await sincronizar({ data: movil, base: null });
    expect((await estado()).gastos![0].pagadoPor).toBe('conjunta');

    await porChat({ accion: 'borrar', quien: 'javi' }, luego(2));
    await sincronizar({ data: { ...movil, gastos: movil.gastos!.map(sellar).map((g) => ({ ...g, updatedAt: movil.gastos![0].updatedAt })) }, base: null });
    expect((await estado()).gastos).toEqual([]);
  });

  it('cada uno deshace lo suyo', async () => {
    await apuntar();
    await apuntar({ quien: 'andrea', concepto: 'Pan', importe: 2 }, luego(1));
    await porChat({ accion: 'borrar', quien: 'javi' }, luego(2));
    expect((await estado()).gastos!.map((g) => g.concepto)).toEqual(['Pan']);
  });

  it('rechaza lo que no se entiende', async () => {
    await expect(apuntar({ importe: 0 })).rejects.toThrow('importe');
    await expect(apuntar({ pagado_por: 'Marta' })).rejects.toThrow('Marta');
    await expect(porChat({ accion: 'confirmar', quien: 'javi' }, ahora)).rejects.toThrow('por confirmar');
  });
});
