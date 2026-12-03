import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppData } from './types.js';
import { seedData } from './lib/seed.js';
import { sanitize } from './lib/validate.js';
import { merge } from './lib/merge.js';
import { pushSnapshot } from './lib/snapshots.js';
import { alCambiarSesion, enviarEstado, leerSesion, signOut, traerEstado } from './lib/servidor.js';
import { sincronizarUnaVez, type Marca } from './lib/sincronizador.js';

const STORAGE_KEY = 'recetario:v1';
const MARCA_KEY = 'recetario:sync';
/** Foto fija de lo que había en este móvil antes de pasar a Neon. No se toca más. */
const COPIA_PREVIA_KEY = 'recetario:copia-antes-de-neon';
/** Cada cuánto se mira si la otra persona (o WhatsApp) ha cambiado algo. */
const SEGUNDOS_ENTRE_CONSULTAS = 15;

export type SyncState = 'local' | 'cargando' | 'guardando' | 'ok' | 'error' | 'sin-sesion';

interface StoreValue {
  data: AppData;
  /** Aplica un cambio; se persiste solo (en el movil y en el servidor). */
  update: (fn: (prev: AppData) => AppData) => void;
  /**
   * Sustituye TODO el recetario (import de JSON editado por una IA).
   * Guarda antes una instantanea, para que siempre se pueda deshacer.
   */
  replaceAll: (next: AppData, motivo?: string) => void;
  /** Mezcla un documento parcial sobre lo que hay, sin borrar nada. */
  mergeIn: (parcial: Partial<AppData>) => void;
  sync: SyncState;
  syncError: string | null;
  /** Nombre de quien ha iniciado sesion, si hay. */
  usuario: string | null;
  signOut: () => void;
}

const StoreCtx = createContext<StoreValue | null>(null);

function loadLocal(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedData();
    return sanitize(JSON.parse(raw)).data;
  } catch {
    return seedData();
  }
}

function saveLocal(data: AppData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Cuota llena o modo privado: seguimos en memoria sin romper nada.
  }
}

/**
 * Un movil que ya tenia datos y nunca ha sincronizado con este servidor los
 * envia la primera vez, para que se junten con los del otro.
 */
function loadMarca(): Marca {
  try {
    const guardada = localStorage.getItem(MARCA_KEY);
    if (guardada) return JSON.parse(guardada) as Marca;
    const previo = localStorage.getItem(STORAGE_KEY);
    if (!previo) return { version: null, pendiente: false, reemplazar: false };
    if (!localStorage.getItem(COPIA_PREVIA_KEY)) localStorage.setItem(COPIA_PREVIA_KEY, previo);
    return { version: null, pendiente: true, reemplazar: false };
  } catch {
    return { version: null, pendiente: false, reemplazar: false };
  }
}

