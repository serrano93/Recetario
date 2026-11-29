import { useState } from 'react';
import type { Person, Pieza, Proyecto } from '../../types.js';
import { IconCheck } from '../icons.js';
import { Progreso, Seccion, Vacio } from './ui.js';
import { PiezaSheet } from './PiezaSheet.js';
import type { Campo, TextosPieza } from './PiezaSheet.js';
import { usePlanes } from '../../lib/planesStore.js';
import {
  ahorroMensual,
  CATEGORIAS_CITA,
  costeCompras,
  cuentaAtras,
  ESTADOS_COMPRA_TEXTO,
  euros,
  mapsUrl,
  PLANTILLA_MALETA,
  progresoAhorro,
  sortear,
} from '../../lib/planes.js';
import type { FiltroSorteo } from '../../lib/planes.js';
import { today } from '../../lib/dates.js';
import { newId } from '../../lib/validate.js';
import { dayName, dayNumber, monthName } from '../../lib/dates.js';

/**
 * Los bloques de cada tipo de plan. Comparten el mismo mecanismo: una lista de
 * piezas, un boton para anadir y la hoja generica para editar.
 */

interface Props {
  proyecto: Proyecto;
  piezas: Pieza[];
  personas: Person[];
  /** Euros gastados de verdad en este plan (sumando los gastos). */
  gastado: number;
  onApuntarGasto: () => void;
}

type Edicion = { base: Pieza | (Partial<Pieza> & Pick<Pieza, 'tipo' | 'proyectoId'>); campos: Campo[]; textos: TextosPieza };

/** Estado y hoja de edicion comunes a todos los bloques. */
function useEdicion(personas: Person[]) {
  const { guardarPieza, borrarPieza } = usePlanes();
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const hoja = edicion && (
    <PiezaSheet
      base={edicion.base}
      campos={edicion.campos}
      textos={edicion.textos}
      personas={personas}
      onGuardar={(p) => {
        guardarPieza(p);
        setEdicion(null);
      }}
      onBorrar={(p) => {
        if (!confirm(`¿Borrar «${p.titulo}»?`)) return;
        borrarPieza(p);
        setEdicion(null);
      }}
      onClose={() => setEdicion(null)}
    />
  );
  return { setEdicion, hoja };
}

const fechaLarga = (iso: string) => `${dayName(iso, true)} ${dayNumber(iso)} ${monthName(iso).slice(0, 3)}`;

