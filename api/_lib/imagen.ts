import { del, put } from '@vercel/blob';

/**
 * Fotos de los planes, en Vercel Blob. El movil las comprime antes de subirlas
 * (unos 300 KB); aqui se comprueba que de verdad sean una imagen mirando los
 * primeros bytes, no la cabecera Content-Type, que la pone quien sube.
 */

export const MAX_FOTO_BYTES = 4 * 1024 * 1024; // el limite de cuerpo de una funcion de Vercel es 4,5 MB

export type TipoImagen = 'image/jpeg' | 'image/png' | 'image/webp';

export function tipoDeImagen(b: Buffer): TipoImagen | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

const EXTENSION: Record<TipoImagen, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function blobConfigurado(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function guardarImagen(bytes: Buffer, tipo: TipoImagen): Promise<string> {
  const r = await put(`laif/${Date.now()}.${EXTENSION[tipo]}`, bytes, {
    access: 'public',
    contentType: tipo,
    addRandomSuffix: true,
  });
  return r.url;
}

/** Solo se borran fotos que estan en el Blob de este proyecto. */
export function esUrlDeBlob(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

export async function borrarImagen(url: string): Promise<void> {
  await del(url);
}
