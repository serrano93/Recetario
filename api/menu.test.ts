import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from './menu.js';
import { crearSesion } from './_lib/sesion.js';

process.env.SESSION_SECRET = 'secreto-solo-para-las-pruebas-del-menu';

function respuesta() {
  const res = { codigo: 0, cuerpo: undefined as unknown, cabeceras: {} as Record<string, string> };
  const api = {
    setHeader: (k: string, v: string) => {
      res.cabeceras[k] = v;
      return api;
    },
    status: (c: number) => {
      res.codigo = c;
      return api;
    },
    json: (b: unknown) => {
      res.cuerpo = b;
      return api;
    },
  };
  return { res, api: api as unknown as VercelResponse };
}

const llamar = async (cuerpo: unknown, opciones: { token?: string | null; metodo?: string } = {}) => {
  const { res, api } = respuesta();
  const token = opciones.token === undefined ? crearSesion('javier') : opciones.token;
  await handler(
    {
      method: opciones.metodo ?? 'POST',
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: cuerpo,
    } as unknown as VercelRequest,
    api,
  );
  return res;
};

const deepseek = (contenido: unknown, estado = 200, extra: object = {}) =>
  vi.fn(async () =>
    new Response(JSON.stringify({ choices: [{ message: { content: contenido }, finish_reason: 'stop', ...extra }] }), {
      status: estado,
      headers: { 'content-type': 'application/json' },
    }),
  );

const peticionEsbozo = {
  huecos: [
    { fecha: '2026-12-01', slot: 'comida' },
    { fecha: '2026-12-01', slot: 'cena' },
  ],
  personas: [
    { id: 'javi', name: 'Javi', objetivos: { kcal: 2400 } },
    { id: 'andrea', name: 'Andrea' },
  ],
  gastar: ['espinacas'],
};

beforeEach(() => {
  process.env.DEEPSEEK_API_KEY = 'clave-de-prueba';
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.DEEPSEEK_API_KEY;
});

describe('api/menu', () => {
  it('exige sesion y POST', async () => {
    expect((await llamar({}, { token: null })).codigo).toBe(401);
    expect((await llamar({}, { metodo: 'GET' })).codigo).toBe(405);
  });

  it('esbozo: manda la peticion a DeepSeek y devuelve los platos', async () => {
    const fetcher = deepseek(
      JSON.stringify({
        platos: [
          { fecha: '2026-12-01', slot: 'comida', nombre: 'Lentejas con espinacas', kcalAprox: 650 },
          { fecha: '2026-12-01', slot: 'cena', nombre: 'Tortilla', kcalAprox: 420 },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetcher);

    const r = await llamar({ modo: 'esbozo', peticion: peticionEsbozo });
    expect(r.codigo).toBe(200);
    expect((r.cuerpo as { platos: unknown[] }).platos).toHaveLength(2);

    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer clave-de-prueba');
    const enviado = JSON.parse(init.body as string);
    expect(enviado.response_format).toEqual({ type: 'json_object' });
    expect(enviado.messages[1].content).toContain('espinacas');
  });

  it('detalle: devuelve la receta ya validada', async () => {
    vi.stubGlobal(
      'fetch',
      deepseek(
        JSON.stringify({
          name: 'Tortilla',
          servings: 2,
          ingredients: [{ name: 'huevo', qty: 4, unit: 'ud' }],
          steps: 'Batir\nCuajar',
          nutricion: { kcal: 400, prot: 25, hc: 10, grasa: 28 },
        }),
      ),
    );
    const r = await llamar({ modo: 'detalle', peticion: { plato: { nombre: 'Tortilla' }, slot: 'cena', comensales: 2 } });
    expect(r.codigo).toBe(200);
    expect((r.cuerpo as { receta: { name: string } }).receta.name).toBe('Tortilla');
  });

  it('rechaza peticiones mal formadas sin llamar a la IA', async () => {
    const fetcher = deepseek('{}');
    vi.stubGlobal('fetch', fetcher);
    expect((await llamar({ modo: 'esbozo', peticion: { huecos: [], personas: [] } })).codigo).toBe(400);
    expect((await llamar({ modo: 'detalle', peticion: {} })).codigo).toBe(400);
    expect((await llamar({ modo: 'otro' })).codigo).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('no se fia de lo que llega: recorta y descarta', async () => {
    const fetcher = deepseek(JSON.stringify({ platos: [{ fecha: '2026-12-01', slot: 'comida', nombre: 'Algo' }] }));
    vi.stubGlobal('fetch', fetcher);
    await llamar({
      modo: 'esbozo',
      peticion: { ...peticionEsbozo, gastar: ['x'.repeat(500)], notas: 'n'.repeat(5000), huecos: [{ fecha: 'mañana', slot: 'comida' }, ...peticionEsbozo.huecos] },
    });
    const enviado = JSON.parse((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(enviado.messages[1].content).not.toContain('mañana comida');
    expect(enviado.messages[1].content).not.toContain('x'.repeat(61));
    expect(enviado.messages[1].content).not.toContain('n'.repeat(301));
  });

  it('sin clave configurada avisa de que falta', async () => {
    delete process.env.DEEPSEEK_API_KEY;
    const r = await llamar({ modo: 'esbozo', peticion: peticionEsbozo });
    expect(r.codigo).toBe(503);
    expect((r.cuerpo as { error: string }).error).toContain('DEEPSEEK_API_KEY');
  });

  it('traduce los fallos de DeepSeek a mensajes entendibles', async () => {
    vi.stubGlobal('fetch', deepseek('', 402));
    const sinSaldo = await llamar({ modo: 'esbozo', peticion: peticionEsbozo });
    expect(sinSaldo.codigo).toBe(502);
    expect((sinSaldo.cuerpo as { error: string }).error).toContain('saldo');

    vi.stubGlobal('fetch', deepseek('', 429));
    expect((await llamar({ modo: 'esbozo', peticion: peticionEsbozo })).codigo).toBe(503);
  });

  it('una respuesta cortada o basura no revienta', async () => {
    vi.stubGlobal('fetch', deepseek('{"platos":[', 200, { finish_reason: 'length' }));
    const cortada = await llamar({ modo: 'esbozo', peticion: peticionEsbozo });
    expect(cortada.codigo).toBe(502);
    expect((cortada.cuerpo as { error: string }).error).toContain('cortada');

    vi.stubGlobal('fetch', deepseek('esto no es json'));
    expect((await llamar({ modo: 'esbozo', peticion: peticionEsbozo })).codigo).toBe(502);
  });

  it('si la red falla, no se cuela el error interno', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNRESET 10.0.0.1')));
    const r = await llamar({ modo: 'esbozo', peticion: peticionEsbozo });
    expect(r.codigo).toBe(502);
    expect(JSON.stringify(r.cuerpo)).not.toContain('10.0.0.1');
  });
});
