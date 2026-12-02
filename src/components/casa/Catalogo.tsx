import { useState } from 'react';
import type { CadenciaCasa, Person, PerezaCasa, RecompensaCasa, RegistroCasa, TareaCasa, ZonaCasa } from '../../types.js';
import { CADENCIAS_CASA, PEREZAS_CASA, ZONAS_CASA } from '../../types.js';
import { EMOJI_ZONA, haceDias, NOMBRE_PEREZA, NOMBRE_ZONA, puntos, ultimaVez } from '../../lib/casa.js';
import { estimarTarea } from '../../lib/casaCliente.js';
import { newId } from '../../lib/validate.js';
import { Sheet } from '../Sheet.js';
import { IconPlus, IconSparkle } from '../icons.js';

const NOMBRE_CADENCIA: Record<CadenciaCasa, string> = {
  diaria: 'Diarias',
  semanal: 'Semanales',
  periodica: 'Mantenimiento',
};

const SUBTITULO: Record<CadenciaCasa, string> = {
  diaria: 'se reinician cada día',
  semanal: 'se reparten de lunes a domingo',
  periodica: 'salen como comodín 5 días antes',
};

const coma = (n: number) => String(n).replace('.', ',');

/** El catalogo de tareas y la tienda, editables. */
export function CatalogoCasa({
  tareas,
  registros,
  recompensas,
  personas,
  hoy,
  onGuardarTarea,
  onBorrarTarea,
  onGuardarRecompensa,
  onBorrarRecompensa,
}: {
  tareas: TareaCasa[];
  registros: RegistroCasa[];
  recompensas: RecompensaCasa[];
  personas: Person[];
  hoy: string;
  onGuardarTarea: (t: TareaCasa) => void;
  onBorrarTarea: (id: string) => void;
  onGuardarRecompensa: (r: RecompensaCasa) => void;
  onBorrarRecompensa: (id: string) => void;
}) {
  const [tarea, setTarea] = useState<TareaCasa | 'nueva' | null>(null);
  const [recompensa, setRecompensa] = useState<RecompensaCasa | 'nueva' | null>(null);
  const nombre = (id?: string) => personas.find((p) => p.id === id)?.name ?? '—';

  return (
    <>
      <div className="row">
        <p className="small muted grow" style={{ margin: 0 }}>
          {tareas.length} tareas · {tareas.filter((t) => !t.pausada).reduce((s, t) => s + (t.minutos * 7) / t.cadaDias, 0).toFixed(0)} min a la
          semana entre los dos
        </p>
        <button type="button" className="btn btn-sm" onClick={() => setTarea('nueva')}>
          <IconPlus size={16} /> Tarea
        </button>
      </div>

      {CADENCIAS_CASA.map((c) => {
        const lista = tareas.filter((t) => t.cadencia === c).sort((a, b) => a.zona.localeCompare(b.zona) || a.nombre.localeCompare(b.nombre, 'es'));
        if (!lista.length) return null;
        return (
          <section key={c} className="stack" style={{ gap: 6 }}>
            <div className="section-title">
              <h2 style={{ fontSize: '1.1rem' }}>{NOMBRE_CADENCIA[c]}</h2>
              <span className="tiny muted">{SUBTITULO[c]}</span>
            </div>
            {lista.map((t) => {
              const u = ultimaVez(registros, t.id);
              return (
                <button key={t.id} type="button" className="casa-fila" data-pausada={t.pausada || undefined} onClick={() => setTarea(t)}>
                  <span className="casa-emoji-sm" aria-hidden="true">{EMOJI_ZONA[t.zona]}</span>
                  <span className="grow">
                    <strong>{t.nombre}</strong>
                    <span className="tiny muted">
                      {t.minutos} min · ×{coma(t.pereza)} · {puntos(t.minutos, t.pereza)} pts
                      {t.cadencia === 'periodica' && ` · cada ${t.cadaDias} días`}
                      {u?.hechoEn ? ` · ${nombre(u.hechoPor)}, ${haceDias(u.hechoEn, hoy)}` : ' · nunca hecha'}
                    </span>
                  </span>
                  {t.pausada && <span className="chip">Pausada</span>}
                </button>
              );
            })}
          </section>
        );
      })}

      <section className="stack" style={{ gap: 6 }}>
        <div className="section-title">
          <h2 style={{ fontSize: '1.1rem' }}>Tienda</h2>
          <button type="button" className="btn btn-sm" onClick={() => setRecompensa('nueva')}>
            <IconPlus size={16} /> Comodín
          </button>
        </div>
        {recompensas.map((r) => (
          <button key={r.id} type="button" className="casa-fila" onClick={() => setRecompensa(r)}>
            <span className="casa-emoji-sm" aria-hidden="true">{r.emoji ?? '🎁'}</span>
            <span className="grow">
              <strong>{r.titulo}</strong>
            </span>
            <span className="chip chip-salvia">{r.coste} pts</span>
          </button>
        ))}
      </section>

      {tarea && (
        <TareaCatalogoSheet
          tarea={tarea === 'nueva' ? undefined : tarea}
          onGuardar={(t) => {
            onGuardarTarea(t);
            setTarea(null);
          }}
          onBorrar={
            tarea === 'nueva'
              ? undefined
              : () => {
                  onBorrarTarea(tarea.id);
                  setTarea(null);
                }
          }
          onClose={() => setTarea(null)}
        />
      )}
      {recompensa && (
        <RecompensaSheet
          recompensa={recompensa === 'nueva' ? undefined : recompensa}
          onGuardar={(r) => {
            onGuardarRecompensa(r);
            setRecompensa(null);
          }}
          onBorrar={
            recompensa === 'nueva'
              ? undefined
              : () => {
                  onBorrarRecompensa(recompensa.id);
                  setRecompensa(null);
                }
          }
          onClose={() => setRecompensa(null)}
        />
      )}
    </>
  );
}

