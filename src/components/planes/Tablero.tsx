import { useState } from 'react';
import type { Person, Pieza } from '../../types.js';
import { IconPlus } from '../icons.js';
import { Seccion, Vacio } from './ui.js';
import { PiezaSheet } from './PiezaSheet.js';
import { usePlanes } from '../../lib/planesStore.js';
import { euros } from '../../lib/planes.js';

type Edicion = { tipo: 'foto' | 'enlace' } | Pieza;

/** Tablero de inspiracion: fotos y enlaces con vista previa, como un mosaico. */
export function Tablero({
  proyectoId,
  piezas,
  personas,
  titulo = 'Inspiración',
  zonas,
}: {
  proyectoId: string;
  piezas: Pieza[];
  personas: Person[];
  titulo?: string;
  zonas?: string[];
}) {
  const { guardarPieza, borrarPieza } = usePlanes();
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const items = piezas.filter((p) => p.tipo === 'foto' || p.tipo === 'enlace');

  const base = edicion && 'id' in edicion ? edicion : edicion ? { tipo: edicion.tipo, proyectoId } : null;

  return (
    <Seccion
      titulo={titulo}
      ayuda="Fotos de vuestro móvil o enlaces a tiendas, hoteles, restaurantes… con su foto y precio."
    >
      <div className="row">
        <button type="button" className="btn btn-sm" onClick={() => setEdicion({ tipo: 'foto' })}>
          <IconPlus size={14} /> Foto
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setEdicion({ tipo: 'enlace' })}>
          <IconPlus size={14} /> Enlace
        </button>
      </div>

      {items.length === 0 ? (
        <Vacio>Todavía nada. Guardad aquí lo que os guste.</Vacio>
      ) : (
        <div className="mosaico">
          {items.map((p) => {
            const contenido = (
              <>
                {p.imagen ? (
                  <img src={p.imagen} alt={p.titulo} loading="lazy" />
                ) : (
                  <span className="mosaico-sin-foto" aria-hidden="true">
                    {p.titulo.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="mosaico-pie">
                  <strong>{p.titulo}</strong>
                  <span className="tiny">{[p.zona, p.precio !== undefined ? euros(p.precio) : null].filter(Boolean).join(' · ')}</span>
                </span>
              </>
            );
            return (
              <div key={p.id} className="mosaico-item">
                <button type="button" className="mosaico-editar" onClick={() => setEdicion(p)} aria-label={`Editar ${p.titulo}`}>
                  {contenido}
                </button>
                {p.url && (
                  <a className="mosaico-enlace" href={p.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${p.titulo}`}>
                    ↗
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}

      {edicion && base && (
        <PiezaSheet
          base={base}
          campos={edicion.tipo === 'foto' ? ['imagen', 'titulo', 'zona', 'notas'] : ['url', 'titulo', 'imagen', 'precio', 'zona', 'notas']}
          textos={{
            titulo: 'id' in edicion ? 'Editar' : edicion.tipo === 'foto' ? 'Nueva foto' : 'Nuevo enlace',
            placeholderTitulo: 'Un nombre corto',
            etiquetaZona: zonas ? 'Zona' : 'Etiqueta',
            sugerenciasZona: zonas,
          }}
          personas={personas}
          onGuardar={(p) => {
            guardarPieza(p);
            setEdicion(null);
          }}
          onBorrar={(p) => {
            if (!confirm(`¿Quitar «${p.titulo}» del tablero?`)) return;
            borrarPieza(p);
            setEdicion(null);
          }}
          onClose={() => setEdicion(null)}
        />
      )}
    </Seccion>
  );
}
