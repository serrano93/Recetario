import { useMemo, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { useStore } from '../store.js';
import { useNav } from '../nav.js';
import type { Recipe, Slot } from '../types.js';
import { Sheet } from './Sheet.js';
import { IconClose, IconSparkle } from './icons.js';
import { dayName, dayNumber, monthName, today } from '../lib/dates.js';
import { conLapidas, sellar } from '../lib/merge.js';
import { dinersFor } from '../lib/plan.js';
import { pushSnapshot } from '../lib/snapshots.js';
import { newId } from '../lib/validate.js';
import { enParalelo, pedirDetalle, pedirEsbozo } from '../lib/menuCliente.js';
import {
  huecosDelPlan,
  inicioSugerido,
  kcalDeReceta,
  racionesPorPersona,
  REPARTO_SLOT,
} from '../lib/menuIA.js';
import type { Hueco, PersonaMenu, PlatoEsbozo } from '../lib/menuIA.js';

type Paso = 'dias' | 'objetivos' | 'ingredientes' | 'propuesta';

const PASOS: { id: Paso; texto: string }[] = [
  { id: 'dias', texto: 'Días' },
  { id: 'objetivos', texto: 'Objetivos' },
  { id: 'ingredientes', texto: 'Ingredientes' },
  { id: 'propuesta', texto: 'Menú' },
];

const ESTILOS = ['Rápido', 'Batch cooking', 'Tupper', 'Vegetariano', 'Ligero', 'Alto en proteína', 'Sin horno'];
const TIEMPOS: { min: number | null; texto: string }[] = [
  { min: 20, texto: '20 min' },
  { min: 30, texto: '30 min' },
  { min: 45, texto: '45 min' },
  { min: 60, texto: '1 h' },
  { min: null, texto: 'Sin límite' },
];

const ORDEN_SLOT: Record<Slot, number> = { comida: 0, cena: 1 };
const porHueco = (a: Hueco, b: Hueco) => a.fecha.localeCompare(b.fecha) || ORDEN_SLOT[a.slot] - ORDEN_SLOT[b.slot];
const clave = (h: Hueco) => `${h.fecha}|${h.slot}`;
const MAYUS = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const etiquetaDia = (iso: string) => `${MAYUS(dayName(iso))} ${dayNumber(iso)} ${monthName(iso).slice(0, 3)}`;
const numero = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
};

interface ObjetivoForm {
  kcal: string;
  prot: string;
  hc: string;
  grasa: string;
}

interface Plato extends PlatoEsbozo {
  fijo?: boolean;
  cargando?: boolean;
}

/** Campo de chips: se escribe, Enter y queda como etiqueta. */
function Chips({
  id,
  etiqueta,
  ayuda,
  valores,
  onChange,
  placeholder,
}: {
  id: string;
  etiqueta: string;
  ayuda: string;
  valores: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
}) {
  const [texto, setTexto] = useState('');

  const añadir = () => {
    const nuevos = texto
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t && !valores.some((v) => v.toLowerCase() === t.toLowerCase()));
    if (nuevos.length) onChange([...valores, ...nuevos]);
    setTexto('');
  };

  const alTeclear = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      añadir();
    } else if (e.key === 'Backspace' && !texto && valores.length) {
      onChange(valores.slice(0, -1));
    }
  };

  return (
    <div className="field">
      <label htmlFor={id}>{etiqueta}</label>
      <p className="tiny muted" style={{ margin: 0 }}>
        {ayuda}
      </p>
      <div className="chips-campo">
        {valores.map((v) => (
          <span key={v} className="chip chip-arcilla">
            {v}
            <button
              type="button"
              className="chip-quitar"
              aria-label={`Quitar ${v}`}
              onClick={() => onChange(valores.filter((x) => x !== v))}
            >
              <IconClose size={12} />
            </button>
          </span>
        ))}
        <input
          id={id}
          className="chips-input"
          value={texto}
          placeholder={valores.length ? '' : placeholder}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={alTeclear}
          onBlur={añadir}
          autoComplete="off"
          autoCapitalize="none"
        />
      </div>
    </div>
  );
}

