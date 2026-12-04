import { useMemo, useState } from 'react';
import type { CanjeCasa, CronicaCasa, Person, RegistroCasa } from '../../types.js';
import { bitacora, borrarEntrada, diaDe, horaDe } from '../../lib/casa.js';
import type { Borrado } from '../../lib/casa.js';
import { addDays, dayName, dayNumber, monthName } from '../../lib/dates.js';
import { IconTrash } from '../icons.js';
import { Mini } from './Tarjeta.js';

const MAYUS = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const VENTANA = 14;

/** Quién hizo qué y cuándo, más las crónicas de cada semana. */
export function BitacoraCasa({
  registros,
  canjes,
  cronicas,
  personas,
  hoy,
  onBorrar,
}: {
  registros: RegistroCasa[];
  canjes: CanjeCasa[];
  cronicas: CronicaCasa[];
  personas: Person[];
  hoy: string;
  /** Deshace algo apuntado por error. */
  onBorrar: (b: Borrado) => void;
}) {
  const [dias, setDias] = useState(VENTANA);
  /** La entrada que se esta a punto de borrar (se confirma en la misma linea). */
  const [borrando, setBorrando] = useState<string | null>(null);
  const desde = addDays(hoy, -dias + 1);
  const entradas = useMemo(() => bitacora(registros, canjes, desde, hoy), [registros, canjes, desde, hoy]);
  const hayMas = registros.some((r) => r.hechoEn && diaDe(r.hechoEn) < desde) || canjes.some((c) => c.fecha < desde);
  const persona = (id?: string) => personas.find((p) => p.id === id);

  const porDia = new Map<string, typeof entradas>();
  for (const e of entradas) {
    const d = diaDe(e.instante);
    porDia.set(d, [...(porDia.get(d) ?? []), e]);
  }

  const pasadas = [...cronicas].sort((a, b) => b.semana.localeCompare(a.semana));

  return (
    <>
      {pasadas.length > 0 && (
        <section className="stack" style={{ gap: 6 }} aria-label="Crónicas">
          <div className="section-title">
            <h2 style={{ fontSize: '1.1rem' }}>Crónicas</h2>
          </div>
          {pasadas.map((c, n) => (
            <details key={c.id} className="casa-cronica-pasada" open={n === 0}>
              <summary>
                <strong>{c.titulo}</strong>
                <span className="tiny muted">
                  {' '}· semana del {dayNumber(c.semana)} {monthName(c.semana).slice(0, 3)}
                </span>
              </summary>
              {c.texto.split(/\n{2,}/).map((p, k) => (
                <p key={k} className="small">{p}</p>
              ))}
              {c.destacados &&
                Object.entries(c.destacados).map(([id, t]) => (
                  <p key={id} className="small casa-destacado" style={{ ['--autor' as string]: persona(id)?.color }}>
                    <Mini persona={persona(id)} size={20} /> {t}
                  </p>
                ))}
            </details>
          ))}
        </section>
      )}

      <section className="stack" style={{ gap: 10 }} aria-label="Actividad">
        <div className="section-title">
          <h2 style={{ fontSize: '1.1rem' }}>Actividad</h2>
          <span className="tiny muted">últimos {dias} días</span>
        </div>
        {entradas.length === 0 && <p className="empty">Aún no hay nada apuntado.</p>}
        {[...porDia].map(([dia, lista]) => {
          const puntosDia = (id: string) => lista.filter((e) => e.tipo === 'hecha' && e.quien === id).reduce((s, e) => s + (e.puntos ?? 0), 0);
          return (
            <div key={dia} className="casa-bitacora-dia">
              <div className="casa-bitacora-cabeza">
                <strong>{dia === hoy ? 'Hoy' : dia === addDays(hoy, -1) ? 'Ayer' : `${MAYUS(dayName(dia))} ${dayNumber(dia)}`}</strong>
                <span className="tiny muted">
                  {personas
                    .slice(0, 2)
                    .map((p) => `${p.name} ${puntosDia(p.id)}`)
                    .join(' · ')}{' '}
                  pts
                </span>
              </div>
              <ol className="casa-timeline">
                {lista.map((e) => {
                  const quien = persona(e.quien);
                  const borrado = borrando === e.clave ? borrarEntrada(e, registros) : null;
                  return (
                    <li key={e.clave} data-tipo={e.tipo} data-borrando={borrado ? true : undefined} style={{ ['--autor' as string]: quien?.color }}>
                      <span className="casa-hora">{horaDe(e.instante)}</span>
                      <Mini persona={quien} size={22} />
                      <span className="grow small">
                        {e.tipo === 'hecha' && (
                          <>
                            <strong>{quien?.name}</strong> · {e.texto}
                            {e.extra && <span className="chip casa-chip-extra">extra</span>}
                          </>
                        )}
                        {e.tipo === 'gracias' && (
                          <>
                            ❤ <strong>{quien?.name}</strong> dio las gracias a {persona(e.para)?.name} por «{e.texto}»
                          </>
                        )}
                        {e.tipo === 'noaplica' && (
                          <>
                            🚫 <strong>{quien?.name}</strong> marcó «{e.texto}» como no aplica
                          </>
                        )}
                        {e.tipo === 'canje' && (
                          <>
                            🎁 <strong>{quien?.name}</strong> canjeó «{e.texto}»
                          </>
                        )}
                      </span>
                      {e.puntos !== undefined && (
                        <span className="tiny casa-puntos">
                          {e.puntos > 0 ? '+' : '−'}
                          {Math.abs(e.puntos)}
                        </span>
                      )}
                      <button
                        type="button"
                        className="casa-borrar"
                        aria-label={`Borrar «${e.texto}» de la bitácora`}
                        aria-expanded={!!borrado}
                        onClick={() => setBorrando(borrado ? null : e.clave)}
                      >
                        <IconTrash size={15} />
                      </button>
                      {borrado && (
                        <div className="casa-borrar-confirma" role="group" aria-label="Confirmar borrado">
                          <span className="tiny grow">¿Lo borro? {borrado.aviso}</span>
                          <button type="button" className="btn btn-sm" onClick={() => setBorrando(null)}>
                            No
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              onBorrar(borrado);
                              setBorrando(null);
                            }}
                          >
                            Borrar
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
        {hayMas && (
          <button type="button" className="btn btn-sm" onClick={() => setDias((d) => d + VENTANA)}>
            Ver {VENTANA} días más
          </button>
        )}
      </section>
    </>
  );
}
