import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ErrorIA, llamarDeepSeek } from './_lib/deepseek.js';
import { usuarioDe } from './_lib/sesion.js';
import {
  leerEsbozo,
  leerReceta,
  mensajesDetalle,
  mensajesEsbozo,
  validarDetalle,
  validarEsbozo,
} from '../src/lib/menuIA.js';

/**
 * Asistente de menus.
 *
 * POST { modo: 'esbozo', peticion }  -> { platos, avisos }
 * POST { modo: 'detalle', peticion } -> { receta }
 *
 * Va en dos tiempos a proposito: el esbozo es una respuesta corta (un plato
 * por hueco) y se ve enseguida; la receta completa de cada plato se pide
 * despues, en paralelo y solo de lo que se quede. Una sola llamada gigante
 * para la semana entera se pasaba del tiempo de la funcion.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') return res.status(405).json({ error: 'Usa POST.' });
  if (!usuarioDe(req.headers.authorization)) {
    return res.status(401).json({ error: 'Necesitas iniciar sesión.' });
  }

  try {
    const cuerpo = (req.body ?? {}) as { modo?: unknown; peticion?: unknown };

    if (cuerpo.modo === 'esbozo') {
      const peticion = validarEsbozo(cuerpo.peticion);
      if (!peticion) return res.status(400).json({ error: 'Faltan los días o las personas.' });
      const texto = await llamarDeepSeek(mensajesEsbozo(peticion), { maxTokens: 3000, temperatura: 0.8 });
      const { platos, avisos } = leerEsbozo(texto, peticion.huecos, peticion.conocidas);
      if (platos.length === 0) {
        return res.status(502).json({ error: 'La IA no ha propuesto nada aprovechable. Inténtalo otra vez.' });
      }
      return res.status(200).json({ platos, avisos });
    }

    if (cuerpo.modo === 'detalle') {
      const peticion = validarDetalle(cuerpo.peticion);
      if (!peticion) return res.status(400).json({ error: 'Falta el plato.' });
      const texto = await llamarDeepSeek(mensajesDetalle(peticion), { maxTokens: 1500, temperatura: 0.6 });
      const receta = leerReceta(texto, new Set());
      if (!receta) return res.status(502).json({ error: `No he podido leer la receta de «${peticion.plato.nombre}».` });
      return res.status(200).json({ receta });
    }

    return res.status(400).json({ error: 'Modo desconocido.' });
  } catch (e) {
    if (e instanceof ErrorIA) return res.status(e.estado).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: 'El asistente ha fallado.' });
  }
}
