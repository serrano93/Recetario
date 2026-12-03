import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Person, PersonId } from '../../types.js';
import type { Instancia } from '../../lib/casa.js';
import { diaDe, EMOJI_ZONA, horaDe, sePuedeMover, tieneKudos } from '../../lib/casa.js';
import { dayName } from '../../lib/dates.js';
import { textoSobre } from '../../lib/color.js';
import { IconCheck, IconGrip, IconHeart } from '../icons.js';

export function Mini({ persona, size = 22 }: { persona?: Person; size?: number }) {
  if (!persona) return null;
  return (
    <span
      className="casa-mini"
      style={{ background: persona.color, color: textoSobre(persona.color), width: size, height: size, fontSize: size * 0.48 }}
      aria-hidden="true"
    >
      {persona.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Una tarea en el calendario. Pendiente: blanca, con asa para arrastrar y
 * check. Hecha: teñida del color de quien la hizo, con su inicial, la hora y
 * el botón de dar las gracias.
 */
export function Tarjeta({
  item,
  personas,
  yo,
  hoy,
  ultima,
  arrastrando,
  onAbrir,
  onCompletar,
  onKudos,
  onAgarrar,
}: {
  item: Instancia;
  personas: Person[];
  yo: PersonId;
  hoy: string;
  /** "Última vez: Andrea · hace 6 días" (solo en pendientes recurrentes). */
  ultima?: { quien?: Person; cuando: string };
  arrastrando?: boolean;
  onAbrir: () => void;
  onCompletar: () => void;
  onKudos: () => void;
  onAgarrar?: (e: ReactPointerEvent) => void;
}) {
  const persona = (id?: PersonId) => personas.find((p) => p.id === id);
  const autor = persona(item.hechoPor);
  const para = persona(item.para);
  const gracias = Object.entries(item.kudos ?? {}).filter(([k, v]) => v && k !== item.hechoPor);
  const movible = sePuedeMover(item) && !!onAgarrar;

  if (autor && item.hechoEn) {
    const otroDia = diaDe(item.hechoEn) !== item.fecha;
    const mio = item.hechoPor === yo;
    const di = tieneKudos(item, yo);
    return (
      <div
        className="casa-tarjeta hecha"
        style={{ ['--autor' as string]: autor.color }}
        data-cadencia={item.cadencia}
      >
        <button type="button" className="casa-cuerpo" onClick={onAbrir}>
          <span className="casa-titulo">{item.titulo}</span>
          <span className="casa-sello">
            <Mini persona={autor} size={18} />
            <span>
              ✓ {autor.name} · {otroDia ? `${dayName(diaDe(item.hechoEn), true)} ` : ''}
              {horaDe(item.hechoEn)}
            </span>
            <span className="casa-pts">{item.puntos} pts</span>
          </span>
        </button>
        {mio ? (
          gracias.length > 0 && (
            <span className="casa-kudos recibidas" title={`Gracias de ${gracias.map(([k]) => persona(k)?.name).join(' y ')}`}>
              <IconHeart size={16} filled />
            </span>
          )
        ) : (
          <button
            type="button"
            className="casa-kudos"
            aria-pressed={di}
            aria-label={di ? `Quitar las gracias a ${autor.name}` : `Dar las gracias a ${autor.name}`}
            onClick={onKudos}
          >
            <IconHeart size={18} filled={di} />
          </button>
        )}
      </div>
    );
  }

  if (item.noAplica) {
    return (
      <div className="casa-tarjeta no-aplica" data-cadencia={item.cadencia}>
        <button type="button" className="casa-cuerpo" onClick={onAbrir}>
          <span className="casa-titulo">{item.titulo}</span>
          <span className="casa-meta">🚫 No aplica · lo marcó {persona(item.noAplica.por)?.name ?? '—'}</span>
        </button>
      </div>
    );
  }

  const tarde = item.fecha < hoy;
  return (
    <div
      className="casa-tarjeta"
      data-cadencia={item.cadencia}
      data-tarde={tarde || undefined}
      data-arrastrando={arrastrando || undefined}
    >
      {movible ? (
        <button
          type="button"
          className="casa-asa"
          aria-label={`Arrastrar ${item.titulo} a otro día`}
          onPointerDown={onAgarrar}
        >
          <IconGrip size={16} />
        </button>
      ) : (
        <span className="casa-zona" aria-hidden="true">
          {EMOJI_ZONA[item.zona]}
        </span>
      )}
      <button type="button" className="casa-cuerpo" onClick={onAbrir}>
        <span className="casa-titulo">{item.titulo}</span>
        <span className="casa-meta">
          {item.minutos} min · {item.puntos} pts
          {item.cadencia === 'periodica' && item.vence && ` · vence ${item.vence === hoy ? 'hoy' : dayName(item.vence, true)}`}
          {para && (
            <span className="casa-para" title={`Propuesta para ${para.name}`}>
              <Mini persona={para} size={14} />
            </span>
          )}
        </span>
        {ultima && (
          <span className="casa-ultima">
            Última vez: {ultima.quien?.name ?? '—'} · {ultima.cuando}
          </span>
        )}
      </button>
      <button type="button" className="casa-check" aria-label={`Marcar «${item.titulo}» como hecha`} onClick={onCompletar}>
        <IconCheck size={16} />
      </button>
    </div>
  );
}
