import { randomBytes, scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { neon } from '@neondatabase/serverless';

/**
 * Crea una cuenta o le cambia la contraseña. La pide sin enseñarla.
 *
 *   npm run usuario -- javier
 *
 * El formato `sal:scrypt` es el mismo que comprueba `api/_lib/sesion.ts`.
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL (ponla en .env.local).');

const nombre = (process.argv[2] ?? '')
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]/g, '');
if (!nombre) throw new Error('Uso: npm run usuario -- <nombre>');

let mudo = false;
const salida = new Writable({
  write(trozo, _cod, listo) {
    if (!mudo) process.stdout.write(trozo);
    listo();
  },
});
const rl = createInterface({ input: process.stdin, output: salida, terminal: true });
const preguntar = (texto) =>
  new Promise((resolver) => {
    mudo = false;
    rl.question(texto, (respuesta) => {
      process.stdout.write('\n');
      resolver(respuesta);
    });
    mudo = true;
  });

const clave = await preguntar(`Contraseña para ${nombre}: `);
const repetida = await preguntar('Repítela: ');
rl.close();
if (clave !== repetida) throw new Error('No coinciden. No se ha cambiado nada.');
if (clave.length < 8) throw new Error('Usa al menos 8 caracteres. No se ha cambiado nada.');

const sal = randomBytes(16);
const guardada = `${sal.toString('base64url')}:${scryptSync(clave, sal, 32).toString('base64url')}`;
await neon(url).query(
  `insert into usuarios (nombre, clave) values ($1, $2)
   on conflict (nombre) do update set clave = excluded.clave, fallos = 0, bloqueado_hasta = null`,
  [nombre, guardada],
);
console.log(`Listo: ${nombre} ya puede entrar.`);
