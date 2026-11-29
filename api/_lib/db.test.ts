import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppData, Gasto } from '../../src/types.js';
import { seedData } from '../../src/lib/seed.js';
import { resumenGastos } from '../../src/lib/gastos.js';
import { comprobarAcceso, guardarRecetario, leerEstado, sincronizar, usarConsulta } from './db.js';
import { cifrarClave, crearSesion, usuarioDe } from './sesion.js';

const pg = new PGlite();

beforeAll(async () => {
  await pg.exec(readFileSync(new URL('../../db/schema.sql', import.meta.url), 'utf8'));
  usarConsulta(async (sql, params = []) => (await pg.query(sql, params)).rows as Record<string, unknown>[]);
});

beforeEach(async () => {
  await pg.exec('delete from documento; delete from gastos; delete from usuarios');
});

const gasto = (id: string, extra: Partial<Gasto> = {}): Gasto => ({
  id,
  fecha: '2026-11-20',
  concepto: id,
  cantidad: 10,
  pagadoPor: 'javi',
  imputadoA: ['javi', 'andrea'],
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...extra,
});

const movil = (extra: Partial<AppData> = {}): AppData => ({
  ...seedData(),
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...extra,
});

const ids = async () => (await leerEstado()).data!.gastos!.map((g) => g.id).sort();

describe('sincronizar', () => {
  it('sin nada guardado devuelve version 0', async () => {
    expect(await leerEstado()).toEqual({ version: 0, data: null });
  });

  it('junta los gastos de dos moviles que no se habian sincronizado nunca', async () => {
    await sincronizar({ data: movil({ gastos: [gasto('a', { cantidad: 12.34 })] }), base: null });
    const estado = await sincronizar({ data: movil({ gastos: [gasto('b')] }), base: null });
    expect(await ids()).toEqual(['a', 'b']);
    expect(estado.data!.gastos!.find((g) => g.id === 'a')!.cantidad).toBe(12.34);
  });

  it('un movil con datos viejos no se lleva por delante un gasto que no conoce', async () => {
    const primero = await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: null });
    await sincronizar({ data: movil({ gastos: [gasto('a'), gasto('b')] }), base: primero.version });
    await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: primero.version });
    expect(await ids()).toEqual(['a', 'b']);
  });

  it('un gasto borrado no resucita aunque el otro movil lo siga teniendo', async () => {
    await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: null });
    await sincronizar({
      data: movil({ gastos: [], deleted: [{ id: 'a', at: '2026-11-21T00:00:00.000Z' }] }),
      base: null,
    });
    await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: null });
    expect(await ids()).toEqual([]);
  });

  it('el borrado gana tambien si llega antes que el propio gasto', async () => {
    await sincronizar({
      data: movil({ deleted: [{ id: 'a', at: '2026-11-21T00:00:00.000Z' }] }),
      base: null,
    });
    await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: null });
    expect(await ids()).toEqual([]);
  });

  it('una edicion posterior gana y una anterior no', async () => {
    await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: null });
    await sincronizar({
      data: movil({ gastos: [gasto('a', { cantidad: 20, updatedAt: '2026-11-22T00:00:00.000Z' })] }),
      base: null,
    });
    await sincronizar({ data: movil({ gastos: [gasto('a', { cantidad: 5 })] }), base: null });
    expect((await leerEstado()).data!.gastos![0].cantidad).toBe(20);
  });

  it('si el movil esta al dia, un borrado sin lapida se respeta', async () => {
    const datos = movil({ events: [{ id: 'ev', title: 'Fuera', people: [], from: '2026-11-20', to: '2026-11-20', blocks: ['cena'] }] });
    const v1 = await sincronizar({ data: datos, base: null });
    const v2 = await sincronizar({ data: { ...datos, events: [] }, base: v1.version });
    expect(v2.data!.events).toEqual([]);
    expect(v2.version).toBe(v1.version + 1);
  });

  it('el balance es el mismo antes y despues de pasar por la base de datos', async () => {
    const gastos = [
      gasto('a', { cantidad: 33.33 }),
      gasto('b', { cantidad: 7.01, pagadoPor: 'andrea' }),
      gasto('c', { cantidad: 50, pagadoPor: 'conjunta', imputadoA: ['andrea'] }),
    ];
    const estado = await sincronizar({ data: movil({ gastos }), base: null });
    expect(resumenGastos(estado.data!.gastos!, ['javi', 'andrea'])).toEqual(resumenGastos(gastos, ['javi', 'andrea']));
  });

  it('un gasto recuerda a que plan pertenece, y los planes viajan en el documento', async () => {
    await sincronizar({
      data: movil({
        gastos: [gasto('hotel', { proyecto: 'viaje-lisboa' }), gasto('super')],
        proyectos: [{ id: 'viaje-lisboa', tipo: 'viaje', titulo: 'Lisboa', estado: 'en-marcha', color: 'terracota' }],
        piezas: [{ id: 'z1', proyectoId: 'viaje-lisboa', tipo: 'parada', titulo: 'Alfama' }],
      }),
      base: null,
    });
    const { data } = await leerEstado();
    expect(data!.gastos!.find((g) => g.id === 'hotel')?.proyecto).toBe('viaje-lisboa');
    expect(data!.gastos!.find((g) => g.id === 'super')?.proyecto).toBeUndefined();
    expect(data!.proyectos).toHaveLength(1);
    expect(data!.piezas?.[0].titulo).toBe('Alfama');
  });

  it('guardar desde Alexa o Google no toca los gastos', async () => {
    const v1 = await sincronizar({ data: movil({ gastos: [gasto('a')] }), base: null });
    await guardarRecetario({ ...v1.data!, gastos: [] });
    expect(await ids()).toEqual(['a']);
    expect((await leerEstado()).version).toBe(v1.version + 1);
  });
});

describe('acceso', () => {
  it('entra con la contraseña buena y se bloquea tras 5 fallos', async () => {
    await pg.query('insert into usuarios (nombre, clave) values ($1, $2)', ['javier', cifrarClave('de-prueba')]);
    expect(await comprobarAcceso('javier', 'de-prueba')).toBe('ok');
    for (let i = 0; i < 4; i++) expect(await comprobarAcceso('javier', 'x')).toBe('mal');
    expect(await comprobarAcceso('javier', 'x')).toBe('bloqueado');
    expect(await comprobarAcceso('javier', 'de-prueba')).toBe('bloqueado');
    expect(await comprobarAcceso('nadie', 'x')).toBe('mal');
  });

  it('la sesion solo vale firmada y sin caducar', () => {
    process.env.SESSION_SECRET = 'secreto-de-pruebas-bien-largo-123';
    const token = crearSesion('javier', 1000);
    expect(usuarioDe(`Bearer ${token}`, 2000)).toBe('javier');
    expect(usuarioDe(`Bearer ${token}x`, 2000)).toBeNull();
    expect(usuarioDe(`Bearer ${token}`, 1000 + 200 * 86_400_000)).toBeNull();
    expect(usuarioDe(undefined)).toBeNull();
  });
});
