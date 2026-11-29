import type { VercelRequest, VercelResponse } from '@vercel/node';
import {
  blobConfigurado,
  borrarImagen,
  esUrlDeBlob,
  guardarImagen,
  MAX_FOTO_BYTES,
  tipoDeImagen,
} from './_lib/imagen.js';
import { usuarioDe } from './_lib/sesion.js';

/**
 * Fotos de los planes.
 *
 * POST  (cuerpo = bytes de la imagen) -> { url }
 * DELETE { url }                      -> { ok: true }
 *
 * La imagen pasa por la funcion en vez de subirse directa al Blob: asi la
 * sesion se comprueba igual que en el resto y no hace falta un segundo sistema
 * de permisos. Con fotos comprimidas en el movil cabe de sobra en una peticion.
 */
async function leerCuerpo(req: VercelRequest, max: number): Promise<Buffer | null> {
  const trozos: Buffer[] = [];
  let total = 0;
  for await (const t of req as AsyncIterable<Buffer>) {
    total += t.length;
    if (total > max) return null;
    trozos.push(t);
  }
  return Buffer.concat(trozos);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (!usuarioDe(req.headers.authorization)) {
    return res.status(401).json({ error: 'Necesitas iniciar sesión.' });
  }
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Usa POST o DELETE.' });
  }
  if (!blobConfigurado()) {
    return res.status(503).json({ error: 'Las fotos necesitan Vercel Blob: conéctalo al proyecto (Storage → Blob).' });
  }

  try {
    if (req.method === 'DELETE') {
      const url = (req.body as { url?: unknown } | undefined)?.url;
      if (typeof url !== 'string' || !esUrlDeBlob(url)) return res.status(400).json({ error: 'Esa foto no es nuestra.' });
      await borrarImagen(url);
      return res.status(200).json({ ok: true });
    }

    const cuerpo = await leerCuerpo(req, MAX_FOTO_BYTES);
    if (!cuerpo) return res.status(413).json({ error: 'La foto es demasiado grande.' });
    const tipo = tipoDeImagen(cuerpo);
    if (!tipo) return res.status(415).json({ error: 'Solo se admiten fotos JPG, PNG o WebP.' });
    return res.status(200).json({ url: await guardarImagen(cuerpo, tipo) });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ error: 'No se ha podido guardar la foto.' });
  }
}
