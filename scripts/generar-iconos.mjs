import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

/**
 * Genera los iconos de la app a partir de la ilustracion original.
 *
 *   node scripts/generar-iconos.mjs
 *
 * Salen en public/. Se ejecuta a mano cuando cambia la ilustracion; los PNG
 * resultantes se suben al repo para que el build no dependa de sharp.
 */

const ORIGEN = new URL('../assets/icono-original.jpg', import.meta.url).pathname;
const SALIDA = new URL('../public/', import.meta.url).pathname;

// Recorte cuadrado que deja dentro a los dos y a los dos gatos.
const RECORTE = { left: 135, top: 130, width: 820, height: 820 };
// Mostaza de la acuarela, para el fondo del icono "maskable".
const MOSTAZA = '#f1b94a';

await mkdir(SALIDA, { recursive: true });

const recortada = () => sharp(ORIGEN).extract(RECORTE);

/** Icono normal: el recorte a pantalla completa. */
async function normal(tam, nombre) {
  await recortada().resize(tam, tam).png({ palette: true, quality: 85, compressionLevel: 9 }).toFile(SALIDA + nombre);
}

/**
 * Icono maskable: Android lo recorta en circulo o cuadrado redondeado y solo
 * garantiza el 80 % central. El dibujo va al 78 % sobre un fondo liso.
 */
async function maskable(tam, nombre) {
  const interior = Math.round(tam * 0.78);
  const dibujo = await recortada().resize(interior, interior).png().toBuffer();
  await sharp({ create: { width: tam, height: tam, channels: 4, background: MOSTAZA } })
    .composite([{ input: dibujo, gravity: 'centre' }])
    .png({ palette: true, quality: 85, compressionLevel: 9 })
    .toFile(SALIDA + nombre);
}

await normal(192, 'icon-192.png');
await normal(512, 'icon-512.png');
await normal(180, 'apple-touch-icon.png');
await normal(32, 'favicon-32.png');
await maskable(512, 'icon-maskable-512.png');
console.log('Iconos generados en public/');
