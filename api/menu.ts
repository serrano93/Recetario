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
import {
  leerCronica,
  leerEntrada,
  leerEstimacion,
  leerPlan,
  mensajesCronista,
  mensajesEntrada,
  mensajesEstimador,
  mensajesPlanificador,
  validarPeticionCronica,
  validarPeticionEntrada,
  validarPeticionPlan,
} from '../src/lib/casaIA.js';

/**
 * Asistente de menus.
 *
 * POST { modo: 'esbozo', peticion }  -> { platos, avisos }
 * POST { modo: 'detalle', peticion } -> { receta }
 *
 * Y la IA de la pestaña Casa (va aqui porque el plan Hobby de Vercel no admite
 * mas de 12 funciones y ya estan todas):
 * POST { modo: 'casa-estimar', texto }       -> { estimacion }
 * POST { modo: 'casa-planificar', peticion } -> { asignaciones, resumen, avisos }
 * POST { modo: 'casa-entrada', peticion }    -> { completadas, extras }
 * POST { modo: 'casa-cronica', peticion }    -> { cronica }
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

    if (cuerpo.modo === 'casa-estimar') {
      const texto = (cuerpo as { texto?: unknown }).texto;
      if (typeof texto !== 'string' || !texto.trim() || texto.length > 300) {
        return res.status(400).json({ error: 'Describe la tarea en una frase.' });
      }
      const estimacion = leerEstimacion(await llamarDeepSeek(mensajesEstimador(texto), { maxTokens: 300, temperatura: 0.2 }), texto);
      if (!estimacion) return res.status(502).json({ error: 'No he podido estimar la tarea. Prueba a describirla de otra forma.' });
      return res.status(200).json({ estimacion });
    }

    if (cuerpo.modo === 'casa-planificar') {
      const peticion = validarPeticionPlan(cuerpo.peticion);
      if (!peticion) return res.status(400).json({ error: 'No hay tareas que repartir.' });
      const texto = await llamarDeepSeek(mensajesPlanificador(peticion), { maxTokens: 2500, temperatura: 0.3 });
      return res.status(200).json(leerPlan(texto, peticion));
    }

    if (cuerpo.modo === 'casa-entrada') {
      const peticion = validarPeticionEntrada(cuerpo.peticion);
      if (!peticion) return res.status(400).json({ error: 'Cuéntame qué has hecho.' });
      const texto = await llamarDeepSeek(mensajesEntrada(peticion), { maxTokens: 800, temperatura: 0.1 });
      return res.status(200).json(leerEntrada(texto, peticion));
    }

    if (cuerpo.modo === 'casa-cronica') {
      const peticion = validarPeticionCronica(cuerpo.peticion);
      if (!peticion) return res.status(400).json({ error: 'Faltan los datos de la semana.' });
      const cronica = leerCronica(await llamarDeepSeek(mensajesCronista(peticion), { maxTokens: 900, temperatura: 0.8 }), peticion);
      if (!cronica) return res.status(502).json({ error: 'La crónica no ha salido. Inténtalo otra vez.' });
      return res.status(200).json({ cronica });
    }

    return res.status(400).json({ error: 'Modo desconocido.' });
  } catch (e) {
    if (e instanceof ErrorIA) return res.status(e.estado).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: 'El asistente ha fallado.' });
  }
}