function saveMarca(marca: Marca) {
  try {
    localStorage.setItem(MARCA_KEY, JSON.stringify(marca));
  } catch {
    // Igual que arriba.
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  // La marca se lee antes que nada: decide si lo que hay en el movil esta por enviar.
  const [marcaInicial] = useState(loadMarca);
  const [data, setData] = useState<AppData>(loadLocal);
  const [usuario, setUsuario] = useState(() => leerSesion()?.nombre ?? null);
  const [sync, setSync] = useState<SyncState>(usuario ? 'cargando' : 'sin-sesion');
  const [syncError, setSyncError] = useState<string | null>(null);

  const datos = useRef(data);
  const marca = useRef(marcaInicial);
  const ediciones = useRef(0);
  const enVuelo = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poner = useCallback((next: AppData) => {
    datos.current = next;
    saveLocal(next);
    setData(next);
  }, []);

  const ponerMarca = useCallback((m: Marca) => {
    marca.current = m;
    saveMarca(m);
  }, []);

  const sincronizar = useCallback(async () => {
    if (enVuelo.current || !leerSesion()) return;
    enVuelo.current = true;
    if (marca.current.pendiente) setSync('guardando');
    try {
      let queda = true;
      for (let i = 0; i < 3 && queda; i++) {
        queda = await sincronizarUnaVez({
          datos: () => datos.current,
          ediciones: () => ediciones.current,
          marca: () => marca.current,
          guardar: (next, m) => {
            ponerMarca(m);
            if (next) poner(sanitize(next).data);
          },
          traer: traerEstado,
          enviar: enviarEstado,
        });
      }
      if (leerSesion()) setSync(queda ? 'guardando' : 'ok');
      setSyncError(null);
    } catch (e) {
      // Sin red o servidor caido: lo pendiente se queda marcado y se reintenta.
      if (leerSesion()) setSync('error');
      setSyncError(e instanceof Error ? e.message : String(e));
    } finally {
      enVuelo.current = false;
    }
  }, [poner, ponerMarca]);

  /** Guarda un cambio local y programa el envio. */
  const aplicar = useCallback(
    (next: AppData, reemplazar = false) => {
      ediciones.current += 1;
      ponerMarca({
        ...marca.current,
        pendiente: true,
        reemplazar: reemplazar || marca.current.reemplazar,
      });
      poner(next);
      // Agrupamos rafagas de ediciones en un solo envio.
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void sincronizar(), 600);
    },
    [poner, ponerMarca, sincronizar],
  );

  const update = useCallback(
    (fn: (prev: AppData) => AppData) => {
      aplicar({ ...fn(datos.current), updatedAt: new Date().toISOString() });
    },
    [aplicar],
  );

  const replaceAll = useCallback(
    (next: AppData, motivo = 'antes de sobrescribir') => {
      const prev = datos.current;
      pushSnapshot(prev, motivo);
      // Los gastos se gestionan solo desde su pestana (con `update`). Este
      // reemplazo sirve para el recetario (respuesta de una IA, reiniciar,
      // restaurar una copia) y NUNCA toca las cuentas: aunque `next` traiga
      // una lista vacia, aqui se conservan las actuales.
      aplicar(
        {
          ...next,
          gastos: prev.gastos ?? [],
          porConfirmar: prev.porConfirmar,
          // La casa tampoco la edita la IA del recetario: se conserva igual.
          tareasCasa: prev.tareasCasa,
          registrosCasa: prev.registrosCasa,
          recompensasCasa: prev.recompensasCasa,
          canjesCasa: prev.canjesCasa,
          cronicasCasa: prev.cronicasCasa,
          pausasCasa: prev.pausasCasa,
          deleted: prev.deleted,
          updatedAt: new Date().toISOString(),
        },
        true,
      );
    },
    [aplicar],
  );

  /**
   * Aplica un documento parcial (p. ej. solo `recipes`) sobre el actual.
   * Se apoya en la misma fusion que la sincronizacion, asi que las recetas
   * nuevas se anaden y las que ya existian se actualizan, sin tocar el resto.
   */
  const mergeIn = useCallback(
    (parcial: Partial<AppData>) => {
      const prev = datos.current;
      pushSnapshot(prev, 'antes de fusionar');
      const ahora = new Date().toISOString();
      // El parche llega sellado ahora mismo para que gane a lo que ya habia.
      const entrante: AppData = {
        ...prev,
        ...parcial,
        recipes: (parcial.recipes ?? []).map((r) => ({ ...r, updatedAt: ahora })),
        plan: (parcial.plan ?? []).map((e) => ({ ...e, updatedAt: ahora })),
        events: (parcial.events ?? []).map((e) => ({ ...e, updatedAt: ahora })),
        proyectos: (parcial.proyectos ?? []).map((e) => ({ ...e, updatedAt: ahora })),
        piezas: (parcial.piezas ?? []).map((e) => ({ ...e, updatedAt: ahora })),
        compra: (parcial.compra ?? []).map((c) => ({ ...c, updatedAt: ahora })),
        updatedAt: ahora,
      };
      aplicar(merge(prev, entrante));
    },
    [aplicar],
  );

  // Entradas y salidas.
  useEffect(
    () =>
      alCambiarSesion((s) => {
        setUsuario(s?.nombre ?? null);
        setSync(s ? 'cargando' : 'sin-sesion');
      }),
    [],
  );

  // Con sesion: al entrar, al volver a la app, al recuperar red y cada poco.
  useEffect(() => {
    if (!usuario) return;
    void sincronizar();
    const alVolver = () => void sincronizar();
    // Al ocultarse tambien: sube lo que quede pendiente antes de que lo cierren.
    const alOcultar = () => {
      if (marca.current.pendiente) void sincronizar();
    };
    const intervalo = setInterval(() => {
      if (document.visibilityState === 'visible') void sincronizar();
    }, SEGUNDOS_ENTRE_CONSULTAS * 1000);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', alVolver);
    window.addEventListener('pagehide', alOcultar);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', alVolver);
      window.removeEventListener('pagehide', alOcultar);
    };
  }, [usuario, sincronizar]);

  const value = useMemo<StoreValue>(
    () => ({ data, update, replaceAll, mergeIn, sync, syncError, usuario, signOut }),
    [data, update, replaceAll, mergeIn, sync, syncError, usuario],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore fuera de StoreProvider');
  return ctx;
}
