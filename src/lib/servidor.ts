import type { AppData } from '../types.js';

/**
 * Cliente de `api/`: acceso y sincronización.
 *
 * El navegador nunca habla con la base de datos. Todo pasa por las funciones
 * del servidor con la sesión firmada en la cabecera Authorization.
 */

const SESION = 'recetario:sesion';

export interface Sesion {
  nombre: string;
  token: string;
}

export function leerSesion(): Sesion | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESION) ?? 'null') as Sesion | null;
    return s?.token ? s : null;
  } catch {
    return null;
  }
}

type Oyente = (s: Sesion | null) => void;
const oyentes = new Set<Oyente>();

function cambiarSesion(s: Sesion | null) {
  try {
    if (s) localStorage.setItem(SESION, JSON.stringify(s));
    else localStorage.removeItem(SESION);
  } catch {
    // Modo privado: la sesión durará lo que dure la pestaña.
  }
  for (const o of oyentes) o(s);
}

/** Avisa de entradas y salidas. Devuelve la función para dejar de escuchar. */
export function alCambiarSesion(o: Oyente): () => void {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

export function signOut(): void {
  cambiarSesion(null);
}

export function cabeceras(): Record<string, string> {
  const token = leerSesion()?.token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/** Llama a una función de `api/` y devuelve su JSON; lanza con el mensaje del servidor. */
export async function pedir<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(ruta, { ...init, headers: cabeceras() });

  // Sin backend (dev, preview) el catch-all de la SPA devuelve el index.html
  // con un 200 tan tranquilo. Si no se comprueba el tipo, ese HTML se cuela
  // como si fuera una respuesta buena y revienta mas adelante.
  const tipo = res.headers.get('content-type') ?? '';
  if (!tipo.includes('application/json')) {
    throw new Error('El servidor no ha respondido (¿funciones desplegadas?).');
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && leerSesion()) cambiarSesion(null);
    throw new Error((json as { error?: string }).error ?? `Error ${res.status}`);
  }
  return json as T;
}

/** Inicia sesión. Devuelve el mensaje de error, o null si todo fue bien. */
export async function signIn(nombre: string, password: string): Promise<string | null> {
  try {
    const sesion = await pedir<Sesion>('/api/login', {
      method: 'POST',
      body: JSON.stringify({ nombre, password }),
    });
    cambiarSesion(sesion);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export interface Estado {
  version: number;
  data?: AppData | null;
  sinCambios?: boolean;
}

export function traerEstado(version: number | null): Promise<Estado> {
  return pedir<Estado>(`/api/datos?version=${version ?? ''}`);
}

export function enviarEstado(data: AppData, base: number | null, reemplazar: boolean): Promise<Estado> {
  return pedir<Estado>('/api/datos', {
    method: 'POST',
    body: JSON.stringify({ data, base, reemplazar }),
  });
}
