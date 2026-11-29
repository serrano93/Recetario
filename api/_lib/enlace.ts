import { lookup } from 'node:dns';
import type { LookupAddress } from 'node:dns';
import { request as pedirHttp } from 'node:http';
import { request as pedirHttps } from 'node:https';
import { isIP } from 'node:net';

/**
 * Vista previa de un enlace (titulo, foto, tienda, precio) leyendo sus
 * etiquetas Open Graph.
 *
 * Es el unico sitio donde el servidor pide una URL que escribe una persona,
 * asi que es la puerta de un SSRF: sin cuidado, alguien con sesion podria hacer
 * que la funcion lea servicios internos (metadatos de la nube, localhost...).
 * Por eso:
 *  - solo http(s) y solo los puertos 80 y 443;
 *  - se rechazan direcciones privadas, de loopback y de enlace local, tanto si
 *    la URL es una IP como si es un nombre que resuelve a una;
 *  - la comprobacion se hace EN la conexion (`lookup`), no antes, para que un
 *    DNS que cambie de respuesta entre la comprobacion y el uso no la esquive;
 *  - las redirecciones se siguen a mano, revalidando cada salto;
 *  - 5 segundos y 1 MB como maximo.
 */

export const MAX_BYTES = 1_000_000;
const TIEMPO_MS = 5000;
const MAX_REDIRECCIONES = 3;

export class ErrorEnlace extends Error {}

/** Direcciones a las que el servidor nunca debe conectar. */
export function esDireccionPrivada(ip: string): boolean {
  const limpia = ip.toLowerCase().replace(/^\[|\]$/g, '').split('%')[0];
  if (isIP(limpia) === 4) {
    const [a, b, c] = limpia.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (isIP(limpia) === 6) {
    // IPv4 dentro de IPv6 (::ffff:10.0.0.1 o ::ffff:a00:1): se juzga la v4.
    const mapeada = /^(?:0{0,4}:){0,5}ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(limpia);
    if (mapeada) return esDireccionPrivada(mapeada[1]);
    const hex = /^(?:0{0,4}:){0,5}ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(limpia);
    if (hex) {
      const alto = parseInt(hex[1], 16);
      const bajo = parseInt(hex[2], 16);
      return esDireccionPrivada(`${alto >> 8}.${alto & 255}.${bajo >> 8}.${bajo & 255}`);
    }
    return (
      limpia === '::' ||
      limpia === '::1' ||
      /^f[cd]/.test(limpia) || // unica local fc00::/7
      /^fe[89ab]/.test(limpia) || // enlace local fe80::/10
      limpia.startsWith('ff') // multicast
    );
  }
  return true; // Lo que no es una IP no se deja pasar por aqui.
}

/** Valida la URL antes de conectar. Lanza con un mensaje que se puede ensenar. */
export function urlPermitida(texto: string): URL {
  let url: URL;
  try {
    url = new URL(texto.trim());
  } catch {
    throw new ErrorEnlace('Ese enlace no parece válido.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new ErrorEnlace('Solo valen enlaces http o https.');
  if (url.username || url.password) throw new ErrorEnlace('El enlace no puede llevar usuario ni contraseña.');
  const puerto = url.port || (url.protocol === 'https:' ? '443' : '80');
  if (puerto !== '80' && puerto !== '443') throw new ErrorEnlace('Ese puerto no está permitido.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new ErrorEnlace('Esa dirección no está permitida.');
  }
  if (isIP(host) && esDireccionPrivada(host)) throw new ErrorEnlace('Esa dirección no está permitida.');
  return url;
}

type Resolver = (
  host: string,
  opciones: { all?: boolean; family?: number },
  cb: (err: NodeJS.ErrnoException | null, a?: string | LookupAddress[], f?: number) => void,
) => void;

/** `lookup` de DNS que se niega a devolver direcciones privadas. */
export function lookupSeguro(resolver: Resolver = lookup as Resolver): Resolver {
  return (host, opciones, cb) => {
    resolver(host, { ...opciones, all: true }, (err, direcciones) => {
      if (err) return cb(err);
      const lista = (direcciones as LookupAddress[]) ?? [];
      if (lista.length === 0 || lista.some((d) => esDireccionPrivada(d.address))) {
        return cb(Object.assign(new Error('Dirección no permitida'), { code: 'EACCES' }) as NodeJS.ErrnoException);
      }
      if (opciones.all) return cb(null, lista);
      return cb(null, lista[0].address, lista[0].family);
    });
  };
}

interface Respuesta {
  estado: number;
  tipo: string;
  cabeceraLocation?: string;
  cuerpo: string;
}

/** Una sola peticion GET, sin seguir redirecciones. */
function descargarUna(url: URL, resolver?: Resolver): Promise<Respuesta> {
  return new Promise((resolve, reject) => {
    const pedir = url.protocol === 'https:' ? pedirHttps : pedirHttp;
    const req = pedir(
      url,
      {
        method: 'GET',
        lookup: lookupSeguro(resolver) as never,
        timeout: TIEMPO_MS,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; LaifBot/1.0)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.5',
        },
      },
      (res) => {
        const trozos: Buffer[] = [];
        let total = 0;
        res.on('data', (t: Buffer) => {
          total += t.length;
          if (total > MAX_BYTES) {
            // Con un megabyte de HTML sobra: las etiquetas estan arriba.
            trozos.push(t.subarray(0, t.length - (total - MAX_BYTES)));
            res.destroy();
            return;
          }
          trozos.push(t);
        });
        const fin = () =>
          resolve({
            estado: res.statusCode ?? 0,
            tipo: String(res.headers['content-type'] ?? ''),
            cabeceraLocation: typeof res.headers.location === 'string' ? res.headers.location : undefined,
            cuerpo: Buffer.concat(trozos).toString('utf8'),
          });
        res.on('end', fin);
        res.on('close', fin);
        res.on('error', () => fin());
      },
    );
    req.on('timeout', () => req.destroy(new ErrorEnlace('La página tarda demasiado.')));
    req.on('error', (e) =>
      reject(e instanceof ErrorEnlace ? e : new ErrorEnlace('No he podido abrir esa página.')),
    );
    req.end();
  });
}

/** Baja el HTML siguiendo hasta 3 redirecciones, validando cada destino. */
export async function descargarHtml(
  texto: string,
  resolver?: Resolver,
): Promise<{ html: string; url: URL }> {
  let url = urlPermitida(texto);
  for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
    const r = await descargarUna(url, resolver);
    if (r.estado >= 300 && r.estado < 400 && r.cabeceraLocation) {
      url = urlPermitida(new URL(r.cabeceraLocation, url).toString());
      continue;
    }
    if (r.estado < 200 || r.estado >= 300) throw new ErrorEnlace('La página no ha respondido bien.');
    if (!/html|xml/i.test(r.tipo)) throw new ErrorEnlace('Ese enlace no es una página web.');
    return { html: r.cuerpo, url };
  }
  throw new ErrorEnlace('Demasiadas redirecciones.');
}

