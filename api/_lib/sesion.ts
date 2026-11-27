import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Acceso con nombre y contraseña, sin servicios externos.
 *
 * La contraseña se guarda como `sal:scrypt`. La sesión es un texto firmado con
 * SESSION_SECRET que el móvil manda en la cabecera Authorization; cambiar ese
 * secreto cierra todas las sesiones de golpe.
 */

const DIAS_SESION = 180;

/** "Javiér " -> "javier". Es la misma normalización que usaba el acceso anterior. */
export function normalizarNombre(nombre: string): string {
  return nombre
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function cifrarClave(clave: string): string {
  const sal = randomBytes(16);
  return `${sal.toString('base64url')}:${scryptSync(clave, sal, 32).toString('base64url')}`;
}

export function claveCorrecta(clave: string, guardada: string): boolean {
  const [sal, hash] = guardada.split(':');
  if (!sal || !hash) return false;
  const esperado = Buffer.from(hash, 'base64url');
  const dado = scryptSync(clave, Buffer.from(sal, 'base64url'), 32);
  return dado.length === esperado.length && timingSafeEqual(dado, esperado);
}

function secreto(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 24) throw new Error('Falta SESSION_SECRET (24 caracteres o más) en el servidor.');
  return s;
}

const firma = (cuerpo: string) => createHmac('sha256', secreto()).update(cuerpo).digest('base64url');

export function crearSesion(nombre: string, ahora = Date.now()): string {
  const cuerpo = Buffer.from(
    JSON.stringify({ u: nombre, exp: ahora + DIAS_SESION * 86_400_000 }),
  ).toString('base64url');
  return `${cuerpo}.${firma(cuerpo)}`;
}

/** Nombre de quien llama, o null si la sesión no vale. */
export function usuarioDe(authHeader: string | undefined, ahora = Date.now()): string | null {
  const token = authHeader?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const [cuerpo, dada] = token.split('.');
  if (!cuerpo || !dada) return null;
  const esperada = Buffer.from(firma(cuerpo));
  const recibida = Buffer.from(dada);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(cuerpo, 'base64url').toString()) as { u: string; exp: number };
    return typeof u === 'string' && exp > ahora ? u : null;
  } catch {
    return null;
  }
}
