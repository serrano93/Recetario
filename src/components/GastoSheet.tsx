import { useState } from 'react';
import type { Gasto, Person, PersonId, Proyecto } from '../types.js';
import { today } from '../lib/dates.js';
import { formatearEuros, resumenGastos } from '../lib/gastos.js';
import { newId } from '../lib/validate.js';
import { IconTrash } from './icons.js';
import { Sheet } from './Sheet.js';

type Pagador = PersonId | 'conjunta';

/** Acepta "12,50" y "12.50"; devuelve euros redondeados al centimo, o null. */
function parseCantidad(texto: string): number | null {
  const n = Number(texto.trim().replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const redondeado = Math.round(n * 100) / 100;
  return redondeado > 0 ? redondeado : null;
}

function Opciones<T extends string>({
  etiqueta,
  opciones,
  valor,
  onChange,
}: {
  etiqueta: string;
  opciones: { id: T; texto: string }[];
  valor: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="field">
      <label>{etiqueta}</label>
      <div className="opciones" role="group" aria-label={etiqueta}>
        {opciones.map((o) => (
          <button
            key={o.id}
            type="button"
            className="chip chip-toggle"
            aria-pressed={valor === o.id}
            onClick={() => onChange(o.id)}
          >
            {o.texto}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Apuntar un gasto nuevo, o editar y borrar uno que ya existe. */
export function GastoSheet({
  gasto,
  personas,
  pagadorInicial,
  proyectos = [],
  proyectoInicial,
  onGuardar,
  onBorrar,
  onClose,
}: {
  /** El que se edita; sin el, es uno nuevo. */
  gasto?: Gasto;
  personas: Person[];
  pagadorInicial: Pagador;
  /** Planes a los que se puede apuntar el gasto (viajes, casa...). Sin ellos no sale el selector. */
  proyectos?: Proyecto[];
  /** Plan preseleccionado al apuntar desde dentro de uno. */
  proyectoInicial?: string;
  onGuardar: (g: Gasto) => void;
  onBorrar: (g: Gasto) => void;
  onClose: () => void;
}) {
  const ids = personas.map((p) => p.id);
  const [cantidad, setCantidad] = useState(gasto ? String(gasto.cantidad).replace('.', ',') : '');
  const [concepto, setConcepto] = useState(gasto?.concepto ?? '');
  const [fecha, setFecha] = useState(gasto?.fecha ?? today());
  const [pagador, setPagador] = useState<Pagador>(gasto?.pagadoPor ?? pagadorInicial);
  // 'todos' o el id de la unica persona a la que se imputa.
  const [de, setDe] = useState<string>(
    gasto && gasto.imputadoA.length === 1 ? gasto.imputadoA[0] : 'todos',
  );

  const [proyecto, setProyecto] = useState<string>(gasto?.proyecto ?? proyectoInicial ?? '');

  const importe = parseCantidad(cantidad);
  const nuevo: Gasto | null =
    importe && concepto.trim() && fecha
      ? {
          ...gasto,
          id: gasto?.id ?? '',
          fecha,
          concepto: concepto.trim(),
          cantidad: importe,
          pagadoPor: pagador,
          imputadoA: de === 'todos' ? ids : [de],
          proyecto: proyecto || undefined,
        }
      : null;

  const efecto = (() => {
    if (!nuevo) return null;
    const { deuda } = resumenGastos([nuevo], ids);
    if (!deuda) return 'Este gasto no cambia el balance';
    const nombre = (id: PersonId) => personas.find((p) => p.id === id)?.name ?? id;
    return `Por este gasto, ${nombre(deuda.deudor)} debe ${formatearEuros(deuda.cantidad)} a ${nombre(deuda.acreedor)}`;
  })();

  const guardar = () => {
    if (!nuevo) return;
    onGuardar({ ...nuevo, id: gasto?.id ?? newId('g') });
  };

  return (
    <Sheet
      title={gasto ? 'Editar gasto' : 'Nuevo gasto'}
      onClose={onClose}
      footer={
        <div className="row grow">
          {gasto && (
            <button type="button" className="btn btn-danger" onClick={() => onBorrar(gasto)}>
              <IconTrash size={16} /> Borrar
            </button>
          )}
          <button type="submit" form="gasto-form" className="btn btn-primary grow" disabled={!nuevo}>
            Guardar
          </button>
        </div>
      }
    >
      <form
        id="gasto-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <input
          className="importe"
          inputMode="decimal"
          placeholder="0,00"
          aria-label="Importe en euros"
          autoFocus={!gasto}
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
        />
        <input
          className="input"
          placeholder="Concepto: súper, cena fuera..."
          aria-label="Concepto"
          value={concepto}
          onChange={(e) => setConcepto(e.target.value)}
        />
        <Opciones
          etiqueta="¿Quién ha pagado?"
          opciones={[...personas.map((p) => ({ id: p.id, texto: p.name })), { id: 'conjunta', texto: 'Conjunta' }]}
          valor={pagador}
          onChange={setPagador}
        />
        <Opciones
          etiqueta="¿De quién es?"
          opciones={[{ id: 'todos', texto: 'Los dos' }, ...personas.map((p) => ({ id: p.id, texto: p.name }))]}
          valor={de}
          onChange={setDe}
        />
        <div className="field">
          <label htmlFor="gasto-fecha">Fecha</label>
          <input
            id="gasto-fecha"
            className="input"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </div>
        {proyectos.length > 0 && (
          <div className="field">
            <label htmlFor="gasto-plan">Plan (opcional)</label>
            <select id="gasto-plan" className="select" value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
              <option value="">Ninguno</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titulo}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="small muted efecto" aria-live="polite">
          {efecto}
        </p>
      </form>
    </Sheet>
  );
}
