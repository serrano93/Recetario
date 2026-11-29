import type { ReactNode } from 'react';
import { IconPlus } from '../icons.js';

/** Bloque de un plan: titulo en serif y, a la derecha, el boton de anadir. */
export function Seccion({
  titulo,
  ayuda,
  onAnadir,
  etiquetaAnadir = 'Añadir',
  children,
}: {
  titulo: string;
  ayuda?: string;
  onAnadir?: () => void;
  etiquetaAnadir?: string;
  children: ReactNode;
}) {
  return (
    <section className="stack plan-seccion" aria-label={titulo}>
      <div className="section-title">
        <h2>{titulo}</h2>
        {onAnadir && (
          <button type="button" className="btn btn-sm" onClick={onAnadir}>
            <IconPlus size={14} /> {etiquetaAnadir}
          </button>
        )}
      </div>
      {ayuda && (
        <p className="tiny muted" style={{ margin: 0 }}>
          {ayuda}
        </p>
      )}
      {children}
    </section>
  );
}

export function Progreso({ fraccion, etiqueta }: { fraccion: number; etiqueta: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, fraccion)) * 100);
  return (
    <div
      className="progreso"
      role="progressbar"
      aria-label={etiqueta}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="empty plan-vacio">{children}</p>;
}