/* --- Lectura de etiquetas --------------------------------------------------- */

export interface VistaPrevia {
  titulo?: string;
  imagen?: string;
  sitio?: string;
  precio?: number;
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodificar(s: string): string {
  return s
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec, hex, nom) => {
      if (dec) return String.fromCodePoint(Math.min(Number(dec), 0x10ffff));
      if (hex) return String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
      return ENTIDADES[String(nom).toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** Todas las etiquetas <meta> como pares clave->valor (property o name). */
function metas(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of html.slice(0, MAX_BYTES).matchAll(/<meta\s+([^>]*?)\/?>/gi)) {
    const attrs = new Map<string, string>();
    for (const a of m[1].matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs.set(a[1].toLowerCase(), a[2] ?? a[3] ?? '');
    }
    const clave = (attrs.get('property') ?? attrs.get('name') ?? '').toLowerCase();
    const valor = attrs.get('content');
    if (clave && valor !== undefined && !out.has(clave)) out.set(clave, decodificar(valor));
  }
  return out;
}

/** "1.299,00" o "1299.50" o "29,95 €" -> numero. */
function leerPrecio(texto: string | undefined): number | undefined {
  if (!texto) return undefined;
  const limpio = texto.replace(/[^\d.,]/g, '');
  if (!limpio) return undefined;
  const coma = limpio.lastIndexOf(',');
  const punto = limpio.lastIndexOf('.');
  const decimal = Math.max(coma, punto);
  const normal =
    decimal >= 0 && limpio.length - decimal <= 3
      ? limpio.slice(0, decimal).replace(/[.,]/g, '') + '.' + limpio.slice(decimal + 1)
      : limpio.replace(/[.,]/g, '');
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : undefined;
}

export function leerVistaPrevia(html: string, base: URL): VistaPrevia {
  const m = metas(html);
  const titulo =
    m.get('og:title') ??
    m.get('twitter:title') ??
    (() => {
      const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
      return t ? decodificar(t[1]) : undefined;
    })();

  let imagen = m.get('og:image') ?? m.get('og:image:url') ?? m.get('twitter:image');
  if (imagen) {
    try {
      const u = new URL(imagen, base);
      imagen = u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : undefined;
    } catch {
      imagen = undefined;
    }
  }

  return {
    titulo: titulo ? titulo.slice(0, 160) : undefined,
    imagen: imagen && imagen.length <= 2000 ? imagen : undefined,
    sitio: (m.get('og:site_name') ?? base.hostname.replace(/^www\./, '')).slice(0, 60),
    precio: leerPrecio(m.get('product:price:amount') ?? m.get('og:price:amount') ?? m.get('twitter:data1')),
  };
}
