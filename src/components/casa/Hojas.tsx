import { useState } from 'react';
import type { CanjeCasa, Person, PersonId, PerezaCasa, RecompensaCasa, RegistroCasa, TareaCasa, ZonaCasa } from '../../types.js';
import { PEREZAS_CASA, ZONAS_CASA } from '../../types.js';
import type { Instancia } from '../../lib/casa.js';
import { EMOJI_ZONA, haceDias, NOMBRE_PEREZA, NOMBRE_ZONA, puntos, saldo, sePuedeMover, tieneKudos } from '../../lib/casa.js';
import { cadenciaPorDias } from '../../lib/casaIA.js';
import { estimarTarea, interpretarEntrada } from '../../lib/casaCliente.js';
import { dayName, dayNumber, today } from '../../lib/dates.js';
import { newId } from '../../lib/validate.js';
import { textoSobre } from '../../lib/color.js';
import { Sheet } from '../Sheet.js';
import { IconHeart, IconSparkle } from '../icons.js';
import { Mini } from './Tarjeta.js';

const MAYUS = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* --- Detalle de una tarea ------------------------------------------------ */

export function TareaSheet({
  item,
  personas,
  yo,
  hoy,
  dias,
  ultima,
  onCompletar,
  onDeshacer,
  onMover,
  onKudos,
  onNoAplica,
  onBorrar,
  onClose,
}: {
  item: Instancia;
  personas: Person[];
  yo: PersonId;
  hoy: string;
  /** Dias de la semana a los que se puede mover. */
  dias: string[];
  ultima?: RegistroCasa;
  onCompletar: (quien: PersonId) => void;
  onDeshacer: () => void;
  onMover: (fecha: string) => void;
  onKudos: () => void;
  onNoAplica: () => void;
  onBorrar?: () => void;
  onClose: () => void;
}) {
  const autor = personas.find((p) => p.id === item.hechoPor);
  const nombre = (id?: string) => personas.find((p) => p.id === id)?.name ?? '—';
  const gracias = Object.entries(item.kudos ?? {}).filter(([k, v]) => v && k !== item.hechoPor);
  return (
    <Sheet title={item.titulo} onClose={onClose}>
      <div className="stack">
        <div className="row row-wrap">
          <span className="chip">{EMOJI_ZONA[item.zona]} {NOMBRE_ZONA[item.zona]}</span>
          <span className="chip">{item.minutos} min</span>
          <span className="chip">{NOMBRE_PEREZA[item.pereza]} ×{String(item.pereza).replace('.', ',')}</span>
          <span className="chip chip-salvia">{item.puntos} puntos</span>
          <span className="chip">{item.cadencia === 'extra' ? 'Extra' : MAYUS(item.cadencia)}</span>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {MAYUS(dayName(item.fecha))} {dayNumber(item.fecha)}
          {item.vence && ` · vence el ${dayName(item.vence)} ${dayNumber(item.vence)}`}
          {ultima?.hechoEn && ` · Última vez: ${nombre(ultima.hechoPor)}, ${haceDias(ultima.hechoEn, hoy)}`}
        </p>

        {item.noAplica ? (
          <>
            <div className="casa-hecha-por casa-no-aplica-info">
              <span className="casa-emoji" aria-hidden="true">🚫</span>
              <div className="grow">
                <strong>No aplica</strong>
                <div className="small muted">
                  Lo marcó {nombre(item.noAplica.por)}. No suma puntos a nadie ni resta salud.
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-lg" onClick={onDeshacer}>
              Sí aplica: volver a pendiente
            </button>
          </>
        ) : autor ? (
          <>
            <div className="casa-hecha-por" style={{ ['--autor' as string]: autor.color }}>
              <Mini persona={autor} size={32} />
              <div className="grow">
                <strong>Lo hizo {autor.name}</strong>
                {gracias.length > 0 && (
                  <div className="small muted">❤ Gracias de {gracias.map(([k]) => nombre(k)).join(' y ')}</div>
                )}
              </div>
            </div>
            {item.hechoPor !== yo && (
              <button type="button" className="btn btn-accent btn-lg" onClick={onKudos}>
                <IconHeart size={18} filled={tieneKudos(item, yo)} />
                {tieneKudos(item, yo) ? 'Gracias dadas' : `Dar las gracias a ${autor.name}`}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={onDeshacer}>
              No estaba hecha: deshacer
            </button>
          </>
        ) : (
          <>
            <div className="field">
              <label>¿Quién la ha hecho?</label>
              <div className="row">
                {personas.slice(0, 2).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="btn btn-lg grow"
                    style={{ background: p.color, borderColor: p.color, color: textoSobre(p.color) }}
                    onClick={() => onCompletar(p.id)}
                  >
                    ✓ {p.name}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="btn" onClick={onNoAplica}>
              🚫 No aplica {item.cadencia === 'diaria' ? 'hoy' : 'esta vez'}
            </button>
            <p className="tiny muted" style={{ margin: '-6px 0 0' }}>
              Para cuando no toca (cenáis fuera, no hay que cocinar…): no suma a nadie ni resta salud.
            </p>
            {sePuedeMover(item) && (
              <div className="field">
                <label>Mover a otro día</label>
                <div className="casa-opciones">
                  {dias.map((f) => (
                    <button
                      key={f}
                      type="button"
                      className="chip chip-toggle"
                      aria-pressed={f === item.fecha}
                      disabled={f < hoy}
                      onClick={() => onMover(f)}
                    >
                      {dayName(f, true)} {dayNumber(f)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {onBorrar && (
          <button type="button" className="btn btn-danger" onClick={onBorrar}>
            Borrar este extra
          </button>
        )}
      </div>
    </Sheet>
  );
}

/* --- + Extra: apuntar lo que se ha hecho sobre la marcha ---------------- */

const MINUTOS = [5, 10, 15, 30, 45, 60];

export function ExtraSheet({
  yo,
  personas,
  pendientes,
  onApuntar,
  onCompletarVarias,
  onNuevaTarea,
  onClose,
}: {
  yo: PersonId;
  personas: Person[];
  /** Pendientes de hoy y de ayer, para la entrada en lenguaje natural. */
  pendientes: Instancia[];
  onApuntar: (r: RegistroCasa) => void;
  onCompletarVarias: (items: Instancia[], extras: RegistroCasa[]) => void;
  onNuevaTarea: (t: TareaCasa, hechaAhora: RegistroCasa) => void;
  onClose: () => void;
}) {
  const [frase, setFrase] = useState('');
  const [titulo, setTitulo] = useState('');
  const [minutos, setMinutos] = useState(10);
  const [pereza, setPereza] = useState<PerezaCasa>(1);
  const [zona, setZona] = useState<ZonaCasa>('general');
  const [repetir, setRepetir] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState<'frase' | 'estimar' | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const quien = personas.find((p) => p.id === yo);

  const registro = (extra: Partial<RegistroCasa> = {}): RegistroCasa => ({
    id: newId('rc'),
    titulo: titulo.trim(),
    zona,
    fecha: today(),
    minutos,
    pereza,
    extra: true,
    hechoPor: yo,
    hechoEn: new Date().toISOString(),
    ...extra,
  });

  const interpretar = async () => {
    setOcupado('frase');
    setError(null);
    try {
      const r = await interpretarEntrada({ frase, pendientes: pendientes.map((i) => ({ id: i.id, titulo: i.titulo })) });
      const items = pendientes.filter((i) => r.completadas.includes(i.id));
      const extras = r.extras.map((e) => ({ ...registro(), id: newId('rc'), titulo: e.titulo, minutos: e.minutos, pereza: e.pereza, zona: e.zona }));
      if (!items.length && !extras.length) {
        setError('No he entendido nada que apuntar. Prueba a contarlo de otra forma.');
        return;
      }
      onCompletarVarias(items, extras);
      setAviso(
        [...items.map((i) => `✓ ${i.titulo}`), ...extras.map((e) => `＋ ${e.titulo} (${puntos(e.minutos, e.pereza)} pts)`)].join('\n'),
      );
      setFrase('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  };

  const estimar = async () => {
    setOcupado('estimar');
    setError(null);
    try {
      const e = await estimarTarea(titulo);
      setTitulo(e.nombre);
      setMinutos(e.minutos);
      setPereza(e.pereza);
      setZona(e.zona);
      setRepetir(e.cadaDias);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  };

  const apuntar = () => {
    if (repetir) {
      const cadencia = cadenciaPorDias(repetir);
      const tarea: TareaCasa = {
        id: newId('tc'),
        nombre: titulo.trim(),
        zona,
        minutos,
        pereza,
        cadencia,
        cadaDias: cadencia === 'diaria' ? 1 : cadencia === 'semanal' ? 7 : repetir,
      };
      // Queda hecha ahora: el ciclo empieza a contar desde hoy.
      onNuevaTarea(tarea, registro({ tareaId: tarea.id, extra: undefined }));
    } else {
      onApuntar(registro());
    }
    onClose();
  };

  return (
    <Sheet
      title="Registrar tarea extra"
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!titulo.trim()} onClick={apuntar}>
          Apuntar · {puntos(minutos, pereza)} pts para {quien?.name ?? 'mí'}
        </button>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="casa-frase">Cuéntalo con tus palabras</label>
          <textarea
            id="casa-frase"
            className="textarea"
            rows={2}
            placeholder="Ya he puesto el lavavajillas y limpiado los areneros"
            value={frase}
            onChange={(e) => setFrase(e.target.value)}
          />
          <button type="button" className="btn btn-sm" disabled={!frase.trim() || !!ocupado} onClick={() => void interpretar()}>
            <IconSparkle size={16} /> {ocupado === 'frase' ? 'Interpretando…' : 'Marcar lo que he hecho'}
          </button>
          {aviso && <p className="banner banner-ok small" style={{ whiteSpace: 'pre-line', margin: 0 }}>{aviso}</p>}
        </div>

        <div className="casa-separador small muted">o a mano</div>

        <div className="field">
          <label htmlFor="casa-titulo">¿Qué has hecho?</label>
          <div className="row">
            <input
              id="casa-titulo"
              className="input grow"
              placeholder="Recoger un derrame, ordenar un cajón…"
              value={titulo}
              maxLength={120}
              onChange={(e) => setTitulo(e.target.value)}
            />
            <button type="button" className="btn btn-sm" disabled={!titulo.trim() || !!ocupado} onClick={() => void estimar()} aria-label="Estimar con IA">
              <IconSparkle size={16} /> {ocupado === 'estimar' ? '…' : 'Estimar'}
            </button>
          </div>
        </div>
        <div className="field">
          <label>Minutos</label>
          <div className="casa-opciones">
            {[...new Set([...MINUTOS, minutos])].sort((a, b) => a - b).map((m) => (
              <button key={m} type="button" className="chip chip-toggle" aria-pressed={minutos === m} onClick={() => setMinutos(m)}>
                {m}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label>Pereza</label>
          <div className="casa-opciones">
            {PEREZAS_CASA.map((p) => (
              <button key={p} type="button" className="chip chip-toggle" aria-pressed={pereza === p} onClick={() => setPereza(p)}>
                {NOMBRE_PEREZA[p]} ×{String(p).replace('.', ',')}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="casa-zona">Zona</label>
          <select id="casa-zona" className="select" value={zona} onChange={(e) => setZona(e.target.value as ZonaCasa)}>
            {ZONAS_CASA.map((z) => (
              <option key={z} value={z}>
                {EMOJI_ZONA[z]} {NOMBRE_ZONA[z]}
              </option>
            ))}
          </select>
        </div>
        <label className="row small">
          <input type="checkbox" checked={repetir !== null} onChange={(e) => setRepetir(e.target.checked ? 7 : null)} />
          <span className="grow">Añadirla al calendario y repetirla</span>
          {repetir !== null && (
            <>
              cada
              <input
                className="input input-sm"
                style={{ width: 70, margin: 0 }}
                type="number"
                min={1}
                max={365}
                value={repetir}
                onChange={(e) => setRepetir(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
              />
              días
            </>
          )}
        </label>
        {error && <p className="banner banner-error small" style={{ margin: 0 }}>{error}</p>}
      </div>
    </Sheet>
  );
}

/* --- Tienda de recompensas ---------------------------------------------- */

export function TiendaSheet({
  personas,
  yo,
  registros,
  recompensas,
  canjes,
  onCanjear,
  onClose,
}: {
  personas: Person[];
  yo: PersonId;
  registros: RegistroCasa[];
  recompensas: RecompensaCasa[];
  canjes: CanjeCasa[];
  onCanjear: (c: CanjeCasa) => void;
  onClose: () => void;
}) {
  const mio = saldo(registros, canjes, yo);
  const nombre = (id: string) => personas.find((p) => p.id === id)?.name ?? id;
  return (
    <Sheet title="Tienda de comodines" onClose={onClose}>
      <div className="stack">
        <div className="row">
          {personas.slice(0, 2).map((p) => (
            <div key={p.id} className="casa-saldo grow" style={{ ['--autor' as string]: p.color }}>
              <Mini persona={p} size={26} />
              <div>
                <strong>{saldo(registros, canjes, p.id)}</strong>
                <span className="tiny muted"> pts de {p.name}</span>
              </div>
            </div>
          ))}
        </div>
        {recompensas.map((r) => (
          <div key={r.id} className="casa-recompensa">
            <span className="casa-emoji" aria-hidden="true">{r.emoji ?? '🎁'}</span>
            <div className="grow">
              <strong>{r.titulo}</strong>
              <div className="tiny muted">{r.coste} puntos</div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={mio < r.coste}
              onClick={() =>
                onCanjear({ id: newId('cj'), recompensaId: r.id, titulo: r.titulo, coste: r.coste, quien: yo, fecha: today() })
              }
            >
              Canjear
            </button>
          </div>
        ))}
        {canjes.length > 0 && (
          <>
            <h3 className="section-title" style={{ fontSize: '1.05rem' }}>Canjeado</h3>
            {[...canjes].reverse().slice(0, 8).map((c) => (
              <div key={c.id} className="small row">
                <span className="grow">{c.titulo}</span>
                <span className="muted">{nombre(c.quien)} · −{c.coste}</span>
              </div>
            ))}
          </>
        )}
      </div>
    </Sheet>
  );
}