const DIAS_PERIODICA = [15, 30, 60, 90];

export function TareaCatalogoSheet({
  tarea,
  onGuardar,
  onBorrar,
  onClose,
}: {
  tarea?: TareaCasa;
  onGuardar: (t: TareaCasa) => void;
  onBorrar?: () => void;
  onClose: () => void;
}) {
  const [nombre, setNombre] = useState(tarea?.nombre ?? '');
  const [zona, setZona] = useState<ZonaCasa>(tarea?.zona ?? 'general');
  const [minutos, setMinutos] = useState(tarea?.minutos ?? 15);
  const [pereza, setPereza] = useState<PerezaCasa>(tarea?.pereza ?? 1);
  const [cadencia, setCadencia] = useState<CadenciaCasa>(tarea?.cadencia ?? 'semanal');
  const [cadaDias, setCadaDias] = useState(tarea?.cadencia === 'periodica' ? tarea.cadaDias : 30);
  const [pausada, setPausada] = useState(!!tarea?.pausada);
  const [estimando, setEstimando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const estimar = async () => {
    setEstimando(true);
    setError(null);
    try {
      const e = await estimarTarea(nombre);
      setNombre(e.nombre);
      setZona(e.zona);
      setMinutos(e.minutos);
      setPereza(e.pereza);
      setCadencia(e.cadencia);
      if (e.cadencia === 'periodica') setCadaDias(e.cadaDias);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEstimando(false);
    }
  };

  const guardar = () =>
    onGuardar({
      ...(tarea ?? {}),
      id: tarea?.id ?? newId('tc'),
      nombre: nombre.trim(),
      zona,
      minutos: Math.max(1, Math.min(600, Math.round(minutos) || 1)),
      pereza,
      cadencia,
      cadaDias: cadencia === 'diaria' ? 1 : cadencia === 'semanal' ? 7 : Math.max(2, Math.min(365, Math.round(cadaDias) || 30)),
      pausada: pausada || undefined,
    });

  return (
    <Sheet
      title={tarea ? 'Editar tarea' : 'Nueva tarea'}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!nombre.trim()} onClick={guardar}>
          Guardar · {puntos(minutos || 0, pereza)} pts
        </button>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="cat-nombre">Tarea</label>
          <div className="row">
            <input
              id="cat-nombre"
              className="input grow"
              value={nombre}
              maxLength={120}
              placeholder="Limpiar los filtros del aire acondicionado"
              onChange={(e) => setNombre(e.target.value)}
            />
            <button type="button" className="btn btn-sm" disabled={!nombre.trim() || estimando} onClick={() => void estimar()}>
              <IconSparkle size={16} /> {estimando ? '…' : 'Estimar'}
            </button>
          </div>
        </div>
        <div className="field">
          <label>Frecuencia</label>
          <div className="casa-opciones">
            {CADENCIAS_CASA.map((c) => (
              <button key={c} type="button" className="chip chip-toggle" aria-pressed={cadencia === c} onClick={() => setCadencia(c)}>
                {c === 'diaria' ? 'Cada día' : c === 'semanal' ? 'Cada semana' : 'Cada X días'}
              </button>
            ))}
          </div>
          {cadencia === 'periodica' && (
            <div className="casa-opciones">
              {DIAS_PERIODICA.map((d) => (
                <button key={d} type="button" className="chip chip-toggle" aria-pressed={cadaDias === d} onClick={() => setCadaDias(d)}>
                  {d} días
                </button>
              ))}
              <input
                className="input input-sm"
                style={{ width: 80, margin: 0 }}
                type="number"
                min={2}
                max={365}
                aria-label="Cada cuántos días"
                value={cadaDias}
                onChange={(e) => setCadaDias(Number(e.target.value))}
              />
            </div>
          )}
        </div>
        <div className="row">
          <div className="field grow">
            <label htmlFor="cat-min">Minutos</label>
            <input id="cat-min" className="input" type="number" min={1} max={600} value={minutos} onChange={(e) => setMinutos(Number(e.target.value))} />
          </div>
          <div className="field grow">
            <label htmlFor="cat-zona">Zona</label>
            <select id="cat-zona" className="select" value={zona} onChange={(e) => setZona(e.target.value as ZonaCasa)}>
              {ZONAS_CASA.map((z) => (
                <option key={z} value={z}>
                  {EMOJI_ZONA[z]} {NOMBRE_ZONA[z]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label>Pereza</label>
          <div className="casa-opciones">
            {PEREZAS_CASA.map((p) => (
              <button key={p} type="button" className="chip chip-toggle" aria-pressed={pereza === p} onClick={() => setPereza(p)}>
                {NOMBRE_PEREZA[p]} ×{coma(p)}
              </button>
            ))}
          </div>
        </div>
        {tarea && (
          <label className="row small">
            <input type="checkbox" checked={pausada} onChange={(e) => setPausada(e.target.checked)} />
            Pausada: no se planifica ni resta salud (por ejemplo, la terraza en invierno)
          </label>
        )}
        {error && <p className="banner banner-error small" style={{ margin: 0 }}>{error}</p>}
        {onBorrar && (
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => confirm('¿Borrar la tarea? Lo que ya se hizo se queda en la bitácora.') && onBorrar()}
          >
            Borrar tarea
          </button>
        )}
      </div>
    </Sheet>
  );
}

export function RecompensaSheet({
  recompensa,
  onGuardar,
  onBorrar,
  onClose,
}: {
  recompensa?: RecompensaCasa;
  onGuardar: (r: RecompensaCasa) => void;
  onBorrar?: () => void;
  onClose: () => void;
}) {
  const [titulo, setTitulo] = useState(recompensa?.titulo ?? '');
  const [emoji, setEmoji] = useState(recompensa?.emoji ?? '🎁');
  const [coste, setCoste] = useState(recompensa?.coste ?? 150);
  const valido = titulo.trim() && coste > 0;
  return (
    <Sheet
      title={recompensa ? 'Editar comodín' : 'Nuevo comodín'}
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          disabled={!valido}
          onClick={() => onGuardar({ id: recompensa?.id ?? newId('rw'), titulo: titulo.trim(), emoji: emoji.trim() || undefined, coste: Math.round(coste) })}
        >
          Guardar
        </button>
      }
    >
      <div className="stack">
        <div className="row">
          <div className="field" style={{ width: 80 }}>
            <label htmlFor="rw-emoji">Emoji</label>
            <input id="rw-emoji" className="input" value={emoji} maxLength={8} onChange={(e) => setEmoji(e.target.value)} />
          </div>
          <div className="field grow">
            <label htmlFor="rw-titulo">Comodín</label>
            <input id="rw-titulo" className="input" value={titulo} maxLength={80} placeholder="Elegir la peli del viernes" onChange={(e) => setTitulo(e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="rw-coste">Puntos</label>
          <input id="rw-coste" className="input" type="number" min={1} value={coste} onChange={(e) => setCoste(Number(e.target.value))} />
          <span className="tiny muted">De referencia, una semana equilibrada da unos 300–500 puntos a cada uno.</span>
        </div>
        {onBorrar && (
          <button type="button" className="btn btn-danger" onClick={() => confirm('¿Borrar este comodín?') && onBorrar()}>
            Borrar comodín
          </button>
        )}
      </div>
    </Sheet>
  );
}
