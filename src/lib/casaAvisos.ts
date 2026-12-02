import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PersonId } from '../types.js';
import { useStore } from '../store.js';
import { graciasRecibidas } from './casa.js';
import type { GraciaRecibida } from './casa.js';
import { personaDe } from './historial.js';

/**
 * Avisos de gracias recibidas en la pestaña Casa.
 *
 * - En la app: un punto en la pestaña y un aviso arriba hasta que se marcan
 *   como vistas. "Visto" vive en este movil (localStorage), por persona.
 * - Del sistema: si se ha dado permiso, una notificacion cuando llegan
 *   gracias nuevas mientras la app esta abierta o en segundo plano reciente
 *   (la sincronizacion trae los cambios cada 15 s). Con la app cerrada del
 *   todo no llegan: eso pediria push desde el servidor.
 */

export const CLAVE_YO = 'recetario:casa-yo';
const CLAVE_VISTO = 'recetario:casa-gracias-visto';
const CLAVE_AVISADO = 'recetario:casa-gracias-avisado';
const EVENTO = 'casa-avisos';

function leer(clave: string): string | null {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}

function escribir(clave: string, valor: string) {
  try {
    localStorage.setItem(clave, valor);
  } catch {
    // Modo privado: se olvida al cerrar.
  }
  window.dispatchEvent(new Event(EVENTO));
}

/** Quien soy en la casa: la sesion manda; si no hay, lo elegido en este movil. */
export function useYo(): [PersonId, (id: PersonId) => void] {
  const { data, usuario } = useStore();
  const [, refrescar] = useState(0);
  useEffect(() => {
    const f = () => refrescar((n) => n + 1);
    window.addEventListener(EVENTO, f);
    return () => window.removeEventListener(EVENTO, f);
  }, []);
  const guardado = leer(CLAVE_YO);
  const yo =
    personaDe(usuario, data.people) ??
    (guardado && data.people.some((p) => p.id === guardado) ? guardado : data.people[0]?.id ?? 'javi');
  return [yo, useCallback((id: PersonId) => escribir(CLAVE_YO, id), [])];
}

export function permisoAvisos(): NotificationPermission | 'no-hay' {
  return typeof Notification === 'undefined' ? 'no-hay' : Notification.permission;
}

export async function pedirPermisoAvisos(): Promise<NotificationPermission | 'no-hay'> {
  if (typeof Notification === 'undefined') return 'no-hay';
  const r = await Notification.requestPermission();
  window.dispatchEvent(new Event(EVENTO));
  return r;
}

async function notificar(titulo: string, cuerpo: string) {
  try {
    // En Android solo vale desde el service worker; en escritorio vale cualquiera.
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification(titulo, { body: cuerpo, icon: '/icon-192.png', tag: 'casa-gracias' });
    else new Notification(titulo, { body: cuerpo, icon: '/icon-192.png', tag: 'casa-gracias' });
  } catch {
    // Sin permiso o sin soporte: queda el aviso dentro de la app.
  }
}

/** Gracias sin ver. Con `avisar`, lanza la notificacion del sistema de las nuevas. */
export function useGraciasNuevas(avisar = false): { nuevas: GraciaRecibida[]; marcarVistas: () => void } {
  const { data } = useStore();
  const [yo] = useYo();
  const [, refrescar] = useState(0);
  useEffect(() => {
    const f = () => refrescar((n) => n + 1);
    window.addEventListener(EVENTO, f);
    return () => window.removeEventListener(EVENTO, f);
  }, []);

  const visto = leer(`${CLAVE_VISTO}:${yo}`) ?? '';
  const nuevas = useMemo(() => graciasRecibidas(data.registrosCasa ?? [], yo, visto), [data.registrosCasa, yo, visto]);

  const primera = useRef(true);
  useEffect(() => {
    if (!avisar) return;
    // La primera vez (al abrir la app) no se notifica lo que ya habia: se ve en el aviso de dentro.
    const avisado = leer(`${CLAVE_AVISADO}:${yo}`) ?? '';
    const sinAvisar = nuevas.filter((g) => g.instante > avisado);
    if (nuevas[0] && nuevas[0].instante > avisado) {
      try {
        localStorage.setItem(`${CLAVE_AVISADO}:${yo}`, nuevas[0].instante);
      } catch {
        // Igual que arriba.
      }
    }
    if (primera.current) {
      primera.current = false;
      return;
    }
    if (!sinAvisar.length || permisoAvisos() !== 'granted') return;
    const nombre = (id: string) => data.people.find((p) => p.id === id)?.name ?? id;
    const de = [...new Set(sinAvisar.map((g) => nombre(g.de)))].join(' y ');
    void notificar(`❤ ${de} te da las gracias`, sinAvisar.map((g) => g.titulo).join(', '));
  }, [avisar, nuevas, yo, data.people]);

  const marcarVistas = useCallback(() => {
    const ultima = graciasRecibidas(data.registrosCasa ?? [], yo)[0]?.instante;
    if (ultima) escribir(`${CLAVE_VISTO}:${yo}`, ultima);
  }, [data.registrosCasa, yo]);

  return { nuevas, marcarVistas };
}
