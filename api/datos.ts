import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Peticion } from './_lib/db.js';
import { leerEstado, sincronizar } from './_lib/db.js';
import { usuarioDe } from './_lib/sesion.js';

/**
 * La sincronización de la app.
 *
 * GET ?version=N  -> `{ sinCambios: true }` o el estado completo.
 * POST            -> guarda los cambios de un móvil y devuelve el estado.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  try {
    if (!usuarioDe(req.headers.authorization)) {
      return res.status(401).json({ error: 'Necesitas iniciar sesión.' });
    }

    if (req.method === 'GET') {
      const estado = await leerEstado();
      if (estado.data && Number(req.query.version) === estado.version) {
        return res.status(200).json({ sinCambios: true, version: estado.version });
      }
      return res.status(200).json(estado);
    }

    if (req.method === 'POST') {
      const cuerpo = (req.body ?? {}) as Partial<Peticion>;
      // Sin esto, un cuerpo vacío se saneaba a "recetario sin nada" y lo borraba todo.
      if (!Array.isArray(cuerpo.data?.recipes) || !Array.isArray(cuerpo.data?.people)) {
        return res.status(400).json({ error: 'Faltan los datos.' });
      }
      const base = typeof cuerpo.base === 'number' ? cuerpo.base : null;
      return res
        .status(200)
        .json(await sincronizar({ data: cuerpo.data, base, reemplazar: cuerpo.reemplazar === true }));
    }

    return res.status(405).json({ error: 'Usa GET o POST.' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'El servidor no ha podido sincronizar.' });
  }
}