/**
 * Asistente de menus. Cuatro pasos cortos (dias, objetivos, ingredientes y
 * revision del menu) y un ultimo trabajo en segundo plano: escribir la receta
 * de cada plato nuevo y colocarlo en el calendario con la racion de cada uno.
 */
export function MenuAsistente({ onClose }: { onClose: () => void }) {
  const { data, update, usuario } = useStore();
  const { irA } = useNav();
  const hoy = today();

  const [paso, setPaso] = useState<Paso>('dias');

  // Paso 1: dias.
  const [dias, setDias] = useState(5);
  const [inicioOp, setInicioOp] = useState<'hoy' | 'manana' | 'lunes'>('manana');
  const [slots, setSlots] = useState<Slot[]>(['comida', 'cena']);
  const [sustituir, setSustituir] = useState(false);

  // Paso 2: objetivos.
  const [obj, setObj] = useState<Record<string, ObjetivoForm>>(() =>
    Object.fromEntries(
      data.people.map((p) => [
        p.id,
        {
          kcal: p.objetivos?.kcal?.toString() ?? '',
          prot: p.objetivos?.prot?.toString() ?? '',
          hc: p.objetivos?.hc?.toString() ?? '',
          grasa: p.objetivos?.grasa?.toString() ?? '',
        },
      ]),
    ),
  );
  const [guardarHabitual, setGuardarHabitual] = useState(true);

  // Paso 3: ingredientes y estilo.
  const [estrella, setEstrella] = useState<string[]>([]);
  const [gastar, setGastar] = useState<string[]>([]);
  const [evitar, setEvitar] = useState<string[]>([]);
  const [minutos, setMinutos] = useState<number | null>(45);
  const [estilo, setEstilo] = useState<string[]>([]);
  const [usarConocidas, setUsarConocidas] = useState(true);
  const [notas, setNotas] = useState('');

  // Paso 4: propuesta.
  const [platos, setPlatos] = useState<Plato[]>([]);
  const [pidiendo, setPidiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);

  // Guardado.
  const [guardando, setGuardando] = useState<{ hechos: number; total: number } | null>(null);
  const [resultado, setResultado] = useState<{ platos: number; recetas: number; sinReceta: number } | null>(null);

  const inicio = inicioSugerido(hoy, inicioOp);
  const plan = useMemo(() => huecosDelPlan(data, inicio, dias, slots), [data, inicio, dias, slots]);
  const huecos = useMemo(
    () => (sustituir ? [...plan.libres, ...plan.ocupados] : plan.libres).sort(porHueco),
    [plan, sustituir],
  );

  const personas = useMemo<PersonaMenu[]>(
    () =>
      data.people.map((p) => {
        const f = obj[p.id];
        const kcal = f ? numero(f.kcal) : undefined;
        return {
          id: p.id,
          name: p.name,
          objetivos: kcal
            ? { kcal, prot: numero(f.prot), hc: numero(f.hc), grasa: numero(f.grasa) }
            : undefined,
        };
      }),
    [data.people, obj],
  );
  const hayObjetivos = personas.some((p) => p.objetivos);

  const conocidas = useMemo(() => {
    if (!usarConocidas) return [];
    const nota = (r: Recipe) => {
      const v = Object.values(r.ratings ?? {}).filter((x) => x > 0);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    };
    return [...data.recipes]
      .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || nota(b) - nota(a))
      .slice(0, 40)
      .map((r) => ({ id: r.id, name: r.name }));
  }, [data.recipes, usarConocidas]);

  const alternar = <T,>(lista: T[], x: T) => (lista.includes(x) ? lista.filter((y) => y !== x) : [...lista, x]);

  /** Pide platos para unos huecos. `fijos` son los que no se tocan y se evitan. */
  const generar = async (para: Hueco[], fijos: Plato[]) => {
    setPidiendo(true);
    setError(null);
    try {
      const evitarRepetir = fijos.map((p) => p.nombre);
      const r = await pedirEsbozo({
        huecos: para,
        personas,
        estrella,
        gastar,
        evitar,
        minutosMax: minutos ?? undefined,
        estilo,
        conocidas,
        notas:
          [notas.trim(), evitarRepetir.length ? `Ya tengo estos platos, no los repitas: ${evitarRepetir.join(', ')}.` : '']
            .filter(Boolean)
            .join(' ') || undefined,
      });
      setAvisos(r.avisos);
      const nuevos = r.platos.map((p): Plato => ({ ...p }));
      setPlatos(
        [...fijos, ...nuevos].sort((a, b) => porHueco(a, b)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPidiendo(false);
    }
  };

  const irAPropuesta = () => {
    setPaso('propuesta');
    if (platos.length === 0) void generar(huecos, []);
  };

  const regenerarTodo = () => {
    const fijos = platos.filter((p) => p.fijo);
    const fijosClaves = new Set(fijos.map(clave));
    void generar(
      huecos.filter((h) => !fijosClaves.has(clave(h))),
      fijos,
    );
  };

  const otro = async (p: Plato) => {
    const resto = platos.filter((x) => x !== p);
    setPlatos(platos.map((x) => (x === p ? { ...x, cargando: true } : x)));
    try {
      const r = await pedirEsbozo({
        huecos: [{ fecha: p.fecha, slot: p.slot }],
        personas,
        estrella,
        gastar,
        evitar,
        minutosMax: minutos ?? undefined,
        estilo,
        conocidas,
        notas: `No repitas ninguno de estos platos: ${[p.nombre, ...resto.map((x) => x.nombre)].join(', ')}.`,
      });
      const nuevo = r.platos[0];
      setPlatos((actual) => actual.map((x) => (x === p ? (nuevo ? { ...nuevo } : { ...x, cargando: false }) : x)));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPlatos((actual) => actual.map((x) => (x === p ? { ...x, cargando: false } : x)));
    }
  };

  /** Calorias por persona en un dia, segun lo que se propone. */
  const kcalDia = (fecha: string) => {
    const delDia = platos.filter((p) => p.fecha === fecha);
    return personas.map((pe) => {
      const total = delDia.reduce((t, pl) => {
        if (!dinersFor(data, pl.fecha, pl.slot).includes(pe.id)) return t;
        const kcal = pl.recetaId ? kcalDeReceta(data.recipes.find((r) => r.id === pl.recetaId)!) ?? pl.kcalAprox : pl.kcalAprox;
        const racion = racionesPorPersona([pe], pl.slot, kcal)[pe.id] ?? 1;
        return t + (kcal ?? 0) * racion;
      }, 0);
      // Con comida y cena solo se cubre una parte del dia: la meta es esa parte.
      const parte = delDia.reduce((t, pl) => t + REPARTO_SLOT[pl.slot], 0);
      return { persona: pe, total: Math.round(total), meta: Math.round((pe.objetivos?.kcal ?? 0) * parte) };
    });
  };

  const guardar = async () => {
    const nuevosPlatos = platos.filter((p) => !p.recetaId);
    setGuardando({ hechos: 0, total: nuevosPlatos.length });

    const recetasPedidas = await enParalelo(
      nuevosPlatos,
      4,
      (p) =>
        pedirDetalle({
          plato: { nombre: p.nombre, resumen: p.resumen },
          slot: p.slot,
          comensales: Math.max(1, dinersFor(data, p.fecha, p.slot).length),
          usar: [...gastar, ...estrella],
          evitar,
          minutosMax: minutos ?? undefined,
        }),
      (hechos) => setGuardando({ hechos, total: nuevosPlatos.length }),
    );

    const recetaDe = new Map<Plato, Recipe>();
    nuevosPlatos.forEach((p, i) => {
      const r = recetasPedidas[i];
      if (r.status === 'fulfilled') {
        recetaDe.set(p, {
          ...r.value,
          id: newId('r'),
          tags: [...new Set([...r.value.tags, 'ia'])],
          fits: [p.slot],
        });
      }
    });

    const recetas = [...recetaDe.values()];
    const entradas = platos.map((p) => {
      const diners = dinersFor(data, p.fecha, p.slot);
      const receta = recetaDe.get(p) ?? data.recipes.find((r) => r.id === p.recetaId);
      const kcal = (receta ? kcalDeReceta(receta) : undefined) ?? p.kcalAprox;
      const raciones = hayObjetivos
        ? racionesPorPersona(personas.filter((x) => diners.includes(x.id)), p.slot, kcal)
        : undefined;
      return {
        id: newId('e'),
        date: p.fecha,
        slot: p.slot,
        people: diners,
        recipeId: receta?.id,
        // Si la receta no se pudo escribir, el plato entra igualmente con su nombre.
        text: receta ? undefined : p.nombre,
        raciones,
      };
    });

    const quitar = new Set(
      sustituir
        ? data.plan
            .filter((e) => plan.ocupados.some((h) => h.fecha === e.date && h.slot === e.slot))
            .map((e) => e.id)
        : [],
    );

    pushSnapshot(data, 'antes de planificar con IA');
    update((prev) => ({
      ...prev,
      recipes: [...prev.recipes, ...recetas.map((r) => sellar(r))],
      plan: [...prev.plan.filter((e) => !quitar.has(e.id)), ...entradas.map((e) => sellar(e))],
      deleted: quitar.size ? conLapidas(prev, [...quitar]) : prev.deleted,
      people: guardarHabitual
        ? prev.people.map((p) => {
            const o = personas.find((x) => x.id === p.id)?.objetivos;
            return o ? { ...p, objetivos: o } : p;
          })
        : prev.people,
    }));

    setGuardando(null);
    setResultado({
      platos: entradas.length,
      recetas: recetas.length,
      sinReceta: nuevosPlatos.length - recetas.length,
    });
  };

  /* --- Pantalla final ---------------------------------------------------- */

  if (resultado) {
    return (
      <Sheet
        title="Menú listo"
        onClose={onClose}
        footer={
          <div className="row grow">
            <button
              type="button"
              className="btn grow"
              onClick={() => {
                irA('cocina', 'compra');
                onClose();
              }}
            >
              Ver la compra
            </button>
            <button
              type="button"
              className="btn btn-primary grow"
              onClick={() => {
                irA('cocina', 'semana');
                onClose();
              }}
            >
              Ver la semana
            </button>
          </div>
        }
      >
        <div className="stack">
          <h3 className="display" style={{ fontSize: '1.8rem' }}>
            {resultado.platos} {resultado.platos === 1 ? 'plato' : 'platos'} <em>planificados</em>
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            {resultado.recetas > 0
              ? `Se han añadido ${resultado.recetas} ${resultado.recetas === 1 ? 'receta nueva' : 'recetas nuevas'} al recetario. `
              : ''}
            La lista de la compra ya cuenta las raciones de cada uno.
          </p>
          {resultado.sinReceta > 0 && (
            <div className="banner banner-error">
              {resultado.sinReceta} {resultado.sinReceta === 1 ? 'plato' : 'platos'} se{' '}
              {resultado.sinReceta === 1 ? 'ha guardado' : 'han guardado'} solo con el nombre porque la IA no pudo
              escribir la receta. Se pueden completar a mano desde Comidas.
            </div>
          )}
          <p className="tiny muted" style={{ margin: 0 }}>
            Si no te convence, en Ajustes → Copia de seguridad puedes deshacerlo.
          </p>
        </div>
      </Sheet>
    );
  }

  /* --- Pasos ------------------------------------------------------------- */

  const indice = PASOS.findIndex((p) => p.id === paso);
  const atras = () => (indice > 0 ? setPaso(PASOS[indice - 1].id) : onClose());
  const puedeSeguir =
    paso === 'dias' ? huecos.length > 0 : paso === 'propuesta' ? platos.length > 0 && !pidiendo : true;

  const siguiente = () => {
    if (paso === 'dias') setPaso('objetivos');
    else if (paso === 'objetivos') setPaso('ingredientes');
    else if (paso === 'ingredientes') irAPropuesta();
    else void guardar();
  };

  const diasConPlatos = [...new Set(platos.map((p) => p.fecha))];

  return (
    <Sheet
      title="Planificar menú"
      onClose={guardando ? () => {} : onClose}
      footer={
        <div className="row grow">
          <button type="button" className="btn" onClick={atras} disabled={!!guardando}>
            {indice === 0 ? 'Cancelar' : 'Atrás'}
          </button>
          <button
            type="button"
            className="btn btn-primary grow"
            onClick={siguiente}
            disabled={!puedeSeguir || !!guardando || (paso === 'propuesta' && !usuario)}
          >
            {guardando
              ? `Escribiendo recetas ${guardando.hechos}/${guardando.total}…`
              : paso === 'propuesta'
                ? `Guardar ${platos.length} platos`
                : paso === 'ingredientes'
                  ? 'Proponer menú'
                  : 'Siguiente'}
          </button>
        </div>
      }
    >
      <ol className="pasos" aria-label="Pasos">
        {PASOS.map((p, i) => (
          <li key={p.id} className={i === indice ? 'paso-actual' : i < indice ? 'paso-hecho' : ''}>
            <span className="paso-num">{i + 1}</span>
            <span className="paso-texto">{p.texto}</span>
          </li>
        ))}
      </ol>

      {!usuario && (
        <div className="banner banner-error">
          El asistente necesita que inicies sesión: la IA se consulta desde el servidor.
        </div>
      )}

      {paso === 'dias' && (
        <div className="stack" style={{ gap: 18 }}>
          <h3 className="display" style={{ fontSize: '1.7rem' }}>
            ¿Cuántos <em>días</em> planeamos?
          </h3>

          <div className="chip-grid" role="group" aria-label="Número de días" style={{ maxHeight: 'none' }}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <button
                key={n}
                type="button"
                className="chip chip-toggle chip-num"
                aria-pressed={dias === n}
                onClick={() => setDias(n)}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="field">
            <label>Empezando</label>
            <div className="segmented">
              {(
                [
                  ['hoy', 'Hoy'],
                  ['manana', 'Mañana'],
                  ['lunes', 'El lunes'],
                ] as const
              ).map(([id, texto]) => (
                <button key={id} type="button" aria-pressed={inicioOp === id} onClick={() => setInicioOp(id)}>
                  {texto}
                </button>
              ))}
            </div>
            <span className="tiny muted">Desde el {etiquetaDia(inicio)}.</span>
          </div>

          <div className="field">
            <label>Qué planificar</label>
            <div className="row">
              {(
                [
                  ['comida', 'Comidas'],
                  ['cena', 'Cenas'],
                ] as const
              ).map(([id, texto]) => (
                <button
                  key={id}
                  type="button"
                  className="chip chip-toggle"
                  aria-pressed={slots.includes(id)}
                  onClick={() => {
                    const siguiente = alternar(slots, id);
                    if (siguiente.length) setSlots(siguiente);
                  }}
                >
                  {texto}
                </button>
              ))}
            </div>
          </div>

          <div className="card resumen-huecos">
            <strong>
              {huecos.length} {huecos.length === 1 ? 'hueco' : 'huecos'} por planificar
            </strong>
            <span className="tiny muted">
              {plan.ocupados.length > 0 &&
                `${plan.ocupados.length} ya ${plan.ocupados.length === 1 ? 'tiene' : 'tienen'} algo. `}
              {plan.bloqueados.length > 0 &&
                `${plan.bloqueados.length} sin cocinar en casa (viajes o comidas fuera).`}
              {plan.ocupados.length === 0 && plan.bloqueados.length === 0 && 'Todo libre.'}
            </span>
            {plan.ocupados.length > 0 && (
              <label className="row small" style={{ marginTop: 6 }}>
                <input type="checkbox" checked={sustituir} onChange={(e) => setSustituir(e.target.checked)} />
                <span>Sustituir lo que ya hay planificado</span>
              </label>
            )}
          </div>
        </div>
      )}

      {paso === 'objetivos' && (
        <div className="stack" style={{ gap: 16 }}>
          <h3 className="display" style={{ fontSize: '1.7rem' }}>
            ¿Qué quiere comer <em>cada uno</em>?
          </h3>
          <p className="small muted" style={{ margin: 0 }}>
            Calorías y macros de un día. Con esto la IA ajusta el menú y la ración de cada uno. Déjalo en
            blanco si no quieres contar.
          </p>

          {data.people.map((p) => {
            const f = obj[p.id];
            const poner = (campo: keyof ObjetivoForm) => (e: ChangeEvent<HTMLInputElement>) =>
              setObj((o) => ({ ...o, [p.id]: { ...o[p.id], [campo]: e.target.value } }));
            return (
              <div key={p.id} className="card persona-obj">
                <div className="row">
                  <span className="dot" style={{ ['--chip-color' as string]: p.color }} />
                  <strong>{p.name}</strong>
                </div>
                <div className="field">
                  <label htmlFor={`kcal-${p.id}`}>Calorías al día</label>
                  <input
                    id={`kcal-${p.id}`}
                    className="input"
                    inputMode="numeric"
                    placeholder="2000"
                    value={f.kcal}
                    onChange={poner('kcal')}
                  />
                </div>
                <div className="grid-3">
                  {(
                    [
                      ['prot', 'Proteína (g)'],
                      ['hc', 'Hidratos (g)'],
                      ['grasa', 'Grasa (g)'],
                    ] as const
                  ).map(([campo, texto]) => (
                    <div key={campo} className="field">
                      <label htmlFor={`${campo}-${p.id}`}>{texto}</label>
                      <input
                        id={`${campo}-${p.id}`}
                        className="input"
                        inputMode="numeric"
                        placeholder="opcional"
                        value={f[campo]}
                        onChange={poner(campo)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <label className="row small">
            <input type="checkbox" checked={guardarHabitual} onChange={(e) => setGuardarHabitual(e.target.checked)} />
            <span>Guardar como mis objetivos habituales</span>
          </label>
        </div>
      )}

      {paso === 'ingredientes' && (
        <div className="stack" style={{ gap: 18 }}>
          <h3 className="display" style={{ fontSize: '1.7rem' }}>
            ¿Qué hay que <em>gastar</em>?
          </h3>

          <Chips
            id="gastar"
            etiqueta="Hay que gastar"
            ayuda="Restos de la nevera: la IA los usará sí o sí, mejor los primeros días."
            valores={gastar}
            onChange={setGastar}
            placeholder="espinacas, media calabaza…"
          />
          <Chips
            id="estrella"
            etiqueta="Ingredientes estrella"
            ayuda="Lo que os apetece: saldrán en varios platos."
            valores={estrella}
            onChange={setEstrella}
            placeholder="salmón, pasta…"
          />
          <Chips
            id="evitar"
            etiqueta="Evitar"
            ayuda="Alergias o cosas que no os gustan."
            valores={evitar}
            onChange={setEvitar}
            placeholder="picante, setas…"
          />

          <div className="field">
            <label>Tiempo máximo por plato</label>
            <div className="chip-grid" style={{ maxHeight: 'none' }}>
              {TIEMPOS.map((t) => (
                <button
                  key={t.texto}
                  type="button"
                  className="chip chip-toggle"
                  aria-pressed={minutos === t.min}
                  onClick={() => setMinutos(t.min)}
                >
                  {t.texto}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Estilo</label>
            <div className="chip-grid" style={{ maxHeight: 'none' }}>
              {ESTILOS.map((e) => (
                <button
                  key={e}
                  type="button"
                  className="chip chip-toggle"
                  aria-pressed={estilo.includes(e)}
                  onClick={() => setEstilo(alternar(estilo, e))}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>

          <label className="row small">
            <input type="checkbox" checked={usarConocidas} onChange={(e) => setUsarConocidas(e.target.checked)} />
            <span>Reutilizar nuestras recetas si encajan ({data.recipes.length} guardadas)</span>
          </label>

          <div className="field">
            <label htmlFor="notas">Algo más (opcional)</label>
            <textarea
              id="notas"
              className="textarea"
              style={{ minHeight: 64 }}
              placeholder="Ej.: el jueves viene mi hermano a cenar"
              value={notas}
              maxLength={300}
              onChange={(e) => setNotas(e.target.value)}
            />
          </div>
        </div>
      )}

      {paso === 'propuesta' && (
        <div className="stack" style={{ gap: 14 }}>
          <h3 className="display" style={{ fontSize: '1.7rem' }}>
            Esta es la <em>propuesta</em>
          </h3>

          {pidiendo && platos.length === 0 && (
            <div className="card propuesta-cargando">
              <IconSparkle />
              <span>Pensando el menú…</span>
              <span className="tiny muted">Suele tardar unos segundos.</span>
            </div>
          )}

          {error && (
            <div className="banner banner-error">
              {error}{' '}
              {platos.length === 0 && (
                <button type="button" className="btn btn-sm" onClick={() => void generar(huecos, [])}>
                  Reintentar
                </button>
              )}
            </div>
          )}
          {avisos.map((a) => (
            <div key={a} className="banner">
              {a}
            </div>
          ))}

          {diasConPlatos.map((fecha) => (
            <div key={fecha} className="card dia-propuesta">
              <div className="dia-propuesta-cabecera">
                <strong>{etiquetaDia(fecha)}</strong>
                {hayObjetivos && (
                  <span className="tiny muted">
                    {kcalDia(fecha)
                      .filter((x) => x.persona.objetivos)
                      .map((x) => `${x.persona.name} ${x.total}/${x.meta}`)
                      .join(' · ')}{' '}
                    kcal
                  </span>
                )}
              </div>
              {platos
                .filter((p) => p.fecha === fecha)
                .map((p) => (
                  <div key={clave(p)} className={`plato-fila${p.cargando ? ' plato-cargando' : ''}`}>
                    <div className="grow">
                      <span className="eyebrow">{p.slot}</span>
                      <div className="plato-nombre">{p.nombre}</div>
                      {p.resumen && <div className="tiny muted">{p.resumen}</div>}
                      {p.kcalAprox && <div className="tiny muted">≈ {p.kcalAprox} kcal por ración</div>}
                    </div>
                    <div className="plato-acciones">
                      <button
                        type="button"
                        className={`chip chip-toggle`}
                        aria-pressed={!!p.fijo}
                        onClick={() => setPlatos(platos.map((x) => (x === p ? { ...x, fijo: !x.fijo } : x)))}
                        title="Un plato fijo no cambia al regenerar"
                      >
                        {p.fijo ? 'Fijo' : 'Fijar'}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => void otro(p)} disabled={p.fijo || pidiendo}>
                        Otro
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Quitar ${p.nombre}`}
                        onClick={() => setPlatos(platos.filter((x) => x !== p))}
                      >
                        <IconClose size={16} />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          ))}

          {platos.length > 0 && (
            <button type="button" className="btn btn-block" onClick={regenerarTodo} disabled={pidiendo}>
              {pidiendo ? 'Pensando…' : 'Regenerar los que no están fijos'}
            </button>
          )}

          <p className="tiny muted" style={{ margin: 0 }}>
            Al guardar, la IA escribe la receta de cada plato nuevo y se calcula la ración de cada uno.
          </p>
        </div>
      )}
    </Sheet>
  );
}
