import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createServer } from 'vite';

/**
 * La app entera en local, con un Postgres en memoria: `npm run local`.
 *
 * Los datos se pierden al cerrar y no toca nada real. Usuarios de prueba:
 * `javier` y `andrea`, ambos con la contraseña `prueba-local`.
 */

process.env.SESSION_SECRET ??= 'solo-para-el-servidor-local-de-pruebas';

const pg = new PGlite();
await pg.exec(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));

const vite = await createServer({ server: { port: Number(process.env.PORT ?? 5199), strictPort: true } });

const { usarConsulta } = await vite.ssrLoadModule('/api/_lib/db.ts');
const { cifrarClave } = await vite.ssrLoadModule('/api/_lib/sesion.ts');
usarConsulta(async (sql, params = []) => (await pg.query(sql, params)).rows);
for (const nombre of ['javier', 'andrea']) {
  await pg.query('insert into usuarios (nombre, clave) values ($1, $2)', [nombre, cifrarClave('prueba-local')]);
}

process.env.GASTOS_TOKEN ??= 'token-solo-para-pruebas-locales';

const RUTAS = ['login', 'datos', 'gastos', 'ping', 'menu', 'enlace'];

vite.middlewares.stack.unshift({
  route: '',
  handle: async (req, res, next) => {
    const url = new URL(req.url, 'http://local');
    const ruta = url.pathname.replace(/^\/api\//, '');
    if (!url.pathname.startsWith('/api/') || !RUTAS.includes(ruta)) return next();

    let cuerpo = '';
    for await (const trozo of req) cuerpo += trozo;
    req.query = Object.fromEntries(url.searchParams);
    req.body = cuerpo ? JSON.parse(cuerpo) : undefined;
    res.status = (codigo) => ((res.statusCode = codigo), res);
    res.json = (json) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(json));
    };
    const { default: handler } = await vite.ssrLoadModule(`/api/${ruta}.ts`);
    await handler(req, res);
  },
});

await vite.listen();
vite.printUrls();
