import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

/**
 * Crea las tablas en Neon. Se puede repetir sin romper nada.
 *
 *   npm run bd:preparar     (lee DATABASE_URL de .env.local)
 */

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL (ponla en .env.local).');
const sql = neon(url);

const esquema = (await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')).replace(/^--.*$/gm, '');
for (const sentencia of esquema.split(';').map((s) => s.trim()).filter(Boolean)) {
  await sql.query(sentencia);
}

const tablas = await sql.query("select tablename from pg_tables where schemaname = 'public' order by 1");
console.log('Tablas listas:', tablas.map((t) => t.tablename).join(', '));