/** Fila con check: maleta, hitos y tareas. */
function FilaTarea({ pieza, onAlternar, onEditar }: { pieza: Pieza; onAlternar: () => void; onEditar: () => void }) {
  return (
    <div className={`fila-tarea${pieza.hecho ? ' fila-hecha' : ''}`}>
      <button type="button" className="fila-check" aria-pressed={!!pieza.hecho} aria-label={`${pieza.titulo}: ${pieza.hecho ? 'hecho' : 'pendiente'}`} onClick={onAlternar}>
        {pieza.hecho && <IconCheck size={14} />}
      </button>
      <button type="button" className="fila-texto" onClick={onEditar}>
        <span>{pieza.titulo}</span>
        {pieza.quien && <span className="tiny muted">{pieza.quien}</span>}
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------- Viaje */

export function BloquesViaje({ proyecto, piezas, personas, gastado, onApuntarGasto }: Props) {
  const { editarProyecto, guardarPiezas, alternarHecho } = usePlanes();
  const { setEdicion, hoja } = useEdicion(personas);
  const nombre = (id?: string) => (id === 'compartido' ? 'Compartido' : (personas.find((p) => p.id === id)?.name ?? ''));

  const paradas = piezas.filter((p) => p.tipo === 'parada');
  const porDia = new Map<string, Pieza[]>();
  for (const p of paradas) porDia.set(p.fecha ?? '', [...(porDia.get(p.fecha ?? '') ?? []), p]);
  const dias = [...porDia.keys()].sort((a, b) => (a || '9').localeCompare(b || '9'));

  const maleta = piezas.filter((p) => p.tipo === 'tarea');
  const zonasMaleta = [...new Set(maleta.map((p) => p.zona ?? 'Otros'))];
  const reservas = piezas.filter((p) => p.tipo === 'reserva');

  const poner = (patch: Partial<Proyecto>) => editarProyecto(proyecto.id, patch);
  const cuando = cuentaAtras(proyecto.desde, proyecto.hasta);

  const cargarPlantilla = () =>
    guardarPiezas(
      PLANTILLA_MALETA.flatMap(({ zona, cosas }) =>
        cosas.map((c, i): Pieza => ({ id: newId('pz'), proyectoId: proyecto.id, tipo: 'tarea', titulo: c, zona, quien: 'compartido', orden: i })),
      ),
    );

  return (
    <>
      <Seccion titulo="Fechas" ayuda="Con fechas, esos días no se cocina en casa: el planificador y la compra lo saben.">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow">
            <label htmlFor="v-desde">Salida</label>
            <input id="v-desde" className="input" type="date" value={proyecto.desde ?? ''} onChange={(e) => poner({ desde: e.target.value || undefined, estado: proyecto.estado === 'idea' && e.target.value ? 'en-marcha' : proyecto.estado })} />
          </div>
          <div className="field grow">
            <label htmlFor="v-hasta">Vuelta</label>
            <input id="v-hasta" className="input" type="date" min={proyecto.desde} value={proyecto.hasta ?? ''} onChange={(e) => poner({ hasta: e.target.value || undefined })} />
          </div>
        </div>
        {cuando && <p className="plan-cuenta">{cuando === 'terminado' || cuando === 'en curso' ? `Viaje ${cuando}` : `Salís ${cuando}`}</p>}
      </Seccion>

      <Seccion
        titulo="Itinerario"
        onAnadir={() =>
          setEdicion({
            base: { tipo: 'parada', proyectoId: proyecto.id, fecha: proyecto.desde },
            campos: ['titulo', 'fecha', 'hora', 'lugar', 'url', 'notas'],
            textos: { titulo: 'Nueva parada', placeholderTitulo: 'Torre de Belém, cena en Alfama…' },
          })
        }
      >
        {dias.length === 0 && <Vacio>Sin paradas. Apuntad lo que queréis ver cada día.</Vacio>}
        {dias.map((d) => (
          <div key={d} className="dia-itinerario">
            <div className="eyebrow">{d ? fechaLarga(d) : 'Sin día'}</div>
            {(porDia.get(d) ?? []).map((p) => (
              <div key={p.id} className="parada">
                <button
                  type="button"
                  className="fila-texto"
                  onClick={() =>
                    setEdicion({ base: p, campos: ['titulo', 'fecha', 'hora', 'lugar', 'url', 'notas'], textos: { titulo: 'Editar parada' } })
                  }
                >
                  <span className="parada-hora">{p.hora ?? '—'}</span>
                  <span className="grow">
                    <strong>{p.titulo}</strong>
                    {p.lugar && <span className="tiny muted"> · {p.lugar}</span>}
                  </span>
                </button>
                {p.lugar && (
                  <a className="btn btn-sm" href={mapsUrl(p.lugar)} target="_blank" rel="noopener noreferrer">
                    Mapa
                  </a>
                )}
              </div>
            ))}
          </div>
        ))}
      </Seccion>

      <Seccion
        titulo="Maleta"
        onAnadir={() =>
          setEdicion({
            base: { tipo: 'tarea', proyectoId: proyecto.id, quien: 'compartido' },
            campos: ['titulo', 'zona', 'quien'],
            textos: { titulo: 'Para la maleta', placeholderTitulo: 'Gorra, cargador…', etiquetaZona: 'Bloque', sugerenciasZona: PLANTILLA_MALETA.map((z) => z.zona) },
          })
        }
      >
        {maleta.length > 0 && <Progreso fraccion={maleta.filter((p) => p.hecho).length / maleta.length} etiqueta="Maleta preparada" />}
        {maleta.length === 0 && (
          <div className="stack">
            <Vacio>La lista está vacía.</Vacio>
            <button type="button" className="btn btn-block" onClick={cargarPlantilla}>
              Empezar con una lista básica
            </button>
          </div>
        )}
        {zonasMaleta.map((z) => {
          const delBloque = maleta.filter((p) => (p.zona ?? 'Otros') === z);
          const listas = delBloque.filter((p) => p.hecho).length;
          return (
            // Cada bloque se pliega: una maleta entera son 20 lineas.
            <details key={z} className="maleta-bloque" open={listas < delBloque.length}>
              <summary className="eyebrow">
                {z} · {listas}/{delBloque.length}
              </summary>
              {delBloque.map((p) => (
                <FilaTarea
                  key={p.id}
                  pieza={{ ...p, quien: p.quien && p.quien !== 'compartido' ? nombre(p.quien) : undefined }}
                  onAlternar={() => alternarHecho(p)}
                  onEditar={() =>
                    setEdicion({ base: p, campos: ['titulo', 'zona', 'quien'], textos: { titulo: 'Editar', etiquetaZona: 'Bloque', sugerenciasZona: PLANTILLA_MALETA.map((x) => x.zona) } })
                  }
                />
              ))}
            </details>
          );
        })}
      </Seccion>

      <Seccion
        titulo="Reservas y documentos"
        onAnadir={() =>
          setEdicion({
            base: { tipo: 'reserva', proyectoId: proyecto.id },
            campos: ['titulo', 'fecha', 'hora', 'url', 'precio', 'notas'],
            textos: { titulo: 'Nueva reserva', placeholderTitulo: 'Vuelo, hotel, entradas…', etiquetaNotas: 'Código de reserva y notas' },
          })
        }
      >
        {reservas.length === 0 && <Vacio>Vuelos, hotel, entradas: el código y el enlace, a mano.</Vacio>}
        {reservas.map((p) => (
          <div key={p.id} className="parada">
            <button
              type="button"
              className="fila-texto"
              onClick={() => setEdicion({ base: p, campos: ['titulo', 'fecha', 'hora', 'url', 'precio', 'notas'], textos: { titulo: 'Editar reserva', etiquetaNotas: 'Código de reserva y notas' } })}
            >
              <span className="grow">
                <strong>{p.titulo}</strong>
                <span className="tiny muted">{[p.fecha && fechaLarga(p.fecha), p.notas].filter(Boolean).join(' · ')}</span>
              </span>
              {p.precio !== undefined && <span className="gasto-importe">{euros(p.precio)}</span>}
            </button>
            {p.url && (
              <a className="btn btn-sm" href={p.url} target="_blank" rel="noopener noreferrer">
                Abrir
              </a>
            )}
          </div>
        ))}
      </Seccion>

      <Presupuesto proyecto={proyecto} gastado={gastado} onApuntarGasto={onApuntarGasto} />
      {hoja}
    </>
  );
}

/** Presupuesto frente a lo que se ha gastado de verdad (los gastos apuntados a este plan). */
function Presupuesto({ proyecto, gastado, onApuntarGasto }: { proyecto: Proyecto; gastado: number; onApuntarGasto: () => void }) {
  const { editarProyecto } = usePlanes();
  const [texto, setTexto] = useState(proyecto.presupuesto !== undefined ? String(proyecto.presupuesto).replace('.', ',') : '');
  const presupuesto = proyecto.presupuesto;
  return (
    <Seccion titulo="Presupuesto" onAnadir={onApuntarGasto} etiquetaAnadir="Apuntar gasto">
      <div className="field">
        <label htmlFor="presupuesto">Previsto (€)</label>
        <input
          id="presupuesto"
          className="input"
          inputMode="decimal"
          placeholder="0"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => {
            const n = Number(texto.replace(',', '.'));
            editarProyecto(proyecto.id, { presupuesto: texto.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined });
          }}
        />
      </div>
      <div className="card plan-gastado">
        <span className="eyebrow">Gastado de verdad</span>
        <strong className="display" style={{ fontSize: '1.6rem' }}>
          {euros(gastado)}
        </strong>
        {presupuesto ? (
          <>
            <Progreso fraccion={gastado / presupuesto} etiqueta="Gastado sobre el presupuesto" />
            <span className={`tiny ${gastado > presupuesto ? 'plan-exceso' : 'muted'}`}>
              {gastado > presupuesto ? `Os pasáis ${euros(Math.round((gastado - presupuesto) * 100) / 100)}` : `Quedan ${euros(Math.round((presupuesto - gastado) * 100) / 100)} de ${euros(presupuesto)}`}
            </span>
          </>
        ) : (
          <span className="tiny muted">Pon un presupuesto para ver cuánto os queda.</span>
        )}
      </div>
    </Seccion>
  );
}

/* ----------------------------------------------------------------- Casa */

const ZONAS_CASA = ['Salón', 'Dormitorio', 'Cocina', 'Baño', 'Terraza', 'Entrada', 'Despacho'];

export function BloquesCasa({ proyecto, piezas, personas, gastado, onApuntarGasto }: Props) {
  const { guardarPieza } = usePlanes();
  const { setEdicion, hoja } = useEdicion(personas);
  const [zona, setZona] = useState<string>('');

  const compras = piezas.filter((p) => p.tipo === 'compra');
  const medidas = piezas.filter((p) => p.tipo === 'medida');
  const zonas = [...new Set(compras.map((p) => p.zona).filter((z): z is string => !!z))];
  const visibles = zona ? compras.filter((p) => p.zona === zona) : compras;
  const { previsto, encasa } = costeCompras(compras);
  const siguiente = (e: Pieza['estado']) => (['idea', 'elegido', 'pedido', 'en-casa'] as const)[(['idea', 'elegido', 'pedido', 'en-casa'].indexOf(e ?? 'idea') + 1) % 4];

  const editarCompra = (p: Pieza) =>
    setEdicion({ base: p, campos: ['titulo', 'url', 'imagen', 'precio', 'estado', 'zona', 'notas'], textos: { titulo: 'Editar compra', etiquetaZona: 'Habitación', sugerenciasZona: ZONAS_CASA } });

  return (
    <>
      <Seccion
        titulo="Qué comprar"
        onAnadir={() =>
          setEdicion({
            base: { tipo: 'compra', proyectoId: proyecto.id, estado: 'idea', zona: zona || undefined },
            campos: ['url', 'titulo', 'imagen', 'precio', 'estado', 'zona', 'notas'],
            textos: { titulo: 'Nueva compra', placeholderTitulo: 'Sofá, lámpara, alfombra…', etiquetaZona: 'Habitación', sugerenciasZona: ZONAS_CASA },
          })
        }
      >
        <div className="card plan-gastado">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <span className="eyebrow">Previsto</span>
              <div className="display" style={{ fontSize: '1.5rem' }}>{euros(previsto)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="eyebrow">Ya en casa</span>
              <div className="display" style={{ fontSize: '1.5rem' }}>{euros(encasa)}</div>
            </div>
          </div>
          {previsto > 0 && <Progreso fraccion={encasa / previsto} etiqueta="Compras que ya están en casa" />}
        </div>

        {zonas.length > 0 && (
          <div className="chip-grid" style={{ maxHeight: 'none' }}>
            <button type="button" className="chip chip-toggle" aria-pressed={zona === ''} onClick={() => setZona('')}>Todo</button>
            {zonas.map((z) => (
              <button key={z} type="button" className="chip chip-toggle" aria-pressed={zona === z} onClick={() => setZona(z)}>{z}</button>
            ))}
          </div>
        )}

        {visibles.length === 0 && <Vacio>Nada en la lista. Añadid lo que queréis comprar, con su enlace y precio.</Vacio>}
        {visibles.map((p) => (
          <div key={p.id} className="compra">
            <button type="button" className="compra-foto" onClick={() => editarCompra(p)} aria-label={`Editar ${p.titulo}`}>
              {p.imagen ? <img src={p.imagen} alt="" loading="lazy" /> : <span aria-hidden="true">{p.titulo.charAt(0).toUpperCase()}</span>}
            </button>
            <div className="grow">
              <strong>{p.titulo}</strong>
              <div className="tiny muted">{[p.zona, p.precio !== undefined ? euros(p.precio) : null].filter(Boolean).join(' · ')}</div>
              <button type="button" className={`chip chip-toggle estado-${p.estado ?? 'idea'}`} aria-pressed={p.estado === 'en-casa'} title="Tocar para avanzar de estado" onClick={() => guardarPieza({ ...p, estado: siguiente(p.estado) })}>
                {ESTADOS_COMPRA_TEXTO[p.estado ?? 'idea']}
              </button>
            </div>
            {p.url && (
              <a className="btn btn-sm" href={p.url} target="_blank" rel="noopener noreferrer">
                Tienda
              </a>
            )}
          </div>
        ))}
      </Seccion>

      <Seccion
        titulo="Medidas"
        ayuda="Para no tener que volver a medir en la tienda."
        onAnadir={() =>
          setEdicion({
            base: { tipo: 'medida', proyectoId: proyecto.id },
            campos: ['titulo', 'zona', 'notas'],
            textos: { titulo: 'Nueva medida', placeholderTitulo: 'Pared del sofá', etiquetaZona: 'Habitación', sugerenciasZona: ZONAS_CASA, etiquetaNotas: 'Medida (ancho × alto)' },
          })
        }
      >
        {medidas.length === 0 && <Vacio>Sin medidas apuntadas.</Vacio>}
        {medidas.map((p) => (
          <button
            key={p.id}
            type="button"
            className="fila-texto fila-medida"
            onClick={() => setEdicion({ base: p, campos: ['titulo', 'zona', 'notas'], textos: { titulo: 'Editar medida', etiquetaZona: 'Habitación', sugerenciasZona: ZONAS_CASA, etiquetaNotas: 'Medida (ancho × alto)' } })}
          >
            <span className="grow">
              <strong>{p.titulo}</strong>
              {p.zona && <span className="tiny muted"> · {p.zona}</span>}
            </span>
            <span>{p.notas}</span>
          </button>
        ))}
      </Seccion>

      <Presupuesto proyecto={proyecto} gastado={gastado} onApuntarGasto={onApuntarGasto} />
      {hoja}
    </>
  );
}

/* ---------------------------------------------------------------- Citas */

export function BloquesCitas({ proyecto, piezas, personas }: Props) {
  const { setEdicion, hoja } = useEdicion(personas);
  const [filtro, setFiltro] = useState<FiltroSorteo>({});
  const [elegida, setElegida] = useState<Pieza | null>(null);
  const [girando, setGirando] = useState(false);

  const ideas = piezas.filter((p) => p.tipo === 'idea');
  const porHacer = ideas.filter((p) => !p.hecho);
  const hechas = ideas.filter((p) => p.hecho).sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''));
  const nombre = (id?: string) => (id === 'compartido' ? '' : (personas.find((p) => p.id === id)?.name ?? ''));
  const camposIdea: Campo[] = ['url', 'titulo', 'zona', 'nivel', 'ambito', 'quien', 'fecha', 'hora', 'notas'];
  const textosIdea: TextosPieza = { titulo: 'Idea para hacer juntos', placeholderTitulo: 'Cena en el japonés, ver una peli…', etiquetaZona: 'Categoría', sugerenciasZona: CATEGORIAS_CITA };

  const sortearYa = () => {
    setGirando(true);
    setElegida(null);
    // Un pequeño suspense: la ruleta no avisa al instante.
    setTimeout(() => {
      setElegida(sortear(ideas, filtro));
      setGirando(false);
    }, 700);
  };

  const marcarHecha = (p: Pieza) =>
    setEdicion({
      // Guardar el recuerdo es dar la idea por hecha.
      base: { ...p, hecho: true, fecha: p.fecha ?? today() },
      campos: ['fecha', 'valoraciones', 'imagen', 'notas'],
      textos: { titulo: `Recuerdo: ${p.titulo}`, etiquetaNotas: '¿Qué os gustó?' },
    });

  return (
    <>
      <Seccion titulo="¿Plan libre?" ayuda="Si no sabéis qué hacer, que decida la suerte.">
        <div className="card plan-sorteo">
          <div className="chip-grid" style={{ maxHeight: 'none' }}>
            {(['casa', 'fuera'] as const).map((l) => (
              <button key={l} type="button" className="chip chip-toggle" aria-pressed={filtro.lugar === l} onClick={() => setFiltro((f) => ({ ...f, lugar: f.lugar === l ? undefined : l }))}>
                {l === 'casa' ? 'En casa' : 'Fuera'}
              </button>
            ))}
            {[1, 2].map((n) => (
              <button key={n} type="button" className="chip chip-toggle" aria-pressed={filtro.nivelMax === n} onClick={() => setFiltro((f) => ({ ...f, nivelMax: f.nivelMax === n ? undefined : n }))}>
                {n === 1 ? 'Barato €' : 'Hasta €€'}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-accent btn-lg btn-block" disabled={porHacer.length === 0 || girando} onClick={sortearYa}>
            {girando ? '…' : porHacer.length === 0 ? 'Añadid ideas primero' : 'Sortear'}
          </button>
          {girando && <p className="plan-ruleta" aria-live="polite">🎲</p>}
          {!girando && elegida && (
            <div className="plan-resultado" aria-live="polite">
              <span className="eyebrow">Hoy toca</span>
              <strong className="display" style={{ fontSize: '1.7rem' }}>{elegida.titulo}</strong>
              <span className="tiny muted">{[elegida.zona, elegida.nivel ? '€'.repeat(elegida.nivel) : null].filter(Boolean).join(' · ')}</span>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm grow" onClick={() => setEdicion({ base: elegida, campos: ['fecha', 'hora', 'notas'], textos: { titulo: `Programar: ${elegida.titulo}` } })}>
                  Programar
                </button>
                <button type="button" className="btn btn-sm" onClick={sortearYa}>Otra</button>
              </div>
            </div>
          )}
        </div>
      </Seccion>

      <Seccion
        titulo="Ideas"
        onAnadir={() => setEdicion({ base: { tipo: 'idea', proyectoId: proyecto.id, quien: 'compartido' }, campos: camposIdea, textos: textosIdea })}
      >
        {porHacer.length === 0 && <Vacio>Sin ideas por hacer. Restaurantes, pelis, escapadas…</Vacio>}
        {porHacer.map((p) => (
          <div key={p.id} className="idea">
            <button type="button" className="fila-texto" onClick={() => setEdicion({ base: p, campos: camposIdea, textos: textosIdea })}>
              <span className="grow">
                <strong>{p.titulo}</strong>
                <span className="tiny muted">
                  {[p.zona, p.nivel ? '€'.repeat(p.nivel) : null, p.lugar === 'casa' ? 'en casa' : p.lugar === 'fuera' ? 'fuera' : null, nombre(p.quien) && `idea de ${nombre(p.quien)}`, p.fecha && `📅 ${fechaLarga(p.fecha)}`]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </button>
            <button type="button" className="btn btn-sm" onClick={() => marcarHecha(p)}>
              Hecho
            </button>
          </div>
        ))}
      </Seccion>

      {hechas.length > 0 && (
        <Seccion titulo="Recuerdos">
          {hechas.map((p) => {
            const notas = Object.values(p.valoraciones ?? {}).filter((n) => n > 0);
            const media = notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null;
            return (
              <button key={p.id} type="button" className="idea recuerdo" onClick={() => setEdicion({ base: p, campos: ['fecha', 'valoraciones', 'imagen', 'notas'], textos: { titulo: `Recuerdo: ${p.titulo}`, etiquetaNotas: '¿Qué os gustó?' } })}>
                {p.imagen && <img className="recuerdo-foto" src={p.imagen} alt="" loading="lazy" />}
                <span className="grow">
                  <strong>{p.titulo}</strong>
                  <span className="tiny muted">{[p.fecha && fechaLarga(p.fecha), media !== null && `★ ${media.toFixed(1).replace('.', ',')}`].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            );
          })}
        </Seccion>
      )}
      {hoja}
    </>
  );
}

/* ----------------------------------------------------------------- Meta */

export function BloquesMeta({ proyecto, piezas, personas }: Props) {
  const { editarProyecto, alternarHecho } = usePlanes();
  const { setEdicion, hoja } = useEdicion(personas);
  const { ahorrado, fraccion } = progresoAhorro(piezas, proyecto.objetivoAhorro);
  const aportaciones = piezas.filter((p) => p.tipo === 'aportacion').sort((a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? ''));
  const hitos = piezas.filter((p) => p.tipo === 'tarea');
  const mensual = ahorroMensual(proyecto.objetivoAhorro, ahorrado, proyecto.hasta);
  const [texto, setTexto] = useState(proyecto.objetivoAhorro !== undefined ? String(proyecto.objetivoAhorro).replace('.', ',') : '');
  const nombre = (id?: string) => (id === 'compartido' ? 'Los dos' : (personas.find((p) => p.id === id)?.name ?? ''));

  return (
    <>
      <Seccion titulo="La meta">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow">
            <label htmlFor="objetivo">Objetivo (€)</label>
            <input
              id="objetivo"
              className="input"
              inputMode="decimal"
              placeholder="1500"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onBlur={() => {
                const n = Number(texto.replace(',', '.'));
                editarProyecto(proyecto.id, { objetivoAhorro: texto.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined });
              }}
            />
          </div>
          <div className="field grow">
            <label htmlFor="limite">Fecha límite</label>
            <input id="limite" className="input" type="date" value={proyecto.hasta ?? ''} onChange={(e) => editarProyecto(proyecto.id, { hasta: e.target.value || undefined })} />
          </div>
        </div>
        <div className="card plan-gastado">
          <strong className="display" style={{ fontSize: '1.8rem' }}>{euros(ahorrado)}</strong>
          {proyecto.objetivoAhorro ? (
            <>
              <Progreso fraccion={fraccion} etiqueta="Ahorrado sobre el objetivo" />
              <span className="tiny muted">
                {ahorrado >= proyecto.objetivoAhorro ? '¡Conseguido!' : `Faltan ${euros(Math.round((proyecto.objetivoAhorro - ahorrado) * 100) / 100)} de ${euros(proyecto.objetivoAhorro)}`}
              </span>
              {mensual !== null && <span className="tiny"><strong>{euros(mensual)}</strong> al mes para llegar a tiempo.</span>}
            </>
          ) : (
            <span className="tiny muted">Pon un objetivo para ver el progreso.</span>
          )}
        </div>
      </Seccion>

      <Seccion
        titulo="Aportaciones"
        onAnadir={() =>
          setEdicion({
            base: { tipo: 'aportacion', proyectoId: proyecto.id, fecha: today(), quien: 'compartido', titulo: 'Aportación' },
            campos: ['precio', 'fecha', 'quien', 'notas'],
            textos: { titulo: 'Nueva aportación', etiquetaPrecio: 'Importe (€)', etiquetaNotas: 'Nota (opcional)' },
          })
        }
        etiquetaAnadir="Ahorrar"
      >
        {aportaciones.length === 0 && <Vacio>Sin aportaciones todavía.</Vacio>}
        {aportaciones.map((p) => (
          <button key={p.id} type="button" className="fila-texto fila-medida" onClick={() => setEdicion({ base: p, campos: ['precio', 'fecha', 'quien', 'notas'], textos: { titulo: 'Editar aportación', etiquetaPrecio: 'Importe (€)' } })}>
            <span className="grow">
              <strong>{euros(p.precio ?? 0)}</strong>
              <span className="tiny muted"> · {[p.fecha && fechaLarga(p.fecha), nombre(p.quien)].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
        ))}
      </Seccion>

      <Seccion
        titulo="Hitos"
        onAnadir={() => setEdicion({ base: { tipo: 'tarea', proyectoId: proyecto.id }, campos: ['titulo', 'fecha'], textos: { titulo: 'Nuevo hito', placeholderTitulo: 'Abrir la cuenta, llegar a 500 €…' } })}
      >
        {hitos.length === 0 && <Vacio>Sin hitos. Dividid la meta en pasos pequeños.</Vacio>}
        {hitos.map((p) => (
          <FilaTarea key={p.id} pieza={p} onAlternar={() => alternarHecho(p)} onEditar={() => setEdicion({ base: p, campos: ['titulo', 'fecha'], textos: { titulo: 'Editar hito' } })} />
        ))}
      </Seccion>
      {hoja}
    </>
  );
}

/* ---------------------------------------------------------------- Libre */

export function BloquesLibre({ proyecto, piezas, personas, gastado, onApuntarGasto }: Props) {
  const { alternarHecho } = usePlanes();
  const { setEdicion, hoja } = useEdicion(personas);
  const tareas = piezas.filter((p) => p.tipo === 'tarea');
  return (
    <>
      <Seccion titulo="Pendiente" onAnadir={() => setEdicion({ base: { tipo: 'tarea', proyectoId: proyecto.id }, campos: ['titulo', 'fecha', 'quien', 'notas'], textos: { titulo: 'Nueva tarea', placeholderTitulo: '¿Qué hay que hacer?' } })}>
        {tareas.length === 0 && <Vacio>Nada pendiente.</Vacio>}
        {tareas.map((p) => (
          <FilaTarea key={p.id} pieza={p} onAlternar={() => alternarHecho(p)} onEditar={() => setEdicion({ base: p, campos: ['titulo', 'fecha', 'quien', 'notas'], textos: { titulo: 'Editar tarea' } })} />
        ))}
      </Seccion>
      <Presupuesto proyecto={proyecto} gastado={gastado} onApuntarGasto={onApuntarGasto} />
      {hoja}
    </>
  );
}

