import { useState } from 'react';
import type { PausaCasa } from '../../types.js';
import { rangoPausa } from '../../lib/casa.js';
import { addDays } from '../../lib/dates.js';
import { newId } from '../../lib/validate.js';
import { Sheet } from '../Sheet.js';

/**
 * Viajes de los dos: periodos en los que la casa se pausa. Esos dias no hay
 * tareas, no restan salud y el reloj de las periodicas se para.
 */
export function ViajesSheet({
  pausas,
  hoy,
  onGuardar,
  onBorrar,
  onClose,
}: {
  pausas: PausaCasa[];
  hoy: string;
  onGuardar: (p: PausaCasa) => void;
  onBorrar: (id: string) => void;
  onClose: () => void;
}) {
  const [editando, setEditando] = useState<PausaCasa | null>(null);
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(addDays(hoy, 6));
  const [motivo, setMotivo] = useState('');

  const abrir = (p: PausaCasa | null) => {
    setEditando(p);
    setDesde(p?.desde ?? hoy);
    setHasta(p?.hasta ?? addDays(hoy, 6));
    setMotivo(p?.motivo ?? '');
  };

  const valido = !!desde && !!hasta && hasta >= desde;
  const guardar = () => {
    if (!valido) return;
    onGuardar({ ...(editando ?? {}), id: editando?.id ?? newId('pz'), desde, hasta, motivo: motivo.trim() || undefined });
    abrir(null);
  };

  const proximas = [...pausas].filter((p) => p.hasta >= hoy).sort((a, b) => a.desde.localeCompare(b.desde));
  const pasadas = [...pausas].filter((p) => p.hasta < hoy).sort((a, b) => b.desde.localeCompare(a.desde)).slice(0, 5);

  const fila = (p: PausaCasa) => (
    <div key={p.id} className="casa-viaje" data-ahora={(p.desde <= hoy && p.hasta >= hoy) || undefined}>
      <span className="casa-emoji" aria-hidden="true">✈️</span>
      <div className="grow">
        <strong>{p.motivo || 'De viaje'}</strong>
        <div className="tiny muted">
          {rangoPausa(p)}
          {p.desde <= hoy && p.hasta >= hoy && ' · ahora'}
        </div>
      </div>
      <button type="button" className="btn btn-sm" onClick={() => abrir(p)}>
        Editar
      </button>
    </div>
  );

  return (
    <Sheet
      title="Viajes"
      onClose={onClose}
      footer={
        <div className="row" style={{ gap: 8 }}>
          {editando && (
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => {
                onBorrar(editando.id);
                abrir(null);
              }}
            >
              Borrar
            </button>
          )}
          <button type="button" className="btn btn-primary btn-lg grow" disabled={!valido} onClick={guardar}>
            {editando ? 'Guardar cambios' : 'Pausar la casa'}
          </button>
        </div>
      }
    >
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>
          Cuando estáis fuera los dos, la casa se pausa: esos días no hay tareas, nada resta salud y el mantenimiento
          espera a que volváis. Lo que estaba pendiente se recoloca solo en los días que sí estáis.
        </p>

        {proximas.length > 0 && <div className="stack" style={{ gap: 8 }}>{proximas.map(fila)}</div>}

        <h3 className="section-title" style={{ fontSize: '1.05rem', margin: 0 }}>
          {editando ? 'Editar viaje' : 'Nuevo viaje'}
        </h3>
        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label htmlFor="viaje-desde">Desde</label>
            <input
              id="viaje-desde"
              className="input"
              type="date"
              value={desde}
              onChange={(e) => {
                setDesde(e.target.value);
                if (hasta < e.target.value) setHasta(e.target.value);
              }}
            />
          </div>
          <div className="field grow">
            <label htmlFor="viaje-hasta">Hasta (incluido)</label>
            <input id="viaje-hasta" className="input" type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="viaje-motivo">Motivo (opcional)</label>
          <input
            id="viaje-motivo"
            className="input"
            maxLength={80}
            placeholder="Vacaciones en Asturias"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
        </div>
        {editando && (
          <button type="button" className="btn btn-sm" onClick={() => abrir(null)}>
            Cancelar edición
          </button>
        )}

        {pasadas.length > 0 && (
          <>
            <h3 className="section-title" style={{ fontSize: '1.05rem', margin: 0 }}>Anteriores</h3>
            <div className="stack" style={{ gap: 8 }}>{pasadas.map(fila)}</div>
          </>
        )}
      </div>
    </Sheet>
  );
}
