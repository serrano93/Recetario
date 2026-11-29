import { useMemo, useState } from 'react';
import type { TipoProyecto } from '../types.js';
import { Cabecera } from '../components/Cabecera.js';
import { IconPlus } from '../components/icons.js';
import { NuevoPlan } from '../components/planes/NuevoPlan.js';
import { PlanDetalle } from '../components/planes/PlanDetalle.js';
import { useStore } from '../store.js';
import { addDays, dayName, dayNumber, monthName, today } from '../lib/dates.js';
import {
  agendaDelDia,
  COLOR_PROYECTO,
  diasConPlanes,
  NOMBRE_TIPO,
  ordenarProyectos,
  resumenProyecto,
  semanaDesde,
} from '../lib/planes.js';
import { Progreso } from '../components/planes/ui.js';

const FILTROS: { id: TipoProyecto | 'todo'; texto: string }[] = [
  { id: 'todo', texto: 'Todo' },
  { id: 'viaje', texto: 'Viajes' },
  { id: 'casa', texto: 'Casa' },
  { id: 'citas', texto: 'Citas' },
  { id: 'meta', texto: 'Metas' },
  { id: 'libre', texto: 'Otros' },
];

const MAYUS = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Los planes de los dos: una tira con la semana, los planes de ese dia y las tarjetas de cada plan. */
export function PlanesView() {
  const { data } = useStore();
  const hoy = today();
  const [dia, setDia] = useState(hoy);
  const [filtro, setFiltro] = useState<TipoProyecto | 'todo'>('todo');
  const [nuevo, setNuevo] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [verHechos, setVerHechos] = useState(false);

  const semana = useMemo(() => semanaDesde(hoy), [hoy]);
  const puntos = useMemo(() => diasConPlanes(data, semana), [data, semana]);
  const agenda = useMemo(() => agendaDelDia(data, dia), [data, dia]);

  const proyectos = ordenarProyectos(data.proyectos ?? []).filter((p) => filtro === 'todo' || p.tipo === filtro);
  const activos = proyectos.filter((p) => p.estado !== 'hecho');
  const hechos = proyectos.filter((p) => p.estado === 'hecho');

  const tarjeta = (id: string) => {
    const p = (data.proyectos ?? []).find((x) => x.id === id)!;
    const c = COLOR_PROYECTO[p.color];
    const r = resumenProyecto(p, data.piezas ?? [], data.gastos ?? []);
    return (
      <button key={p.id} type="button" className="plan-tarjeta" onClick={() => setAbierto(p.id)}>
        <span className="plan-portada" style={{ background: c.fondo, color: c.texto }}>
          {p.portada && <img src={p.portada} alt="" loading="lazy" />}
          <span className="plan-circulo" aria-hidden="true" />
          <span className="plan-tipo">{NOMBRE_TIPO[p.tipo].singular}</span>
        </span>
        <span className="plan-info">
          <strong>{p.titulo}</strong>
          <span className="tiny muted">{r.linea}</span>
          {r.progreso !== undefined && <Progreso fraccion={r.progreso} etiqueta={`Avance de ${p.titulo}`} />}
        </span>
      </button>
    );
  };

  return (
    <>
      <div className="bloque-oscuro">
      <Cabecera oscura titulo={<>Nuestros <em>planes</em></>}>
        <button type="button" className="btn-redondo" aria-label="Nuevo plan" onClick={() => setNuevo(true)}>
          <IconPlus size={20} />
        </button>
      </Cabecera>

      <div className="tira-semana" role="group" aria-label="Esta semana">
        {semana.map((f) => {
          const punto = puntos.get(f);
          return (
            <button key={f} type="button" className="tira-dia" aria-pressed={dia === f} aria-label={`${MAYUS(dayName(f))} ${dayNumber(f)}${punto ? ', con planes' : ''}`} onClick={() => setDia(f)}>
              <span className="tira-letra">{dayName(f, true).charAt(0).toUpperCase()}</span>
              <span className="tira-num">{dayNumber(f)}</span>
              <span className="tira-punto" style={{ background: punto ? (punto === 'evento' ? 'var(--salvia)' : COLOR_PROYECTO[punto].fondo === '#121212' ? '#ffffff' : COLOR_PROYECTO[punto].fondo) : 'transparent' }} />
            </button>
          );
        })}
      </div>
      </div>

      <div className="view">
        <section className="stack" aria-label="Agenda del día">
          <div className="section-title">
            <h2>{dia === hoy ? 'Hoy' : dia === addDays(hoy, 1) ? 'Mañana' : `${MAYUS(dayName(dia))} ${dayNumber(dia)}`}</h2>
            <span className="small muted">{agenda.length === 0 ? 'Nada' : `${agenda.length} ${agenda.length === 1 ? 'plan' : 'planes'}`} · {monthName(dia).slice(0, 3)}</span>
          </div>
          {agenda.length === 0 && <p className="empty plan-vacio">Día libre. ¿Un plan improvisado?</p>}
          {agenda.map((i) => {
            const c = i.color === 'evento' ? null : COLOR_PROYECTO[i.color];
            return (
              <button
                key={i.clave}
                type="button"
                className="agenda-item"
                onClick={() => i.proyectoId && setAbierto(i.proyectoId)}
                disabled={!i.proyectoId}
              >
                <span className="agenda-hora">{i.hora ?? '·'}</span>
                <span className="agenda-tarjeta" style={c ? { background: c.fondo, color: c.texto } : undefined}>
                  <strong>{i.titulo}</strong>
                  {i.detalle && <span className="tiny">{i.detalle}</span>}
                </span>
              </button>
            );
          })}
        </section>

        <div className="chip-grid" role="group" aria-label="Filtrar planes" style={{ maxHeight: 'none' }}>
          {FILTROS.map((f) => (
            <button key={f.id} type="button" className="chip chip-toggle" aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
              {f.texto}
            </button>
          ))}
        </div>

        {(data.proyectos ?? []).length === 0 ? (
          <div className="card plan-bienvenida">
            <h2 className="display" style={{ fontSize: '1.7rem' }}>
              ¿Qué <em>soñáis</em> hacer?
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Un viaje, renovar la casa, una lista de citas o un ahorro para algo grande. Cada plan tiene sus propias
              herramientas.
            </p>
            <button type="button" className="btn btn-accent btn-lg" onClick={() => setNuevo(true)}>
              <IconPlus size={18} /> Crear el primer plan
            </button>
          </div>
        ) : (
          <>
            {activos.length === 0 && <p className="empty plan-vacio">No hay planes de este tipo.</p>}
            <div className="plan-rejilla">{activos.map((p) => tarjeta(p.id))}</div>
            {hechos.length > 0 && (
              <>
                <button type="button" className="mes section-title" aria-expanded={verHechos} onClick={() => setVerHechos((v) => !v)}>
                  <h2>Recuerdos · {hechos.length}</h2>
                  <span aria-hidden="true">{verHechos ? '▴' : '▾'}</span>
                </button>
                {verHechos && <div className="plan-rejilla">{hechos.map((p) => tarjeta(p.id))}</div>}
              </>
            )}
          </>
        )}
      </div>

      {nuevo && (
        <NuevoPlan
          onCrear={(id) => {
            setNuevo(false);
            setAbierto(id);
          }}
          onClose={() => setNuevo(false)}
        />
      )}
      {abierto && <PlanDetalle id={abierto} onClose={() => setAbierto(null)} />}
    </>
  );
}
