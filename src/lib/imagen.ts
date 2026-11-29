import { cabeceras, leerSesion } from './servidor.js';

/**
 * Fotos y enlaces de los planes: reducir la foto en el movil, subirla y pedir la
 * vista previa de un enlace. Todo pasa por las funciones de `api/`.
 */

const LADO_MAXIMO = 1600;

/**
 * Reduce una foto a un maximo de 1600 px y la pasa a WebP (JPEG si el navegador
 * no sabe). Una foto de movil de 4 MB queda en 200-400 KB: sube rapido y cabe de
 * sobra en el limite de la funcion.
 */
export async function comprimirImagen(archivo: File, calidad = 0.82): Promise<Blob> {
  if (!archivo.type.startsWith('image/')) throw new Error('Eso no es una foto.');
  // `from-image` aplica la rotacion EXIF: sin ella las fotos de movil salen de lado.
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('No he podido leer esa foto.');
  });
  const escala = Math.min(1, LADO_MAXIMO / Math.max(bitmap.width, bitmap.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(bitmap.width * escala);
  lienzo.height = Math.round(bitmap.height * escala);
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('No he podido preparar la foto.');
  ctx.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  bitmap.close();

  const blob = (tipo: string) =>
    new Promise<Blob | null>((resolve) => lienzo.toBlob((b) => resolve(b), tipo, calidad));
  // toBlob devuelve PNG si no conoce el tipo pedido: se comprueba.
  const webp = await blob('image/webp');
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await blob('image/jpeg');
  if (jpeg) return jpeg;
  throw new Error('No he podido preparar la foto.');
}

async function json<T>(res: Response): Promise<T> {
  const tipo = res.headers.get('content-type') ?? '';
  if (!tipo.includes('application/json')) throw new Error('El servidor no ha respondido (¿funciones desplegadas?).');
  const cuerpo = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(cuerpo.error ?? `Error ${res.status}`);
  return cuerpo;
}

/** Sube una foto ya comprimida y devuelve su direccion publica. */
export async function subirFoto(foto: Blob): Promise<string> {
  const token = leerSesion()?.token;
  const res = await fetch('/api/subir', {
    method: 'POST',
    headers: { 'Content-Type': foto.type || 'image/webp', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: foto,
  });
  return (await json<{ url: string }>(res)).url;
}

/** Borra una foto del Blob. Si falla no pasa nada: queda huerfana, no rota. */
export async function borrarFoto(url: string): Promise<void> {
  try {
    await fetch('/api/subir', { method: 'DELETE', headers: cabeceras(), body: JSON.stringify({ url }) });
  } catch {
    // Sin red, la foto se queda en el Blob. Son unos KB.
  }
}

export interface VistaPrevia {
  titulo?: string;
  imagen?: string;
  sitio?: string;
  precio?: number;
  url: string;
}

export async function vistaPreviaEnlace(url: string): Promise<VistaPrevia> {
  const res = await fetch('/api/enlace', { method: 'POST', headers: cabeceras(), body: JSON.stringify({ url }) });
  return json<VistaPrevia>(res);
}

/** Comprime y sube en un paso. */
export async function subirArchivo(archivo: File): Promise<string> {
  return subirFoto(await comprimirImagen(archivo));
}
