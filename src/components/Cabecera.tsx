import type { ReactNode } from 'react';
import { useStore } from '../store.js';
import { useNav } from '../nav.js';
import { textoSobre } from '../lib/color.js';

/** Punto de estado de la sincronizacion. */
export function SyncBadge() {
  const { sync } = useStore();
  const texto: Record<typeof sync, string | null> = {
    local: null,
    cargando: 'cargando',
    guardando: 'guardando',
    ok: 'en sync',
    error: 'sin sync',
    'sin-sesion': 'local',
  };
  const label = texto[sync];
  if (!label) return null;
  const color =
    sync === 'ok' ? 'var(--green)' : sync === 'error' ? 'var(--danger)' : 'var(--muted)';
  return (
    <span className="sync-badge">
      <span className="dot" style={{ ['--chip-color' as string]: color }} />
      {label}
    </span>
  );
}

/** Las dos iniciales superpuestas. Tocarlas abre Ajustes. */
export function Avatares() {
  const { data } = useStore();
  const { abrirAjustes } = useNav();
  return (
    <button type="button" className="avatares" aria-label="Ajustes" onClick={abrirAjustes}>
      {data.people.slice(0, 3).map((p) => (
        <span
          key={p.id}
          className="avatar"
          style={{ ['--chip-color' as string]: p.color, color: textoSobre(p.color) }}
        >
          {p.name.trim().charAt(0).toUpperCase()}
        </span>
      ))}
    </button>
  );
}

/**
 * Cabecera de cada pantalla. `titulo` admite un <em> para la palabra en cursiva
 * terracota. Con `oscura` se pinta en negro, como en Planes.
 */
export function Cabecera({
  titulo,
  fecha,
  oscura = false,
  children,
}: {
  titulo: ReactNode;
  fecha?: string;
  oscura?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className={oscura ? 'cabecera cabecera-oscura' : 'cabecera'}>
      <div className="titulo">
        {fecha && <span className="fecha">{fecha}</span>}
        <h1>{titulo}</h1>
      </div>
      <SyncBadge />
      {children}
      <Avatares />
    </header>
  );
}
