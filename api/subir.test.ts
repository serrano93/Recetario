import { Readable } from 'node:stream';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@vercel/blob', () => ({
  put: vi.fn(async (nombre: string) => ({ url: `https://abc.public.blob.vercel-storage.com/${nombre}` })),
  del: vi.fn(async () => undefined),
}));

import { del, put } from '@vercel/blob';
import handler from './subir.js';
import { crearSesion } from './_lib/sesion.js';
import { tipoDeImagen } from './_lib/imagen.js';

process.env.SESSION_SECRET = 'secreto-solo-para-las-pruebas-de-fotos';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(40)]);

function llamar(opciones: { metodo?: string; cuerpo?: Buffer; json?: unknown; token?: string | null }) {
  const res = { codigo: 0, cuerpo: undefined as unknown };
  const api = {
    setHeader: () => api,
    status: (c: number) => ((res.codigo = c), api),
    json: (b: unknown) => ((res.cuerpo = b), api),
  };
  const token = opciones.token === undefined ? crearSesion('javier') : opciones.token;
  const req = Object.assign(Readable.from(opciones.cuerpo ? [opciones.cuerpo] : []), {
    method: opciones.metodo ?? 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: opciones.json,
  });
  return handler(req as unknown as VercelRequest, api as unknown as VercelResponse).then(() => res);
}

beforeEach(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'token-de-prueba';
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('tipoDeImagen', () => {
  it('reconoce por los bytes, no por lo que diga quien sube', () => {
    expect(tipoDeImagen(JPG)).toBe('image/jpeg');
    expect(tipoDeImagen(PNG)).toBe('image/png');
    expect(tipoDeImagen(WEBP)).toBe('image/webp');
    expect(tipoDeImagen(Buffer.from('<svg onload=alert(1)></svg>'.padEnd(40)))).toBeNull();
    expect(tipoDeImagen(Buffer.from('<?php echo 1; ?>'.padEnd(40)))).toBeNull();
    expect(tipoDeImagen(Buffer.alloc(3))).toBeNull();
  });
});

describe('api/subir', () => {
  it('exige sesion', async () => {
    expect((await llamar({ cuerpo: JPG, token: null })).codigo).toBe(401);
    expect(put).not.toHaveBeenCalled();
  });

  it('sube una foto y devuelve su direccion', async () => {
    const r = await llamar({ cuerpo: WEBP });
    expect(r.codigo).toBe(200);
    expect((r.cuerpo as { url: string }).url).toMatch(/^https:\/\/abc\.public\.blob\.vercel-storage\.com\/laif\/\d+\.webp$/);
    expect(vi.mocked(put).mock.calls[0][2]).toMatchObject({ access: 'public', contentType: 'image/webp', addRandomSuffix: true });
  });

  it('rechaza lo que no es una imagen y lo demasiado grande, sin subir nada', async () => {
    expect((await llamar({ cuerpo: Buffer.from('<html>'.padEnd(50)) })).codigo).toBe(415);
    expect((await llamar({ cuerpo: Buffer.concat([JPG, Buffer.alloc(5 * 1024 * 1024)]) })).codigo).toBe(413);
    expect(put).not.toHaveBeenCalled();
  });

  it('sin Blob configurado dice que falta', async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const r = await llamar({ cuerpo: JPG });
    expect(r.codigo).toBe(503);
    expect((r.cuerpo as { error: string }).error).toContain('Blob');
  });

  it('solo borra fotos propias', async () => {
    expect((await llamar({ metodo: 'DELETE', json: { url: 'https://evil.com/x.jpg' } })).codigo).toBe(400);
    expect((await llamar({ metodo: 'DELETE', json: { url: 'http://abc.public.blob.vercel-storage.com/x.jpg' } })).codigo).toBe(400);
    expect((await llamar({ metodo: 'DELETE', json: {} })).codigo).toBe(400);
    expect(del).not.toHaveBeenCalled();
    const ok = await llamar({ metodo: 'DELETE', json: { url: 'https://abc.public.blob.vercel-storage.com/laif/1.jpg' } });
    expect(ok.codigo).toBe(200);
    expect(del).toHaveBeenCalledOnce();
  });

  it('otros metodos, no', async () => {
    expect((await llamar({ metodo: 'GET' })).codigo).toBe(405);
  });

  it('si el Blob falla no se cuela el error interno', async () => {
    vi.mocked(put).mockRejectedValueOnce(new Error('token abc123 invalido'));
    const r = await llamar({ cuerpo: PNG });
    expect(r.codigo).toBe(502);
    expect(JSON.stringify(r.cuerpo)).not.toContain('abc123');
  });
});
