import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { EstadoCompra, Person, Pieza } from '../../types.js';
import { Sheet } from '../Sheet.js';
import { IconTrash } from '../icons.js';
import { EstrellasEditables } from '../Estrellas.js';
import { ESTADOS_COMPRA_TEXTO } from '../../lib/planes.js';
import { subirArchivo, vistaPreviaEnlace } from '../../lib/imagen.js';
import { newId } from '../../lib/validate.js';

export type Campo =
  | 'titulo'
  | 'fecha'
  | 'hora'
  | 'lugar'
  | 'url'
  | 'precio'
  | 'estado'
  | 'zona'
  | 'quien'
  | 'nivel'
  | 'ambito'
  | 'notas'
  | 'imagen'
  | 'valoraciones';

/** Etiquetas y ayudas que cambian segun lo que se este editando. */
export interface TextosPieza {
  titulo: string;
  placeholderTitulo?: string;
  etiquetaZona?: string;
  sugerenciasZona?: string[];
  etiquetaNotas?: string;
  etiquetaPrecio?: string;
}

const aNumero = (s: string): number | undefined => {
  const n = Number(s.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && s.trim() !== '' ? Math.round(n * 100) / 100 : undefined;
};

/**
 * Editor generico de una pieza. Cada plan decide que campos enseñar: una parada
 * lleva hora y lugar, una compra precio y estado, un recuerdo valoraciones.
 */
export function PiezaSheet({
  base,
  campos,
  textos,
  personas,
  onGuardar,
  onBorrar,
  onClose,
}: {
  /** La pieza que se edita, o la plantilla de una nueva (con tipo y proyectoId). */
  base: Pieza | (Partial<Pieza> & Pick<Pieza, 'tipo' | 'proyectoId'>);
  campos: Campo[];
  textos: TextosPieza;
  personas: Person[];
  onGuardar: (p: Pieza) => void;
  onBorrar?: (p: Pieza) => void;
  onClose: () => void;
}) {
  const existente = 'id' in base && base.id ? (base as Pieza) : undefined;
  const [v, setV] = useState({
    titulo: base.titulo ?? '',
    fecha: base.fecha ?? '',
    hora: base.hora ?? '',
    lugar: base.lugar ?? '',
    url: base.url ?? '',
    precio: base.precio !== undefined ? String(base.precio).replace('.', ',') : '',
    estado: base.estado,
    zona: base.zona ?? '',
    quien: base.quien ?? '',
    nivel: base.nivel,
    notas: base.notas ?? '',
    imagen: base.imagen,
    valoraciones: base.valoraciones ?? {},
  });
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fichero = useRef<HTMLInputElement>(null);
  const tiene = (c: Campo) => campos.includes(c);
  const poner = <K extends keyof typeof v>(k: K, valor: (typeof v)[K]) => setV((x) => ({ ...x, [k]: valor }));

  const elegirFoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    setOcupado('Subiendo foto…');
    setError(null);
    try {
      poner('imagen', await subirArchivo(archivo));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  };

  const traerDatos = async () => {
    setOcupado('Leyendo el enlace…');
    setError(null);
    try {
      const r = await vistaPreviaEnlace(v.url.trim());
      setV((x) => ({
        ...x,
        url: r.url,
        titulo: x.titulo.trim() ? x.titulo : (r.titulo ?? x.titulo),
        imagen: x.imagen ?? r.imagen,
        precio: x.precio || (r.precio !== undefined ? String(r.precio).replace('.', ',') : ''),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcupado(null);
    }
  };

  const titulo = v.titulo.trim() || (tiene('imagen') && v.imagen && !tiene('titulo') ? 'Foto' : '');
  const valido = titulo !== '' && !ocupado;

  const guardar = () => {
    if (!valido) return;
    onGuardar({
      ...(existente ?? {}),
      id: existente?.id ?? newId('pz'),
      proyectoId: base.proyectoId,
      tipo: base.tipo,
      hecho: existente?.hecho ?? base.hecho,
      orden: existente?.orden ?? base.orden,
      titulo,
      fecha: v.fecha || undefined,
      hora: v.hora || undefined,
      lugar: v.lugar.trim() || undefined,
      url: v.url.trim() || undefined,
      precio: aNumero(v.precio),
      estado: v.estado,
      zona: v.zona.trim() || undefined,
      quien: v.quien || undefined,
      nivel: v.nivel,
      notas: v.notas.trim() || undefined,
      imagen: v.imagen,
      valoraciones: Object.keys(v.valoraciones).length ? v.valoraciones : undefined,
    });
  };

  return (
    <Sheet
      title={textos.titulo}
      onClose={onClose}
      footer={
        <div className="row grow">
          {existente && onBorrar && (
            <button type="button" className="btn btn-danger" onClick={() => onBorrar(existente)}>
              <IconTrash size={16} /> Borrar
            </button>
          )}
          <button type="submit" form="pieza-form" className="btn btn-primary grow" disabled={!valido}>
            {ocupado ?? 'Guardar'}
          </button>
        </div>
      }
    >
      <form
        id="pieza-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        {tiene('url') && (
          <div className="field">
            <label htmlFor="pz-url">Enlace</label>
            <div className="row">
              <input
                id="pz-url"
                className="input"
                type="url"
                inputMode="url"
                placeholder="https://…"
                value={v.url}
                onChange={(e) => poner('url', e.target.value)}
              />
              <button type="button" className="btn btn-sm" disabled={!v.url.trim() || !!ocupado} onClick={() => void traerDatos()}>
                Traer datos
              </button>
            </div>
            <span className="tiny muted">Con «Traer datos» se rellenan el título, la foto y el precio si la web los da.</span>
          </div>
        )}

        {tiene('titulo') && (
          <div className="field">
            <label htmlFor="pz-titulo">Nombre</label>
            <input
              id="pz-titulo"
              className="input"
              placeholder={textos.placeholderTitulo}
              value={v.titulo}
              autoFocus={!existente && !tiene('url')}
              onChange={(e) => poner('titulo', e.target.value)}
            />
          </div>
        )}

        {tiene('imagen') && (
          <div className="field">
            <label>Foto</label>
            {v.imagen && <img className="pieza-foto" src={v.imagen} alt="" loading="lazy" />}
            <div className="row">
              <button type="button" className="btn btn-sm" disabled={!!ocupado} onClick={() => fichero.current?.click()}>
                {v.imagen ? 'Cambiar foto' : 'Añadir foto'}
              </button>
              {v.imagen && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => poner('imagen', undefined)}>
                  Quitar
                </button>
              )}
            </div>
            <input ref={fichero} type="file" accept="image/*" hidden onChange={(e) => void elegirFoto(e)} />
          </div>
        )}

        {(tiene('fecha') || tiene('hora')) && (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            {tiene('fecha') && (
              <div className="field grow">
                <label htmlFor="pz-fecha">Fecha</label>
                <input id="pz-fecha" className="input" type="date" value={v.fecha} onChange={(e) => poner('fecha', e.target.value)} />
              </div>
            )}
            {tiene('hora') && (
              <div className="field" style={{ width: 130 }}>
                <label htmlFor="pz-hora">Hora</label>
                <input id="pz-hora" className="input" type="time" value={v.hora} onChange={(e) => poner('hora', e.target.value)} />
              </div>
            )}
          </div>
        )}

        {tiene('lugar') && (
          <div className="field">
            <label htmlFor="pz-lugar">Lugar</label>
            <input id="pz-lugar" className="input" placeholder="Dirección o nombre del sitio" value={v.lugar} onChange={(e) => poner('lugar', e.target.value)} />
          </div>
        )}

        {tiene('ambito') && (
          <div className="field">
            <label>¿Dónde?</label>
            <div className="row">
              {(['casa', 'fuera'] as const).map((a) => (
                <button key={a} type="button" className="chip chip-toggle" aria-pressed={v.lugar === a} onClick={() => poner('lugar', v.lugar === a ? '' : a)}>
                  {a === 'casa' ? 'En casa' : 'Fuera'}
                </button>
              ))}
            </div>
          </div>
        )}

        {tiene('zona') && (
          <div className="field">
            <label htmlFor="pz-zona">{textos.etiquetaZona ?? 'Zona'}</label>
            <input id="pz-zona" className="input" list="pz-zonas" value={v.zona} onChange={(e) => poner('zona', e.target.value)} />
            {textos.sugerenciasZona && (
              <datalist id="pz-zonas">
                {textos.sugerenciasZona.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            )}
          </div>
        )}

        {tiene('precio') && (
          <div className="field">
            <label htmlFor="pz-precio">{textos.etiquetaPrecio ?? 'Precio (€)'}</label>
            <input id="pz-precio" className="input" inputMode="decimal" placeholder="0,00" value={v.precio} onChange={(e) => poner('precio', e.target.value)} />
          </div>
        )}

        {tiene('nivel') && (
          <div className="field">
            <label>Lo que cuesta</label>
            <div className="row">
              {[1, 2, 3].map((n) => (
                <button key={n} type="button" className="chip chip-toggle" aria-pressed={v.nivel === n} onClick={() => poner('nivel', v.nivel === n ? undefined : n)}>
                  {'€'.repeat(n)}
                </button>
              ))}
            </div>
          </div>
        )}

        {tiene('estado') && (
          <div className="field">
            <label>Estado</label>
            <div className="row row-wrap">
              {(Object.keys(ESTADOS_COMPRA_TEXTO) as EstadoCompra[]).map((e) => (
                <button key={e} type="button" className="chip chip-toggle" aria-pressed={v.estado === e} onClick={() => poner('estado', e)}>
                  {ESTADOS_COMPRA_TEXTO[e]}
                </button>
              ))}
            </div>
          </div>
        )}

        {tiene('quien') && (
          <div className="field">
            <label>¿De quién?</label>
            <div className="row row-wrap">
              {[...personas.map((p) => ({ id: p.id, texto: p.name })), { id: 'compartido', texto: 'Compartido' }].map((o) => (
                <button key={o.id} type="button" className="chip chip-toggle" aria-pressed={v.quien === o.id} onClick={() => poner('quien', v.quien === o.id ? '' : o.id)}>
                  {o.texto}
                </button>
              ))}
            </div>
          </div>
        )}

        {tiene('valoraciones') && (
          <div className="field">
            <label>¿Qué tal fue?</label>
            {personas.map((p) => (
              <div key={p.id} className="valoracion-fila">
                <span className="quien">{p.name}</span>
                <EstrellasEditables
                  valor={v.valoraciones[p.id] ?? 0}
                  etiqueta={`Valoración de ${p.name}`}
                  onChange={(n) => poner('valoraciones', { ...v.valoraciones, [p.id]: n })}
                />
              </div>
            ))}
          </div>
        )}

        {tiene('notas') && (
          <div className="field">
            <label htmlFor="pz-notas">{textos.etiquetaNotas ?? 'Notas'}</label>
            <textarea id="pz-notas" className="textarea" style={{ minHeight: 70 }} value={v.notas} onChange={(e) => poner('notas', e.target.value)} />
          </div>
        )}

        {error && <div className="banner banner-error">{error}</div>}
      </form>
    </Sheet>
  );
}
