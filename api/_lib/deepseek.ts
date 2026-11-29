import type { Mensaje } from '../../src/lib/menuIA.js';

/**
 * Cliente minimo de DeepSeek. Su API es compatible con la de OpenAI, asi que
 * basta un fetch: nada de SDK. La clave solo existe en el servidor.
 */

const URL_POR_DEFECTO = 'https://api.deepseek.com';
const MODELO = 'deepseek-chat';

/** Un fallo con el mensaje que se le ensena a la persona y el estado HTTP que toca. */
export class ErrorIA extends Error {
  constructor(
    mensaje: string,
    readonly estado: number,
  ) {
    super(mensaje);
  }
}

export interface OpcionesIA {
  apiKey?: string;
  baseUrl?: string;
  fetcher?: typeof fetch;
  /** Vercel corta a los 60 s; mejor fallar nosotros antes y con un mensaje claro. */
  tiempoMs?: number;
}

export async function llamarDeepSeek(
  mensajes: Mensaje[],
  { maxTokens, temperatura }: { maxTokens: number; temperatura: number },
  opciones: OpcionesIA = {},
): Promise<string> {
  const apiKey = opciones.apiKey ?? process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    throw new ErrorIA('El asistente no está configurado todavía (falta DEEPSEEK_API_KEY en Vercel).', 503);
  }
  const base = (opciones.baseUrl ?? process.env.DEEPSEEK_BASE_URL ?? URL_POR_DEFECTO).replace(/\/$/, '');
  const fetcher = opciones.fetcher ?? fetch;

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), opciones.tiempoMs ?? 50_000);
  try {
    const res = await fetcher(`${base}/chat/completions`, {
      method: 'POST',
      signal: control.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODELO,
        messages: mensajes,
        response_format: { type: 'json_object' },
        max_tokens: maxTokens,
        temperature: temperatura,
        stream: false,
      }),
    });

    if (res.status === 401 || res.status === 402) {
      throw new ErrorIA('DeepSeek ha rechazado la petición: revisa la clave y que quede saldo.', 502);
    }
    if (res.status === 429) {
      throw new ErrorIA('DeepSeek está saturado. Prueba otra vez en un minuto.', 503);
    }
    if (!res.ok) throw new ErrorIA(`DeepSeek respondió con un error (${res.status}).`, 502);

    const json = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown }; finish_reason?: string }[];
    } | null;
    const eleccion = json?.choices?.[0];
    const contenido = eleccion?.message?.content;
    if (typeof contenido !== 'string' || !contenido.trim()) {
      throw new ErrorIA('DeepSeek no devolvió nada. Inténtalo de nuevo.', 502);
    }
    if (eleccion?.finish_reason === 'length') {
      throw new ErrorIA('La respuesta salió cortada. Prueba con menos días.', 502);
    }
    return contenido;
  } catch (e) {
    if (e instanceof ErrorIA) throw e;
    if (e instanceof Error && e.name === 'AbortError') {
      throw new ErrorIA('DeepSeek tarda demasiado. Prueba con menos días.', 504);
    }
    throw new ErrorIA('No se ha podido hablar con DeepSeek.', 502);
  } finally {
    clearTimeout(temporizador);
  }
}
