import { useState } from 'react';
import type { ColorProyecto, TipoProyecto } from '../../types.js';
import { COLORES_PROYECTO } from '../../types.js';
import { Sheet } from '../Sheet.js';
import { COLOR_POR_DEFECTO, COLOR_PROYECTO, NOMBRE_TIPO } from '../../lib/planes.js';
import { usePlanes } from '../../lib/planesStore.js';

const TIPOS: { id: TipoProyecto; texto: string; ayuda: string }[] = [
  { id: 'viaje', texto: 'Viaje', ayuda: 'Itinerario, maleta, reservas y presupuesto' },
  { id: 'casa', texto: 'Casa y decoración', ayuda: 'Qué comprar, medidas e inspiración' },
  { id: 'citas', texto: 'Citas y planes', ayuda: 'Ideas, sorteo y recuerdos' },
  { id: 'meta', texto: 'Meta de ahorro', ayuda: 'Objetivo, aportaciones y progreso' },
  { id: 'libre', texto: 'Otro', ayuda: 'Una lista de tareas con presupuesto' },
];

/** Alta de un plan: tipo, nombre y color. El resto se rellena dentro. */
export function NuevoPlan({ onCrear, onClose }: { onCrear: (id: string) => void; onClose: () => void }) {
  const { crearProyecto } = usePlanes();
  const [tipo, setTipo] = useState<TipoProyecto>('viaje');
  const [titulo, setTitulo] = useState('');
  const [color, setColor] = useState<ColorProyecto>(COLOR_POR_DEFECTO.viaje);
  const [tocadoColor, setTocadoColor] = useState(false);

  const elegirTipo = (t: TipoProyecto) => {
    setTipo(t);
    if (!tocadoColor) setColor(COLOR_POR_DEFECTO[t]);
  };

  const crear = () => {
    if (!titulo.trim()) return;
    const p = crearProyecto({ tipo, titulo: titulo.trim(), color });
    onCrear(p.id);
  };

  return (
    <Sheet
      title="Nuevo plan"
      onClose={onClose}
      footer={
        <button type="submit" form="nuevo-plan" className="btn btn-primary btn-lg grow" disabled={!titulo.trim()}>
          Crear plan
        </button>
      }
    >
      <form
        id="nuevo-plan"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          crear();
        }}
      >
        <div className="tipos" role="group" aria-label="Tipo de plan">
          {TIPOS.map((t) => (
            <button key={t.id} type="button" className="tipo-opcion" aria-pressed={tipo === t.id} onClick={() => elegirTipo(t.id)}>
              <strong>{t.texto}</strong>
              <span className="tiny muted">{t.ayuda}</span>
            </button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="plan-titulo">Nombre</label>
          <input
            id="plan-titulo"
            className="input"
            autoFocus
            maxLength={120}
            placeholder={
              tipo === 'viaje' ? 'Lisboa en diciembre' : tipo === 'casa' ? 'Renovar el salón' : tipo === 'meta' ? 'Vacaciones de verano' : tipo === 'citas' ? 'Citas de este año' : 'Mudanza'
            }
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
        </div>

        <div className="field">
          <label>Color</label>
          <div className="row">
            {COLORES_PROYECTO.map((c) => (
              <button
                key={c}
                type="button"
                className="color-punto"
                aria-label={`Color ${COLOR_PROYECTO[c].nombre}`}
                aria-pressed={color === c}
                style={{ background: COLOR_PROYECTO[c].fondo }}
                onClick={() => {
                  setColor(c);
                  setTocadoColor(true);
                }}
              />
            ))}
          </div>
        </div>
        <p className="tiny muted" style={{ margin: 0 }}>
          {NOMBRE_TIPO[tipo].etiqueta}: el resto (fechas, presupuesto, fotos…) se añade dentro.
        </p>
      </form>
    </Sheet>
  );
}
