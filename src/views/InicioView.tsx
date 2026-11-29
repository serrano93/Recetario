import { useMemo, useState } from 'react';
import { useStore } from '../store.js';
import { useNav } from '../nav.js';
import { Cabecera } from '../components/Cabecera.js';
import { GastoSheet } from '../components/GastoSheet.js';
import { IconChevron, IconList, IconPlus } from '../components/icons.js';
import { addDays, dayName, dayNumber, monthName, rangeFrom, today } from '../lib/dates.js';
import { buildShoppingList } from '../lib/ingredients.js';
import { formatearEuros, resumenGastos } from '../lib/gastos.js';
import { personaDe } from '../lib/historial.js';
import { useGuardarGasto } from '../lib/gastosStore.js';
import { diasHasta, etiquetaComida, proximasComidas } from '../lib/inicio.js';
import { proximoPlan } from '../lib/planes.js';

/** Bloques de color que hacen de "foto" en las tarjetas de la semana. */
const BLOQUES = ['var(--arcilla)', 'var(--salvia)', 'var(--ink)'] as const;

const MAYUS = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Portada: lo que toca hoy, lo que viene y un atajo para apuntar un gasto sin
 * cambiar de pantalla.
 */
export function InicioView() {
  const { data, usuario } = useStore();
  const { irA, abrirAsistente } = useNav();
  const guardarGasto = useGuardarGasto();
  const [apuntando, setApuntando] = useState(false);

  const hoy = today();
  const recetas = useMemo(() => new Map(data.recipes.map((r) => [r.id, r])), [data.recipes]);
  const nombreDe = (id: string) => data.people.find((p) => p.id === id)?.name ?? id;

  const proximas = useMemo(() => proximasComidas(data, hoy), [data, hoy]);
  const [siguiente, ...resto] = proximas;
  const semana = resto.filter((e) => e.date <= addDays(hoy, 7)).slice(0, 8);
  const proximo = useMemo(() => proximoPlan(data, hoy), [data, hoy]);

  const ids = data.people.map((p) => p.id);
  const { deuda } = resumenGastos(data.gastos ?? [], ids);

  const pendientes = useMemo(() => {
    const lineas = buildShoppingList(data, rangeFrom(hoy, 7));
    const comprados = new Set(data.compradosIds);
    return lineas.filter((l) => !comprados.has(l.key)).length;
  }, [data, hoy]);

  const titulo = (id: string | undefined, texto: string | undefined) =>
    (id && recetas.get(id)?.name) || texto || 'Comida sin nombre';

  const paraQuien = (personas: string[]) =>
    personas.length >= data.people.length || personas.length === 0
      ? 'Para los dos'
      : `Solo ${personas.map(nombreDe).join(' y ')}`;

  const nombres = data.people.map((p) => p.name).join(' y ');
  const dia = (iso: string) => `${dayName(iso)} ${dayNumber(iso)}`;

  return (
    <>
      <Cabecera
        fecha={`${MAYUS(dayName(hoy))}, ${dayNumber(hoy)} ${monthName(hoy).slice(0, 3)}`}
        titulo={
          <>
            Hola, <em>{nombres || 'bienvenidos'}</em>
          </>
        }
      />

      <div className="view inicio">
        {/* Atajo de gastos: el balance y un boton para apuntar al momento. */}
        <div className="card atajo-gasto">
          <button type="button" className="atajo-balance" onClick={() => irA('gastos')}>
            <span className="eyebrow">Cuentas</span>
            <span className="atajo-texto">
              {deuda
                ? `${nombreDe(deuda.deudor)} debe ${formatearEuros(deuda.cantidad)} a ${nombreDe(deuda.acreedor)}`
                : 'Estáis en paz'}
            </span>
          </button>
          <button type="button" className="btn btn-accent" onClick={() => setApuntando(true)}>
            <IconPlus size={18} /> Gasto
          </button>
        </div>

        {siguiente ? (
          <button type="button" className="hero" onClick={() => irA('cocina', 'semana')}>
            <span className="hero-circulo hero-circulo-grande" aria-hidden="true" />
            <span className="hero-circulo hero-circulo-pequeno" aria-hidden="true" />
            <span className="hero-etiqueta">{etiquetaComida(siguiente, hoy, dia)}</span>
            <span className="hero-titulo">{titulo(siguiente.recipeId, siguiente.text)}</span>
            <span className="hero-chips">
              {siguiente.recipeId && recetas.get(siguiente.recipeId)?.minutes ? (
                <span className="hero-chip hero-chip-claro">
                  {recetas.get(siguiente.recipeId)!.minutes} min
                </span>
              ) : null}
              <span className="hero-chip">{paraQuien(siguiente.people)}</span>
            </span>
          </button>
        ) : (
          <button type="button" className="hero" onClick={abrirAsistente}>
            <span className="hero-circulo hero-circulo-grande" aria-hidden="true" />
            <span className="hero-circulo hero-circulo-pequeno" aria-hidden="true" />
            <span className="hero-etiqueta">Sin menú</span>
            <span className="hero-titulo">¿Qué comemos esta semana?</span>
            <span className="hero-chips">
              <span className="hero-chip hero-chip-claro">Planificar con IA</span>
            </span>
          </button>
        )}

        {semana.length > 0 && (
          <section className="stack" aria-label="Para esta semana">
            <div className="section-title">
              <h2>Para esta semana</h2>
              <button type="button" className="enlace" onClick={() => irA('cocina', 'semana')}>
                Ver menú
              </button>
            </div>
            <div className="h-scroll">
              {semana.map((e, i) => {
                const receta = e.recipeId ? recetas.get(e.recipeId) : undefined;
                const bloque = BLOQUES[i % BLOQUES.length];
                return (
                  <button
                    key={e.id}
                    type="button"
                    className="dia-card"
                    onClick={() => irA('cocina', 'semana')}
                  >
                    <span className="dia-bloque" style={{ background: bloque }}>
                      <span className="dia-circulo" aria-hidden="true" />
                      <span className="dia-tag">
                        {e.date === hoy ? 'Hoy' : MAYUS(dayName(e.date, true))}
                      </span>
                    </span>
                    <span className="dia-nombre">{titulo(e.recipeId, e.text)}</span>
                    <span className="tiny muted">
                      {[receta?.minutes ? `${receta.minutes} min` : null, e.slot].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {proximo && (
          <button type="button" className="card proximo" onClick={() => irA('planes')}>
            <span className="proximo-fecha">
              <span>{dayName(proximo.fecha, true).toUpperCase()}</span>
              <strong>{dayNumber(proximo.fecha)}</strong>
            </span>
            <span className="grow">
              <span className="eyebrow proximo-etiqueta">
                {diasHasta(proximo.fecha, hoy) > 1
                  ? `Próximo plan · en ${diasHasta(proximo.fecha, hoy)} días`
                  : diasHasta(proximo.fecha, hoy) === 1
                    ? 'Próximo plan · mañana'
                    : 'Plan de hoy'}
              </span>
              <span className="proximo-titulo">{proximo.item.titulo}</span>
            </span>
            <IconChevron />
          </button>
        )}

        <button type="button" className="card proximo" onClick={() => irA('cocina', 'compra')}>
          <span className="proximo-icono">
            <IconList />
          </span>
          <span className="grow">
            <span className="eyebrow proximo-etiqueta">Lista de la compra</span>
            <span className="proximo-titulo">
              {pendientes === 0 ? 'Todo comprado' : `${pendientes} ${pendientes === 1 ? 'cosa' : 'cosas'} pendientes`}
            </span>
          </span>
          <IconChevron />
        </button>
      </div>

      {apuntando && (
        <GastoSheet
          personas={data.people}
          pagadorInicial={personaDe(usuario, data.people) ?? 'conjunta'}
          proyectos={(data.proyectos ?? []).filter((p) => p.estado !== 'hecho')}
          onGuardar={(g) => {
            guardarGasto(g);
            setApuntando(false);
          }}
          onBorrar={() => setApuntando(false)}
          onClose={() => setApuntando(false)}
        />
      )}
    </>
  );
}
