import type { VercelRequest, VercelResponse } from '@vercel/node';
import { descargarHtml, ErrorEnlace, leerVistaPrevia } from './_lib/enlace.js';
import { usuarioDe } from './_lib/sesion.js';

/**
 * POST { url } -> { titulo?, imagen?, sitio?, precio?, url }
 * La vista previa de un enlace pegado en un plan (tienda, restaurante, hotel).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!usuarioDe(req.headers.authorization)) {
    return res.status(401).json({ error: 'Necesitas iniciar sesión.' });
  }

  const url = (req.body as { url?: unknown } | undefined)?.url;
  if (typeof url !== 'string' || url.length > 2000) return res.status(400).json({ error: 'Falta el enlace.' });

  try {
    const { html, url: final } = await descargarHtml(url);
    return res.status(200).json({ ...leerVistaPrevia(html, final), url: final.toString() });
  } catch (e) {
    if (e instanceof ErrorEnlace) return res.status(422).json({ error: e.message });
    console.error(e);
    return res.status(502).json({ error: 'No he podido leer esa página.' });
  }
}
