import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  descargarHtml,
  ErrorEnlace,
  esDireccionPrivada,
  leerVistaPrevia,
  lookupSeguro,
  urlPermitida,
} from './enlace.js';

describe('esDireccionPrivada', () => {
  it.each([
    '0.0.0.0', '10.1.2.3', '127.0.0.1', '127.9.9.9', '169.254.169.254', '172.16.0.1', '172.31.255.255',
    '192.168.1.1', '100.64.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    '::', '::1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '[::1]',
  ])('%s es privada', (ip) => expect(esDireccionPrivada(ip)).toBe(true));

  it.each(['8.8.8.8', '93.184.216.34', '172.15.0.1', '172.32.0.1', '100.63.0.1', '2606:4700::1111', '::ffff:8.8.8.8'])(
    '%s es publica',
    (ip) => expect(esDireccionPrivada(ip)).toBe(false),
  );

  it('lo que no es una IP no pasa', () => expect(esDireccionPrivada('ejemplo.com')).toBe(true));
});

describe('urlPermitida', () => {
  it('acepta http y https normales', () => {
    expect(urlPermitida('https://www.ikea.com/es/es/p/sofa').hostname).toBe('www.ikea.com');
    expect(urlPermitida(' http://ejemplo.com:80/x ').port).toBe('');
  });

  it.each([
    'no es una url', 'ftp://ejemplo.com', 'file:///etc/passwd', 'javascript:alert(1)',
    'http://localhost/', 'http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/', 'http://2130706433/', 'http://0x7f000001/', 'https://ejemplo.com:8443/',
    'https://user:pass@ejemplo.com/', 'http://servicio.internal/', 'http://impresora.local/',
    'http://[::ffff:127.0.0.1]/',
  ])('rechaza %s', (u) => expect(() => urlPermitida(u)).toThrow(ErrorEnlace));
});

describe('lookupSeguro', () => {
  const resolverA = (direcciones: string[]) => (_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) =>
    cb(null, direcciones.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));

  const probar = (resolver: ReturnType<typeof resolverA>, all = false) =>
    new Promise<{ err: Error | null; res: unknown }>((resolve) =>
      lookupSeguro(resolver as never)('x.com', { all }, (err, a) => resolve({ err, res: a })),
    );

  it('deja pasar un nombre que resuelve a una IP publica', async () => {
    expect((await probar(resolverA(['93.184.216.34']))).res).toBe('93.184.216.34');
    expect(((await probar(resolverA(['93.184.216.34']), true)).res as unknown[]).length).toBe(1);
  });

  it('se niega si cualquiera de las respuestas es privada (DNS rebinding)', async () => {
    expect((await probar(resolverA(['93.184.216.34', '10.0.0.1']))).err).toBeTruthy();
    expect((await probar(resolverA(['127.0.0.1']), true)).err).toBeTruthy();
  });
});

describe('leerVistaPrevia', () => {
  const base = new URL('https://www.tienda.es/producto/sofa');

  it('lee Open Graph con atributos en cualquier orden y entidades', () => {
    const html = `<html><head>
      <meta content="Sofá &quot;Nube&quot; &amp; chaise" property="og:title">
      <meta property='og:image' content='/img/sofa.jpg'/>
      <meta property="og:site_name" content="Tienda">
      <meta property="product:price:amount" content="1.299,00">
    </head></html>`;
    expect(leerVistaPrevia(html, base)).toEqual({
      titulo: 'Sofá "Nube" & chaise',
      imagen: 'https://www.tienda.es/img/sofa.jpg',
      sitio: 'Tienda',
      precio: 1299,
    });
  });

  it('sin Open Graph usa <title> y el dominio', () => {
    expect(leerVistaPrevia('<title>  Mi\n  sofá </title>', base)).toMatchObject({ titulo: 'Mi sofá', sitio: 'tienda.es', imagen: undefined, precio: undefined });
  });

  it('no deja pasar imagenes que no sean http(s)', () => {
    expect(leerVistaPrevia('<meta property="og:image" content="javascript:alert(1)">', base).imagen).toBeUndefined();
    expect(leerVistaPrevia('<meta property="og:image" content="data:image/png;base64,AAAA">', base).imagen).toBeUndefined();
  });

  it.each([
    ['29,95 €', 29.95], ['1299.50', 1299.5], ['1.299', 1299], ['EUR 45', 45], ['gratis', undefined], ['0', undefined],
  ])('precio %s', (texto, esperado) => {
    expect(leerVistaPrevia(`<meta property="og:price:amount" content="${texto}">`, base).precio).toBe(esperado);
  });
});

describe('descargarHtml contra un servidor local', () => {
  let visitas = 0;
  const servidor = createServer((req, res) => {
    visitas++;
    if (req.url === '/redir') {
      res.writeHead(302, { Location: 'http://127.0.0.1:1/interno' });
      return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<title>hola</title>');
  });
  let puerto = 0;
  beforeAll(async () => {
    await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r));
    puerto = (servidor.address() as AddressInfo).port;
  });
  afterAll(() => servidor.close());

  it('ni siquiera conecta a una IP de loopback', async () => {
    await expect(descargarHtml(`http://127.0.0.1:${puerto}/`)).rejects.toThrow(ErrorEnlace);
    expect(visitas).toBe(0);
  });

  it('un nombre que resuelve a loopback tampoco', async () => {
    const aLoopback = (_h: string, _o: unknown, cb: (e: null, a: { address: string; family: number }[]) => void) =>
      cb(null, [{ address: '127.0.0.1', family: 4 }]);
    // El puerto 80 no es el del servidor de prueba, pero lo que se comprueba es
    // que el lookup se niega antes de intentar conectar.
    await expect(descargarHtml('http://ejemplo.test/', aLoopback as never)).rejects.toThrow(ErrorEnlace);
    expect(visitas).toBe(0);
  });
});
