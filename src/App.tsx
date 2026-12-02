import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { StoreProvider, useStore } from './store.js';
import { CocinaView } from './views/CocinaView.js';
import { GastosView } from './views/GastosView.js';
import { DataView } from './views/DataView.js';
import { InicioView } from './views/InicioView.js';
import { PlanesView } from './views/PlanesView.js';
import { CasaView } from './views/CasaView.js';
import { Login } from './components/Login.js';
import { Cabecera } from './components/Cabecera.js';
import { MenuAsistente } from './components/MenuAsistente.js';
import { IconBroom, IconHeart, IconHome, IconPot, IconWallet } from './components/icons.js';
import { NavCtx } from './nav.js';
import type { NavValue, Tab } from './nav.js';
import { sincronizarGoogle } from './lib/googleClient.js';
import { useGraciasNuevas } from './lib/casaAvisos.js';

/** No merece la pena sincronizar mas a menudo que esto al abrir la app. */
const MINUTOS_ENTRE_SYNC = 30;

/**
 * Sincroniza con Google al abrir, si toca.
 *
 * Es el disparo principal: en el plan Hobby de Vercel los cron son de una vez
 * al dia, asi que esperar solo al cron dejaria el calendario desfasado.
 *
 * Devuelve las personas cuyo permiso ha caducado. Con la app de Google en
 * estado "Prueba" eso pasa cada 7 dias, asi que enterarse no puede depender de
 * que a alguien se le ocurra entrar en la pestana Ajustes.
 */
function useSyncAlAbrir(): string[] {
  const { data, usuario } = useStore();
  const hecho = useRef(false);
  const [caducados, setCaducados] = useState<string[]>([]);

  useEffect(() => {
    if (!usuario || hecho.current) return;
    const g = data.integraciones?.google;
    if (!g || (!g.leer && !g.escribir)) return;
    const ultima = g.ultimaSync ? Date.parse(g.ultimaSync) : 0;
    if (Date.now() - ultima < MINUTOS_ENTRE_SYNC * 60_000) return;
    hecho.current = true;
    // Si falla por otra cosa, en silencio: la app funciona igual y el error se
    // ve al sincronizar a mano.
    void sincronizarGoogle()
      .then((r) => setCaducados(r.caducados ?? []))
      .catch(() => {});
  }, [usuario, data.integraciones?.google]);

  return caducados;
}

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'inicio', label: 'Inicio', icon: <IconHome /> },
  { id: 'cocina', label: 'Cocina', icon: <IconPot /> },
  { id: 'planes', label: 'Planes', icon: <IconHeart /> },
  { id: 'gastos', label: 'Gastos', icon: <IconWallet /> },
  { id: 'casa', label: 'Casa', icon: <IconBroom /> },
];

type Vista = Tab | 'ajustes';

const CLAVE_COCINA = 'recetario:cocina';

function Shell() {
  const { sync, data } = useStore();
  const caducados = useSyncAlAbrir();
  // Siempre montado: avisa de las gracias aunque se este en otra pestaña.
  const { nuevas: graciasNuevas } = useGraciasNuevas(true);
  const [vista, setVista] = useState<Vista>('inicio');
  const [saltarLogin, setSaltarLogin] = useState(false);
  const [asistente, setAsistente] = useState(false);

  const nav = useMemo<NavValue>(
    () => ({
      irA: (tab, seccion) => {
        if (tab === 'cocina' && seccion) {
          try {
            localStorage.setItem(CLAVE_COCINA, seccion);
          } catch {
            // Modo privado: se abre en la ultima seccion que hubiera.
          }
        }
        setVista(tab);
        window.scrollTo({ top: 0 });
      },
      abrirAjustes: () => setVista('ajustes'),
      abrirAsistente: () => setAsistente(true),
    }),
    [],
  );

  if (sync === 'sin-sesion' && !saltarLogin) {
    return <Login onSkip={() => setSaltarLogin(true)} />;
  }

  return (
    <NavCtx.Provider value={nav}>
      <div className="app">
        {caducados.length > 0 && vista !== 'ajustes' && (
          <div className="banner banner-error row" style={{ margin: '12px 20px 0', gap: 10 }}>
            <span className="grow">
              El permiso de Google de{' '}
              <strong>
                {caducados.map((id) => data.people.find((p) => p.id === id)?.name ?? id).join(' y ')}
              </strong>{' '}
              ha caducado.
            </span>
            <button className="btn btn-sm" onClick={nav.abrirAjustes}>
              Reconectar
            </button>
          </div>
        )}

        <main>
          {vista === 'inicio' && <InicioView />}
          {vista === 'cocina' && (
            <>
              <Cabecera titulo={<>Nuestra <em>cocina</em></>} />
              <CocinaView />
            </>
          )}
          {vista === 'planes' && <PlanesView />}
          {vista === 'casa' && <CasaView />}
          {vista === 'gastos' && (
            <>
              <Cabecera titulo={<>Las <em>cuentas</em></>} />
              <GastosView />
            </>
          )}
          {vista === 'ajustes' && (
            <>
              <Cabecera titulo={<><em>Ajustes</em></>}>
                <button type="button" className="btn btn-sm" onClick={() => setVista('inicio')}>
                  Volver
                </button>
              </Cabecera>
              <DataView />
            </>
          )}
        </main>

        {asistente && <MenuAsistente onClose={() => setAsistente(false)} />}

        <nav className="nav" aria-label="Navegación principal">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-tab={t.id}
              aria-label={t.id === 'casa' && graciasNuevas.length > 0 ? `${t.label}, gracias nuevas` : t.label}
              aria-current={vista === t.id}
              onClick={() => nav.irA(t.id)}
            >
              {t.icon}
              {t.id === 'casa' && graciasNuevas.length > 0 && <span className="nav-punto" aria-hidden="true" />}
            </button>
          ))}
        </nav>
      </div>
    </NavCtx.Provider>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
