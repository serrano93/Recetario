import { describe, expect, it } from 'vitest';
import { enParalelo } from './menuCliente.js';

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('enParalelo', () => {
  it('devuelve los resultados en el orden de entrada', async () => {
    const r = await enParalelo([30, 5, 15], 3, async (ms, i) => {
      await espera(ms);
      return i;
    });
    expect(r.map((x) => (x.status === 'fulfilled' ? x.value : null))).toEqual([0, 1, 2]);
  });

  it('nunca hay mas de `limite` a la vez', async () => {
    let activos = 0;
    let maximo = 0;
    await enParalelo(Array.from({ length: 10 }, (_, i) => i), 4, async () => {
      maximo = Math.max(maximo, ++activos);
      await espera(5);
      activos--;
    });
    expect(maximo).toBe(4);
  });

  it('un fallo no para a los demas', async () => {
    const r = await enParalelo([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error('mal');
      return n;
    });
    expect(r.map((x) => x.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
  });

  it('avisa del progreso y soporta lista vacia', async () => {
    const hechos: number[] = [];
    await enParalelo([1, 2, 3], 1, async (n) => n, (h) => hechos.push(h));
    expect(hechos).toEqual([1, 2, 3]);
    expect(await enParalelo([], 4, async () => 1)).toEqual([]);
  });
});
