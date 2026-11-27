import { createHash, timingSafeEqual } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ErrorDeUso, porChat, type Peticion } from './_lib/porChat.js';

/**
 * Gastos desde fuera de la app (Lumen y n8n). No usa la sesión de nadie: pide
 * su propio token, GASTOS_TOKEN, y sin él está cerrado.
 */

const resumen = (t: string) => createHash('sha256').update(t).digest();

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const token = process.env.GASTOS_TOKEN;
  if (!token || token.length < 24) return res.status(503).json({ error: 'Falta GASTOS_TOKEN en el servidor.' });

  const dado = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!timingSafeEqual(resumen(dado), resumen(token))) return res.status(401).json({ error: 'No autorizado.' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });

  try {
    return res.status(200).json(await porChat((req.body ?? {}) as Peticion));
  } catch (e) {
    if (e instanceof ErrorDeUso) return res.status(400).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: 'No se ha podido guardar el gasto.' });
  }
}
