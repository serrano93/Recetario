import type { VercelRequest, VercelResponse } from '@vercel/node';
import { comprobarAcceso } from './_lib/db.js';
import { crearSesion, normalizarNombre } from './_lib/sesion.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });

  const cuerpo = (req.body ?? {}) as { nombre?: unknown; password?: unknown };
  const nombre = normalizarNombre(String(cuerpo.nombre ?? ''));
  const password = String(cuerpo.password ?? '');
  if (!nombre || !password || password.length > 200) {
    return res.status(400).json({ error: 'Falta el nombre o la contraseña.' });
  }

  try {
    const acceso = await comprobarAcceso(nombre, password);
    if (acceso === 'bloqueado') {
      return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
    }
    if (acceso === 'mal') return res.status(401).json({ error: 'Nombre o contraseña incorrectos.' });
    return res.status(200).json({ nombre, token: crearSesion(nombre) });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'El servidor no ha podido comprobar el acceso.' });
  }
}
