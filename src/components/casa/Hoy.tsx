import type { ReactNode } from 'react';
import type { Person } from '../../types.js';
import { BONUS_DIA, pendiente } from '../../lib/casa.js';
import type { Instancia, SemanaCasa } from '../../lib/casa.js';
import { formatLong } from '../../lib/dates.js';
import { Mini } from './Tarjeta.js';

/**
 * Agenda de Hoy: lo que hay que hacer hoy, en el orden en que se piensa:
 * la rutina de siempre, lo que toca hoy, lo que se quedo atras y, si sobra
 * tiempo, lo que esta a punto de vencer.
 */
export function HoyCasa({
  semana,
  hoy,
  personas,
  tarjeta,
  onNoLlego,
}: {
  /** La semana actual. */
  semana: SemanaCasa;
  hoy: string;
  personas: Person[];
  tarjeta: (i: Instancia) => ReactNode;
  onNoLlego: () => void;
}) {
  const dia = semana.dias.find((d) => d.fecha === hoy);
  const items = dia?.items ?? [];

  if (dia?.pausa) {
    return (
      <div className="card casa-pausa-hoy">
        <span className="casa-pausa-icono" aria-hidden="true">✈️</span>
        <h2 className="display" style={{ fontSize: '1.5rem', margin: 0 }}>
          Casa en <em>pausa</em>
        </h2>
        <p className="muted small" style={{ margin: 0 }}>
          {dia.pausa.motivo || 'Estáis de viaje'}. Hoy no toca nada: no se suman ni se restan puntos, y el mantenimiento
          espera a la vuelta.
        </p>
        {items.length > 0 && <div className="casa-lista">{items.map(tarjeta)}</div>}
      </div>
    );
  }
  const rutina = items.filter((i) => i.cadencia === 'diaria');
  const toca = items.filter((i) => i.cadencia === 'semanal' || i.cadencia === 'periodica');
  const extras = items.filter((i) => i.cadencia === 'extra');
  const atras = semana.dias
    .filter((d) => d.fecha < hoy)
    .flatMap((d) => d.items)
    .filter((i) => pendiente(i) && i.cadencia !== 'diaria' && i.cadencia !== 'extra');
  const hechasRutina = rutina.filter((i) => i.hechoPor).length;
  const rutinaQueCuenta = rutina.filter((i) => !i.noAplica).length;
  const pendientesToca = toca.filter(pendiente);
  const minutosPendientes = [...rutina, ...toca].filter(pendiente).reduce((s, i) => s + i.minutos, 0);
  const deHoy = (id: string) => items.filter((i) => i.hechoPor === id).reduce((s, i) => s + i.puntos, 0);

  return (
    <>
      <div className="casa-hoy-resumen">
        <div className="grow">
          <span className="eyebrow">{formatLong(hoy)}</span>
          <p style={{ margin: 0 }}>
            {minutosPendientes === 0 ? (
              <strong>Todo hecho por hoy 🎉</strong>
            ) : (
              <>
                Quedan <strong>{minutosPendientes} min</strong> de tareas
              </>
            )}
          </p>
        </div>
        <div className="casa-hoy-puntos">
          {personas.slice(0, 2).map((p) => (
            <span key={p.id} className="tiny">
              <Mini persona={p} size={18} /> {deHoy(p.id)}
            </span>
          ))}
        </div>
      </div>

      <section className="casa-bloque" aria-label="Rutina diaria">
        <div className="section-title">
          <h2>Rutina diaria</h2>
          <span className="small muted">
            {hechasRutina}/{rutinaQueCuenta}
            {dia?.bonus ? ` · 🎉 +${BONUS_DIA} equipo` : ` · todas = +${BONUS_DIA}`}
          </span>
        </div>
        {rutina.length === 0 ? <p className="tiny muted">No hay tareas diarias en el catálogo.</p> : <div className="casa-lista">{rutina.map(tarjeta)}</div>}
      </section>

      <section className="casa-bloque" aria-label="Toca hoy">
        <div className="section-title">
          <h2>Toca hoy</h2>
          {pendientesToca.length > 0 && (
            <button type="button" className="chip chip-toggle" onClick={onNoLlego}>
              😮‍💨 Hoy no llego
            </button>
          )}
        </div>
        {toca.length === 0 ? <p className="tiny muted">Hoy no toca nada más. Día tranquilo.</p> : <div className="casa-lista">{toca.map(tarjeta)}</div>}
      </section>

      {atras.length > 0 && (
        <section className="casa-bloque" aria-label="Se quedó atrás">
          <div className="section-title">
            <h2>Se quedó atrás</h2>
            <span className="small muted">de días anteriores</span>
          </div>
          <div className="casa-lista">{atras.map(tarjeta)}</div>
        </section>
      )}

      {semana.comodines.length > 0 && (
        <section className="casa-comodines" aria-label="¿Tienes 15 min extra?">
          <div className="section-title">
            <h2>¿Tienes 15 min extra?</h2>
            <span className="small muted">vencen pronto</span>
          </div>
          <div className="casa-lista">{semana.comodines.map(tarjeta)}</div>
        </section>
      )}

      {extras.length > 0 && (
        <section className="casa-bloque" aria-label="Extras de hoy">
          <div className="section-title">
            <h2>Extras de hoy</h2>
          </div>
          <div className="casa-lista">{extras.map(tarjeta)}</div>
        </section>
      )}
    </>
  );
}
