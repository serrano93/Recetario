import { useState } from 'react';
import { useStore } from '../store.js';
import type { Gasto, PersonId } from '../types.js';
import { today } from '../lib/dates.js';
import { newId } from '../lib/validate.js';
import { conLapidas, sellar } from '../lib/merge.js';
import { formatearEuros, liquidacion, resumenGastos } from '../lib/gastos.js';
import { fechaCorta, historial, personaDe } from '../lib/historial.js';
import { GastoSheet } from '../components/GastoSheet.js';
import { IconPlus } from '../components/icons.js';

/**
 * Portada: quien debe a quien, apuntar un gasto y el historial. Las reglas del
 * dinero viven en `src/lib/gastos.ts` y tienen tests; esta vista solo las pinta.
 */
export function GastosView() {
  const { data, update, usuario } = useStore();
  /** null = cerrada; 'nuevo' = apuntando; un gasto = editandolo. */
  const [abierto, setAbierto] = useState<Gasto | 'nuevo' | null>(null);
  /** Meses que se han abierto o cerrado a mano. */
  const [desplegados, setDesplegados] = useState<Record<string, boolean>>({});

  const personas = data.people;
  const ids = personas.map((p) => p.id);
  const gastos = data.gastos ?? [];
  const porConfirmar = data.porConfirmar ?? [];
  const { deuda, aportes } = resumenGastos(gastos, ids);
  const puestos = personas.filter((p) => (aportes.porPersona[p.id] ?? 0) > 0);
  const { desdeCuentas, meses } = historial(gastos);

  const nombre = (id: PersonId) => personas.find((p) => p.id === id)?.name ?? id;

  const detalle = (g: Gasto) => {
    const quien = g.pagadoPor === 'conjunta' ? 'conjunta' : `pagó ${nombre(g.pagadoPor)}`;
    if (g.ajuste) return `${fechaCorta(g.fecha)} · ${quien} · cuentas hechas`;
    const para = g.imputadoA.length >= personas.length ? 'a medias' : `de ${g.imputadoA.map(nombre).join(' y ')}`;
    return `${fechaCorta(g.fecha)} · ${quien} · ${para}`;
  };

  const guardar = (g: Gasto) => {
    update((prev) => {
      const lista = prev.gastos ?? [];
      const sellado = sellar(g);
      return {
        ...prev,
        gastos: lista.some((x) => x.id === g.id)
          ? lista.map((x) => (x.id === g.id ? sellado : x))
          : [...lista, sellado],
        // Guardar un pendiente es confirmarlo.
        porConfirmar: prev.porConfirmar?.filter((x) => x.id !== g.id),
      };
    });
    setAbierto(null);
  };

  const borrar = (g: Gasto) => {
    if (!confirm(`¿Borrar "${g.concepto}" (${formatearEuros(g.cantidad)})?`)) return;
    update((prev) => ({
      ...prev,
      gastos: (prev.gastos ?? []).filter((x) => x.id !== g.id),
      porConfirmar: prev.porConfirmar?.filter((x) => x.id !== g.id),
      deleted: conLapidas(prev, [g.id]),
    }));
    setAbierto(null);
  };

  const hacerCuentas = () => {
    const ajuste = liquidacion(gastos, ids);
    if (!ajuste) return;
    const mensaje = `${nombre(ajuste.pagadoPor)} paga ${formatearEuros(ajuste.cantidad)} a ${nombre(ajuste.imputadoA[0])} y el balance vuelve a cero.\n\nSe apunta en el historial y se puede borrar luego si no hace falta.`;
    if (!confirm(mensaje)) return;
    update((prev) => ({
      ...prev,
      gastos: [...(prev.gastos ?? []), sellar({ ...ajuste, fecha: today(), id: newId('g') })],
    }));
  };

  const fila = (g: Gasto) => (
    <button key={g.id} type="button" className="list-item gasto" onClick={() => setAbierto(g)}>
      <span className="grow">
        <span className="gasto-concepto">{g.concepto}</span>
        <span className="tiny muted">{detalle(g)}</span>
      </span>
      <span className="gasto-importe">{formatearEuros(g.cantidad)}</span>
    </button>
  );

  return (
    <div className="view view-gastos">
      <div className="card balance">
        {deuda ? (
          <>
            <div className="muted">
              {nombre(deuda.deudor)} debe a {nombre(deuda.acreedor)}
            </div>
            <div className="balance-cifra">{formatearEuros(deuda.cantidad)}</div>
            <button type="button" className="btn btn-block" onClick={hacerCuentas}>
              Hacer cuentas
            </button>
          </>
        ) : (
          <div className="balance-cifra">Estáis en paz</div>
        )}
        {(puestos.length > 0 || aportes.conjunta > 0) && (
          <div className="row row-wrap aportes">
            {puestos.map((p) => (
              <span key={p.id} className="chip chip-person" style={{ ['--chip-color' as string]: p.color }}>
                <span className="dot" />
                {p.name} ha puesto {formatearEuros(aportes.porPersona[p.id])}
              </span>
            ))}
            {aportes.conjunta > 0 && (
              <span className="chip">De la conjunta {formatearEuros(aportes.conjunta)}</span>
            )}
          </div>
        )}
      </div>

      {porConfirmar.map((g) => (
        <div key={g.id} className="card por-confirmar">
          <div className="row">
            <span className="grow">
              <span className="gasto-concepto">{g.concepto}</span>
              <span className="tiny muted">Por confirmar · {detalle(g)}</span>
            </span>
            <span className="gasto-importe">{formatearEuros(g.cantidad)}</span>
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary btn-sm grow" onClick={() => guardar(g)}>
              Sí, apuntar
            </button>
            <button type="button" className="btn btn-sm grow" onClick={() => setAbierto(g)}>
              Cambiar
            </button>
          </div>
        </div>
      ))}

      {gastos.length === 0 && (
        <div className="card">
          <p className="empty">Nada apuntado todavía. Cada gasto de la casa que paguéis, aquí.</p>
        </div>
      )}

      {desdeCuentas && (
        <>
          <div className="section-title">Desde las últimas cuentas</div>
          {desdeCuentas.length > 0 ? (
            <div className="card list">{desdeCuentas.map(fila)}</div>
          ) : (
            <p className="small muted">Nada nuevo.</p>
          )}
        </>
      )}

      {meses.map((mes, i) => {
        // Sin cuentas hechas nunca, el mes mas reciente es lo que interesa.
        const abiertoPorDefecto = !desdeCuentas && i === 0;
        const visible = desplegados[mes.clave] ?? abiertoPorDefecto;
        return (
          <div key={mes.clave} className="stack">
            <button
              type="button"
              className="mes section-title"
              aria-expanded={visible}
              onClick={() => setDesplegados((d) => ({ ...d, [mes.clave]: !visible }))}
            >
              <span>
                {mes.titulo} · {mes.gastos.length}
              </span>
              <span aria-hidden="true">{visible ? '▴' : '▾'}</span>
            </button>
            {visible && <div className="card list">{mes.gastos.map(fila)}</div>}
          </div>
        );
      })}

      <div className="apuntar">
        <button type="button" className="btn btn-primary btn-block" onClick={() => setAbierto('nuevo')}>
          <IconPlus /> Apuntar gasto
        </button>
      </div>

      {abierto && (
        <GastoSheet
          gasto={abierto === 'nuevo' ? undefined : abierto}
          personas={personas}
          pagadorInicial={personaDe(usuario, personas) ?? 'conjunta'}
          onGuardar={guardar}
          onBorrar={borrar}
          onClose={() => setAbierto(null)}
        />
      )}
    </div>
  );
}
