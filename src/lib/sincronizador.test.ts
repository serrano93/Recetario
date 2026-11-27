import { describe, expect, it } from 'vitest';
import type { AppData, Gasto } from '../types.js';
import { seedData } from './seed.js';
import { sincronizarUnaVez, type Marca, type Puerto } from './sincronizador.js';
import type { Estado } from './servidor.js';

const gasto = (id: string): Gasto => ({
  id,
  fecha: '2026-11-20',
  concepto: id,
  cantidad: 10,
  pagadoPor: 'javi',
  imputadoA: ['javi', 'andrea'],
  updatedAt: '2026-11-20T10:00:00.000Z',
});

const con = (...ids: string[]): AppData => ({ ...seedData(), gastos: ids.map(gasto) });
const ids = (d: AppData) => d.gastos!.map((g) => g.id).sort();

/** Un movil de mentira; `durante` simula que se edita mientras se habla con el servidor. */
function movil(datos: AppData, marca: Marca, respuesta: Estado, durante?: AppData) {
  const m = { datos, marca, ediciones: 0, envios: [] as { base: number | null }[] };
  const responder = async () => {
    if (durante) {
      m.datos = durante;
      m.ediciones += 1;
    }
    return respuesta;
  };
  const puerto: Puerto = {
    datos: () => m.datos,
    ediciones: () => m.ediciones,
    marca: () => m.marca,
    guardar: (d, nueva) => {
      if (d) m.datos = d;
      m.marca = nueva;
    },
    traer: responder,
    enviar: (_d, base) => {
      m.envios.push({ base });
      return responder();
    },
  };
  return { m, puerto };
}

const limpio: Marca = { version: 3, pendiente: false, reemplazar: false };
const sucio: Marca = { version: 3, pendiente: true, reemplazar: false };

describe('sincronizarUnaVez', () => {
  it('sin cambios propios adopta lo del servidor', async () => {
    const { m, puerto } = movil(con('a'), limpio, { version: 4, data: con('b') });
    expect(await sincronizarUnaVez(puerto)).toBe(false);
    expect(ids(m.datos)).toEqual(['b']);
    expect(m.marca.version).toBe(4);
  });

  it('con el servidor vacio marca lo local para enviarlo', async () => {
    const { m, puerto } = movil(con('a'), limpio, { version: 0, data: null });
    expect(await sincronizarUnaVez(puerto)).toBe(true);
    expect(m.marca.pendiente).toBe(true);
    expect(ids(m.datos)).toEqual(['a']);
  });

  it('envia lo pendiente y deja el movil limpio', async () => {
    const { m, puerto } = movil(con('a'), sucio, { version: 5, data: con('a', 'b') });
    expect(await sincronizarUnaVez(puerto)).toBe(false);
    expect(m.envios).toEqual([{ base: 3 }]);
    expect(m.marca).toEqual({ version: 5, pendiente: false, reemplazar: false });
    expect(ids(m.datos)).toEqual(['a', 'b']);
  });

  it('lo editado mientras se enviaba no se pierde y vuelve a quedar pendiente', async () => {
    const { m, puerto } = movil(con('a'), sucio, { version: 5, data: con('a', 'b') }, con('a', 'c'));
    expect(await sincronizarUnaVez(puerto)).toBe(true);
    expect(ids(m.datos)).toEqual(['a', 'b', 'c']);
    expect(m.marca).toEqual(sucio);
  });

  it('lo editado mientras llegaba la consulta no se pisa', async () => {
    const { m, puerto } = movil(con('a'), limpio, { version: 4, data: con('b') }, con('a', 'c'));
    expect(await sincronizarUnaVez(puerto)).toBe(true);
    expect(ids(m.datos)).toEqual(['a', 'c']);
  });
});
