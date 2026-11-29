import { useState } from 'react';
import type { EstadoProyecto } from '../../types.js';
import { COLORES_PROYECTO } from '../../types.js';
import { Sheet } from '../Sheet.js';
import { GastoSheet } from '../GastoSheet.js';
import { IconTrash } from '../icons.js';
import { Tablero } from './Tablero.js';
import { BloquesCasa, BloquesCitas, BloquesLibre, BloquesMeta, BloquesViaje } from './Bloques.js';
import { usePlanes } from '../../lib/planesStore.js';
import { COLOR_PROYECTO, gastadoEn, NOMBRE_TIPO, piezasDe } from '../../lib/planes.js';
import { useGuardarGasto } from '../../lib/gastosStore.js';
import { personaDe } from '../../lib/historial.js';
import { useStore } from '../../store.js';

const ESTADOS: { id: EstadoProyecto; texto: string }[] = [
  { id: 'idea', texto: 'Idea' },
  { id: 'en-marcha', texto: 'En marcha' },
  { id: 'hecho', texto: 'Hecho' },
];

/** Un plan por dentro: su cabecera, los bloques de su tipo y el tablero de inspiracion. */
export function PlanDetalle({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, editarProyecto, borrarProyecto } = usePlanes();
  const { usuario } = useStore();
  const guardarGasto = useGuardarGasto();
  const [gasto, setGasto] = useState(false);

  const proyecto = (data.proyectos ?? []).find((p) => p.id === id);
  if (!proyecto) return null;

  const piezas = piezasDe(data, id);
  const gastado = gastadoEn(data.gastos ?? [], id);
  const color = COLOR_PROYECTO[proyecto.color];
  const props = { proyecto, piezas, personas: data.people, gastado, onApuntarGasto: () => setGasto(true) };

  const conTablero = proyecto.tipo !== 'meta';

  return (
    <Sheet title={NOMBRE_TIPO[proyecto.tipo].etiqueta} onClose={onClose}>
      <div className="plan-cabecera" style={{ background: proyecto.portada ? undefined : color.fondo, color: color.texto }}>
        {proyecto.portada && <img src={proyecto.portada} alt="" />}
        <span className="plan-circulo" aria-hidden="true" />
        <input
          className="plan-titulo-input"
          aria-label="Nombre del plan"
          defaultValue={proyecto.titulo}
          maxLength={120}
          onBlur={(e) => {
            const t = e.target.value.trim();
            if (t && t !== proyecto.titulo) editarProyecto(id, { titulo: t });
            else e.target.value = proyecto.titulo;
          }}
        />
      </div>

      <div className="row row-wrap">
        {ESTADOS.map((e) => (
          <button key={e.id} type="button" className="chip chip-toggle" aria-pressed={proyecto.estado === e.id} onClick={() => editarProyecto(id, { estado: e.id })}>
            {e.texto}
          </button>
        ))}
        <span className="grow" />
        {COLORES_PROYECTO.map((c) => (
          <button
            key={c}
            type="button"
            className="color-punto"
            aria-label={`Color ${COLOR_PROYECTO[c].nombre}`}
            aria-pressed={proyecto.color === c}
            style={{ background: COLOR_PROYECTO[c].fondo }}
            onClick={() => editarProyecto(id, { color: c })}
          />
        ))}
      </div>

      {proyecto.tipo === 'viaje' && <BloquesViaje {...props} />}
      {proyecto.tipo === 'casa' && <BloquesCasa {...props} />}
      {proyecto.tipo === 'citas' && <BloquesCitas {...props} />}
      {proyecto.tipo === 'meta' && <BloquesMeta {...props} />}
      {proyecto.tipo === 'libre' && <BloquesLibre {...props} />}

      {conTablero && (
        <Tablero
          proyectoId={id}
          piezas={piezas}
          personas={data.people}
          titulo={proyecto.tipo === 'casa' ? 'Inspiración y referencias' : 'Inspiración'}
        />
      )}

      <div className="field">
        <label htmlFor="plan-notas">Notas</label>
        <textarea
          id="plan-notas"
          className="textarea"
          defaultValue={proyecto.notas ?? ''}
          maxLength={4000}
          onBlur={(e) => {
            const n = e.target.value.trim();
            if (n !== (proyecto.notas ?? '')) editarProyecto(id, { notas: n || undefined });
          }}
        />
      </div>

      <button
        type="button"
        className="btn btn-danger"
        onClick={() => {
          if (!confirm(`¿Borrar «${proyecto.titulo}» y todo lo que contiene? Los gastos apuntados se conservan.`)) return;
          borrarProyecto(id);
          onClose();
        }}
      >
        <IconTrash size={16} /> Borrar este plan
      </button>

      {gasto && (
        <GastoSheet
          personas={data.people}
          pagadorInicial={personaDe(usuario, data.people) ?? 'conjunta'}
          proyectos={(data.proyectos ?? []).filter((p) => p.estado !== 'hecho' || p.id === id)}
          proyectoInicial={id}
          onGuardar={(g) => {
            guardarGasto(g);
            setGasto(false);
          }}
          onBorrar={() => setGasto(false)}
          onClose={() => setGasto(false)}
        />
      )}
    </Sheet>
  );
}
