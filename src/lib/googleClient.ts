import { pedir } from './servidor.js';

/** Llamadas a las funciones de `api/google/` desde el navegador. */

export interface EstadoGoogle {
  configurado: boolean;
  conectados: string[];
}

export async function estadoGoogle(): Promise<EstadoGoogle> {
  const r = await pedir<Partial<EstadoGoogle>>('/api/google/estado');
  // Se normaliza en vez de confiar: un `conectados` que no sea array haria
  // caer toda la pantalla de ajustes al recorrerlo.
  return {
    configurado: r.configurado === true,
    conectados: Array.isArray(r.conectados) ? r.conectados : [],
  };
}

/** Devuelve la URL de consentimiento; el navegador tiene que ir a ella. */
export async function conectarGoogle(personId: string): Promise<string> {
  const { url } = await pedir<{ url: string }>('/api/google/auth', {
    method: 'POST',
    body: JSON.stringify({ personId }),
  });
  return url;
}

export function desconectarGoogle(personId: string): Promise<{ ok: true }> {
  return pedir('/api/google/desconectar', {
    method: 'POST',
    body: JSON.stringify({ personId }),
  });
}

export interface ResultadoSync {
  ok: true;
  desde?: string;
  hasta?: string;
  aviso?: string;
  /** Personas cuyo permiso caduco: hay que volver a conectarlas. */
  caducados?: string[];
  resumen?: { persona: string; importados: number; creados: number; actualizados: number; borrados: number }[];
}

export function sincronizarGoogle(): Promise<ResultadoSync> {
  return pedir<ResultadoSync>('/api/google/sync', { method: 'POST' });
}
