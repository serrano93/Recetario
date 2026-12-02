import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CronicaCasa, Person, PersonId } from '../types.js';
import { Cabecera } from '../components/Cabecera.js';
import { IconBack, IconChevron, IconPlus, IconSparkle } from '../components/icons.js';
import { Mini, Tarjeta } from '../components/casa/Tarjeta.js';
import { ExtraSheet, TareaSheet, TiendaSheet } from '../components/casa/Hojas.js';
import { useStore } from '../store.js';
import { useCasa } from '../lib/casaStore.js';
import { personaDe } from '../lib/historial.js';
import { addDays, dayName, dayNumber, isBetween, monthName, today } from '../lib/dates.js';
import {
  alternarKudos,
  balance,
  completar,
  deshacer,
  EMOJI_ZONA,
  EQUILIBRIO,
  haceDias,
  hoyNoLlego,
  lunesDe,
  NOMBRE_ZONA,
  radar,
  salud,
  semanaCasa,
  sePuedeMover,
  soloRegistro,
  ultimaVez,
} from '../lib/casa.js';
import type { Balance, Instancia, SemanaCasa } from '../lib/casa.js';
import { escribirCronica, planificarSemana } from '../lib/casaCliente.js';
import type { PeticionCronica } from '../lib/casaIA.js';

const CLAVE_YO = 'recetario:casa-yo';
const MAYUS = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function leerYo(): string | null {
  try {
    return localStorage.getItem(CLAVE_YO);
  } catch {
    return null;
  }
}

/** Días en que alguien está fuera todo el día (un viaje bloquea comida y cena). */
function fuera(eventos: { people: PersonId[]; from: string; to: string; blocks: string[] }[], persona: PersonId, dias: string[]): string[] {
  return dias.filter((d) =>
    eventos.some(
      (e) =>
        isBetween(d, e.from, e.to) &&
        (e.people.length === 0 || e.people.includes(persona)) &&
        e.blocks.includes('comida') &&
        e.blocks.includes('cena'),
    ),
  );
}

/** Barra única del 100 % repartida entre los dos, con la zona de equilibrio marcada. */
function BarraEquilibrio({ bal, personas }: { bal: Balance; personas: Person[] }) {
  const [a, b] = personas;
  const pa = Math.round(bal.fraccion * 100);
  return (
    <div className="casa-equilibrio">
      <div className="row tiny casa-equilibrio-leyenda">
        <span className="grow">
          <strong>{a?.name}</strong> {pa}%
        </span>
        <span className={bal.equilibrado ? 'casa-ok' : 'casa-aviso'}>
          {bal.total === 0 ? 'Semana en blanco' : bal.equilibrado ? 'En equilibrio' : 'Algo descompensado'}
        </span>
        <span className="grow" style={{ textAlign: 'right' }}>
          {100 - pa}% <strong>{b?.name}</strong>
        </span>
      </div>
      <div
        className="casa-barra"
        role="img"
        aria-label={`Contribución de la semana: ${a?.name} ${pa} %, ${b?.name} ${100 - pa} %`}
      >
        <span style={{ width: `${pa}%`, background: bal.total ? a?.color : 'var(--casa-vacio)' }} />
        <span style={{ width: `${100 - pa}%`, background: bal.total ? b?.color : 'var(--casa-vacio)' }} />
        <i className="casa-zona-eq" style={{ left: `${EQUILIBRIO.min * 100}%`, width: `${(EQUILIBRIO.max - EQUILIBRIO.min) * 100}%` }} />
      </div>
      <div className="casa-aportes">
        {bal.aportes.map((x) => {
          const p = personas.find((q) => q.id === x.persona);
          return (
            <div key={x.persona} className="tiny">
              <strong>{x.puntos}</strong> pts · {x.minutos} min · {x.micro} micro · ❤ {x.kudos}
              <span className="sr-only"> de {p?.name}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BarraSalud({ valor, bonus }: { valor: number; bonus: number }) {
  const color = valor > 80 ? 'var(--salvia)' : valor > 50 ? 'var(--arcilla)' : 'var(--accent)';
  return (
    <div className="casa-salud">
      <div className="row tiny">
        <span className="grow">
          Salud de la casa <strong>{valor}%</strong>
        </span>
        {bonus > 0 && <span>🎉 +{bonus} equipo</span>}
      </div>
      <div className="casa-barra fina" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={valor} aria-label="Salud de la casa">
        <span style={{ width: `${valor}%`, background: color }} />
      </div>
    </div>
  );
}

/** Lo que se le pasa al cronista: números y cosas concretas, nada inventado. */
function peticionCronica(semana: SemanaCasa, bal: Balance, personas: Person[], saludFinal: number): PeticionCronica {
  const hechos = semana.dias.flatMap((d) => d.items).filter((i) => i.hechoPor);
  return {
    lunes: semana.lunes,
    salud: saludFinal,
    diasBonus: bal.diasBonus,
    personas: bal.aportes.map((a) => {
      const suyos = hechos.filter((i) => i.hechoPor === a.persona);
      const constancia = new Map<string, number>();
      for (const i of suyos.filter((x) => x.cadencia === 'diaria')) constancia.set(i.titulo, (constancia.get(i.titulo) ?? 0) + 1);
      return {
        id: a.persona,
        nombre: personas.find((p) => p.id === a.persona)?.name ?? a.persona,
        puntos: a.puntos,
        minutos: a.minutos,
        micro: a.micro,
        tareas: a.tareas,
        kudosRecibidos: a.kudos,
        destacadas: suyos
          .filter((i) => i.cadencia !== 'diaria' && i.cadencia !== 'extra')
          .sort((x, y) => y.puntos - x.puntos)
          .slice(0, 4)
          .map((i) => `${i.titulo} (${dayName(i.fecha)}, ${i.puntos} pts)`),
        constancia: [...constancia].map(([t, n]) => `${t}: ${n} de 7 días`),
        extras: suyos.filter((i) => i.cadencia === 'extra').map((i) => i.titulo),
      };
    }),
  };
}

/** La pestaña Casa: el calendario semanal de la limpieza en pareja. */
export function CasaView() {
  const { data, usuario } = useStore();
  const casa = useCasa();
  const personas = data.people;
  const hoy = today();
  const [lunes, setLunes] = useState(() => lunesDe(hoy));
  const [yo, setYoState] = useState<PersonId>(() => {
    const guardado = leerYo();
    return personaDe(usuario, personas) ?? (guardado && personas.some((p) => p.id === guardado) ? guardado : personas[0]?.id ?? 'javi');
  });
  const [abierto, setAbierto] = useState<string | null>(null);
  const [extra, setExtra] = useState(false);
  const [tienda, setTienda] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; error?: boolean } | null>(null);
  const [ia, setIa] = useState<'plan' | 'cronica' | null>(null);

  const setYo = (id: PersonId) => {
    setYoState(id);
    try {
      localStorage.setItem(CLAVE_YO, id);
    } catch {
      // Modo privado: se recuerda mientras dure la pestaña.
    }
  };

  const { doc } = casa;
  const datos = useMemo(() => ({ tareas: doc.tareas, registros: doc.registros }), [doc.tareas, doc.registros]);
  const semana = useMemo(() => semanaCasa(datos, lunes, hoy), [datos, lunes, hoy]);
  const bal = useMemo(() => balance(semana, personas), [semana, personas]);
  const saludCasa = useMemo(() => salud(semana, datos, hoy), [semana, datos, hoy]);
  const zonas = useMemo(() => radar(datos, hoy), [datos, hoy]);
  const esActual = lunes === lunesDe(hoy);
  const domingo = addDays(lunes, 6);
  const cronica = doc.cronicas.find((c) => c.semana === lunes);

  // Las semanales de esta semana se reparten solas y se guardan una vez, para
  // que no cambien de dia cada vez que se completa otra cosa.
  const { guardarRegistros } = casa;
  useEffect(() => {
    if (esActual && semana.porGuardar.length) guardarRegistros(semana.porGuardar);
  }, [esActual, semana.porGuardar, guardarRegistros]);

  // Avisos que se van solos.
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), aviso.error ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const todas = useMemo(() => [...semana.dias.flatMap((d) => d.items), ...semana.comodines], [semana]);
  const item = abierto ? todas.find((i) => i.id === abierto) : undefined;
  const persona = (id?: string) => personas.find((p) => p.id === id);

  const moverA = (i: Instancia, fecha: string) => {
    if (fecha < hoy || fecha === i.fecha) return;
    guardarRegistros([{ ...soloRegistro(i), fecha }]);
  };

  /* --- Arrastrar y soltar (con puntero: vale para raton y dedo) --------- */

  const [drag, setDrag] = useState<{ item: Instancia; x: number; y: number; destino: string | null } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const moverRef = useRef(moverA);
  moverRef.current = moverA;

  const agarrar = (i: Instancia) => (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDrag({ item: i, x: e.clientX, y: e.clientY, destino: null });
  };

  const arrastrando = drag !== null;
  useEffect(() => {
    if (!arrastrando) return;
    const mover = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-dia]');
      const destino = el?.getAttribute('data-dia') ?? null;
      setDrag((d) => d && { ...d, x: e.clientX, y: e.clientY, destino });
      if (e.clientY < 70) window.scrollBy(0, -14);
      else if (e.clientY > window.innerHeight - 110) window.scrollBy(0, 14);
    };
    const soltar = () => {
      const d = dragRef.current;
      if (d?.destino) moverRef.current(d.item, d.destino);
      setDrag(null);
    };
    const cancelar = () => setDrag(null);
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cancelar();
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', cancelar);
    window.addEventListener('keydown', tecla);
    document.body.classList.add('casa-arrastrando');
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', cancelar);
      window.removeEventListener('keydown', tecla);
      document.body.classList.remove('casa-arrastrando');
    };
  }, [arrastrando]);

  const destinoValido = (f: string) => !!drag && f >= hoy && f !== drag.item.fecha;

  /* --- Acciones --------------------------------------------------------- */

  const noLlego = () => {
    const movidas = hoyNoLlego(datos, hoy);
    if (!movidas.length) {
      setAviso({ texto: 'Hoy no queda nada que se pueda mover. ¡Ánimo con las diarias!' });
      return;
    }
    guardarRegistros(movidas);
    setAviso({ texto: `${movidas.length} ${movidas.length === 1 ? 'tarea pasa' : 'tareas pasan'} a los próximos días, donde hay hueco.` });
  };

  const repartirConIA = async () => {
    const dias = semana.dias.map((d) => d.fecha).filter((f) => f >= hoy);
    const porRepartir = [...semana.dias.filter((d) => d.fecha >= hoy).flatMap((d) => d.items).filter(sePuedeMover), ...semana.comodines];
    if (!porRepartir.length) {
      setAviso({ texto: 'No queda nada por repartir esta semana.' });
      return;
    }
    setIa('plan');
    try {
      const r = await planificarSemana({
        lunes,
        dias,
        personas: personas.slice(0, 2).map((p) => ({ id: p.id, nombre: p.name, fuera: fuera(data.events, p.id, dias) })),
        tareas: porRepartir.map((i) => ({ id: i.id, nombre: i.titulo, minutos: i.minutos, pereza: i.pereza, puntos: i.puntos, vence: i.vence ?? i.fecha })),
        cargaFija: Object.fromEntries(
          semana.dias.map((d) => [d.fecha, d.items.filter((i) => !sePuedeMover(i)).reduce((s, i) => s + i.minutos, 0)]),
        ),
        llevan: Object.fromEntries(bal.aportes.map((a) => [a.persona, a.puntos])),
      });
      const porId = new Map(porRepartir.map((i) => [i.id, i]));
      guardarRegistros(
        r.asignaciones.flatMap((a) => {
          const i = porId.get(a.tareaId);
          return i ? [{ ...soloRegistro(i), fecha: a.fecha, para: a.persona }] : [];
        }),
      );
      setAviso({ texto: [r.resumen || 'Semana repartida.', ...r.avisos].join(' ') });
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setIa(null);
    }
  };

  const pedirCronica = async () => {
    setIa('cronica');
    try {
      const c = await escribirCronica(peticionCronica(semana, bal, personas, saludCasa));
      const nueva: CronicaCasa = { id: `cr_${lunes}`, semana: lunes, titulo: c.titulo, texto: c.texto, destacados: c.destacados };
      casa.guardarCronica(nueva);
    } catch (e) {
      setAviso({ texto: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setIa(null);
    }
  };

  const ultimaDe = (i: Instancia) => {
    if (i.hechoPor || !i.tareaId || i.cadencia === 'diaria') return undefined;
    const u = ultimaVez(doc.registros, i.tareaId);
    return u?.hechoEn ? { quien: persona(u.hechoPor), cuando: haceDias(u.hechoEn, hoy) } : { cuando: 'nunca' };
  };

  const tarjeta = (i: Instancia) => (
    <Tarjeta
      key={i.id}
      item={i}
      personas={personas}
      yo={yo}
      hoy={hoy}
      ultima={ultimaDe(i)}
      arrastrando={drag?.item.id === i.id}
      onAbrir={() => setAbierto(i.id)}
      onCompletar={() => guardarRegistros([completar(i, yo)])}
      onKudos={() => guardarRegistros([alternarKudos(i, yo)])}
      onAgarrar={agarrar(i)}
    />
  );

  const rango = `${dayNumber(lunes)} ${monthName(lunes).slice(0, 3)} – ${dayNumber(domingo)} ${monthName(domingo).slice(0, 3)}`;
  const vacio = doc.tareas.length === 0 && !casa.demo;
  const pendientesHoy = semana.dias
    .filter((d) => d.fecha === hoy || d.fecha === addDays(hoy, -1))
    .flatMap((d) => d.items)
    .filter((i) => !i.hechoPor);

  return (
    <>
      <div className="bloque-oscuro">
        <Cabecera oscura titulo={<>La <em>casa</em></>}>
          <button type="button" className="btn-redondo" aria-label="Registrar tarea extra" onClick={() => setExtra(true)} disabled={vacio}>
            <IconPlus size={20} />
          </button>
        </Cabecera>

        <div className="casa-panel">
          <div className="row casa-semana-nav">
            <button type="button" className="casa-flecha" aria-label="Semana anterior" onClick={() => setLunes(addDays(lunes, -7))}>
              <IconBack size={18} />
            </button>
            <button type="button" className="grow casa-rango" onClick={() => setLunes(lunesDe(hoy))} disabled={esActual}>
              <span className="tiny">{esActual ? 'Esta semana' : 'Volver a esta semana'}</span>
              <strong>{rango}</strong>
            </button>
            <button type="button" className="casa-flecha" aria-label="Semana siguiente" onClick={() => setLunes(addDays(lunes, 7))}>
              <IconChevron size={18} />
            </button>
          </div>
          <BarraSalud valor={saludCasa} bonus={bal.puntosEquipo} />
          <BarraEquilibrio bal={bal} personas={personas} />
        </div>
      </div>

      <div className="view casa-vista">
        {casa.demo && (
          <div className="banner row" style={{ gap: 10 }}>
            <span className="grow small">Estás viendo <strong>datos de ejemplo</strong>. Puedes tocarlo todo: no se guarda nada.</span>
            <button type="button" className="btn btn-sm" onClick={casa.salirDemo}>
              Salir
            </button>
          </div>
        )}

        {vacio ? (
          <div className="card plan-bienvenida">
            <h2 className="display" style={{ fontSize: '1.7rem' }}>
              Que se <em>vea</em> todo
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              Un calendario de la casa para los dos: diarias, semanales y mantenimiento. Cada tarea hecha lleva el color de
              quien la hizo, y el otro puede darle las gracias con un toque.
            </p>
            <button type="button" className="btn btn-accent btn-lg" onClick={casa.empezarCatalogo}>
              Empezar con 20 tareas típicas
            </button>
            <button type="button" className="btn btn-lg" onClick={casa.entrarDemo}>
              Ver una semana de ejemplo
            </button>
          </div>
        ) : (
          <>
            <div className="row row-wrap casa-acciones">
              <div className="casa-yo" role="group" aria-label="Apunto como">
                <span className="tiny muted">Soy</span>
                {personas.slice(0, 2).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={yo === p.id}
                    aria-label={p.name}
                    onClick={() => setYo(p.id)}
                    style={{ ['--autor' as string]: p.color }}
                  >
                    <Mini persona={p} size={28} />
                  </button>
                ))}
              </div>
              {esActual && (
                <button type="button" className="chip chip-toggle" onClick={noLlego}>
                  😮‍💨 Hoy no llego
                </button>
              )}
              {domingo >= hoy && (
                <button type="button" className="chip chip-toggle" disabled={!!ia} onClick={() => void repartirConIA()}>
                  <IconSparkle size={14} /> {ia === 'plan' ? 'Repartiendo…' : 'Repartir con IA'}
                </button>
              )}
              <button type="button" className="chip chip-toggle" onClick={() => setTienda(true)}>
                🎁 Tienda
              </button>
            </div>

            {aviso && (
              <p className={`banner small ${aviso.error ? 'banner-error' : 'banner-ok'}`} role="status" style={{ margin: 0 }}>
                {aviso.texto}
              </p>
            )}

            {/* Tira de 7 dias: carga de cada uno y, al arrastrar, destino. */}
            <div className="casa-tira" role="group" aria-label="Carga de cada día">
              {semana.dias.map((d) => {
                const hechas = d.items.filter((i) => i.hechoPor).length;
                return (
                  <a
                    key={d.fecha}
                    href={`#dia-${d.fecha}`}
                    data-dia={d.fecha}
                    className="casa-tira-dia"
                    data-hoy={d.fecha === hoy || undefined}
                    data-pasado={d.fecha < hoy || undefined}
                    data-destino={(drag && drag.destino === d.fecha && destinoValido(d.fecha)) || undefined}
                    data-valido={(drag && destinoValido(d.fecha)) || undefined}
                  >
                    <span className="casa-tira-letra">{dayName(d.fecha, true).slice(0, 2)}</span>
                    <strong>{dayNumber(d.fecha)}</strong>
                    <span className="casa-tira-carga">{d.minutos}′</span>
                    <span className="casa-tira-progreso" aria-hidden="true">
                      <span style={{ width: `${d.items.length ? (hechas / d.items.length) * 100 : 0}%` }} />
                    </span>
                    <span className="sr-only">
                      {hechas} de {d.items.length} hechas
                    </span>
                  </a>
                );
              })}
            </div>

            {semana.comodines.length > 0 && (
              <section className="casa-comodines" aria-label="¿Tienes 15 minutos extra?">
                <div className="section-title">
                  <h2>¿Tienes 15 min extra?</h2>
                  <span className="small muted">vencen pronto · arrástralas a un día</span>
                </div>
                <div className="casa-lista">{semana.comodines.map(tarjeta)}</div>
              </section>
            )}

            <div className="casa-semana">
              {semana.dias.map((d) => (
                <section
                  key={d.fecha}
                  id={`dia-${d.fecha}`}
                  data-dia={d.fecha}
                  className="casa-dia"
                  data-hoy={d.fecha === hoy || undefined}
                  data-destino={(drag && drag.destino === d.fecha && destinoValido(d.fecha)) || undefined}
                  aria-label={`${dayName(d.fecha)} ${dayNumber(d.fecha)}`}
                >
                  <header className="casa-dia-cabeza">
                    <h3>
                      {d.fecha === hoy ? 'Hoy' : MAYUS(dayName(d.fecha))} <span className="muted">{dayNumber(d.fecha)}</span>
                    </h3>
                    <span className="tiny muted">
                      {d.minutos} min · {d.puntos} pts{d.bonus ? ' · 🎉' : ''}
                    </span>
                  </header>
                  <div className="casa-lista">
                    {d.items.length === 0 && <p className="tiny muted casa-libre">Día libre</p>}
                    {d.items.map(tarjeta)}
                  </div>
                </section>
              ))}
            </div>

            {zonas.length > 0 && (
              <section className="stack" aria-label="Estado por zonas">
                <div className="section-title">
                  <h2>Por zonas</h2>
                  <span className="small muted">frescura</span>
                </div>
                <div className="casa-radar">
                  {zonas.map((z) => (
                    <div key={z.zona} className="casa-zona-estado" data-frescura={z.frescura}>
                      <span className="casa-semaforo" aria-hidden="true" />
                      <span className="grow">
                        <strong>
                          {EMOJI_ZONA[z.zona]} {NOMBRE_ZONA[z.zona]}
                        </strong>
                        <span className="tiny muted">
                          {z.ultima?.hechoEn ? `${persona(z.ultima.hechoPor)?.name} · ${haceDias(z.ultima.hechoEn, hoy)}` : 'sin historial'}
                        </span>
                      </span>
                      <span className="sr-only">{z.frescura}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="card casa-cronica" aria-label="Crónica de la semana">
              <span className="eyebrow">Crónica de la semana</span>
              {cronica ? (
                <>
                  <h2 className="display" style={{ fontSize: '1.45rem' }}>{cronica.titulo}</h2>
                  {cronica.texto.split(/\n{2,}/).map((p, n) => (
                    <p key={n} style={{ margin: 0 }}>{p}</p>
                  ))}
                  {cronica.destacados &&
                    Object.entries(cronica.destacados).map(([id, t]) => (
                      <p key={id} className="small casa-destacado" style={{ ['--autor' as string]: persona(id)?.color }}>
                        <Mini persona={persona(id)} size={20} /> {t}
                      </p>
                    ))}
                </>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  El domingo, la IA resume lo que ha hecho cada uno — lo grande y lo que no se ve.
                </p>
              )}
              <button type="button" className="btn btn-sm" disabled={!!ia || bal.total === 0} onClick={() => void pedirCronica()}>
                <IconSparkle size={16} /> {ia === 'cronica' ? 'Escribiendo…' : cronica ? 'Reescribir' : 'Escribir la crónica'}
              </button>
            </section>
          </>
        )}
      </div>

      {!vacio && (
        <button type="button" className="fab casa-fab" aria-label="Registrar tarea extra" onClick={() => setExtra(true)}>
          <IconPlus size={22} />
          <span>Extra</span>
        </button>
      )}

      {drag && (
        <div className="casa-fantasma" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
          {drag.item.titulo}
          {drag.destino && destinoValido(drag.destino) && <small> → {dayName(drag.destino, true)} {dayNumber(drag.destino)}</small>}
        </div>
      )}

      {item && (
        <TareaSheet
          item={item}
          personas={personas}
          yo={yo}
          hoy={hoy}
          dias={semana.dias.map((d) => d.fecha)}
          ultima={item.tareaId ? ultimaVez(doc.registros, item.tareaId) : undefined}
          onCompletar={(quien) => {
            guardarRegistros([completar(item, quien)]);
            setAbierto(null);
          }}
          onDeshacer={() => {
            guardarRegistros([deshacer(item)]);
            setAbierto(null);
          }}
          onMover={(f) => {
            moverA(item, f);
            setAbierto(null);
          }}
          onKudos={() => guardarRegistros([alternarKudos(item, yo)])}
          onBorrar={
            item.cadencia === 'extra'
              ? () => {
                  casa.borrarRegistro(item.id);
                  setAbierto(null);
                }
              : undefined
          }
          onClose={() => setAbierto(null)}
        />
      )}

      {extra && (
        <ExtraSheet
          yo={yo}
          personas={personas}
          pendientes={pendientesHoy}
          onApuntar={(r) => guardarRegistros([r])}
          onCompletarVarias={(items, extras) => guardarRegistros([...items.map((i) => completar(i, yo)), ...extras])}
          onNuevaTarea={(t, r) => {
            casa.guardarTareas([t]);
            guardarRegistros([r]);
          }}
          onClose={() => setExtra(false)}
        />
      )}

      {tienda && (
        <TiendaSheet
          personas={personas}
          yo={yo}
          registros={doc.registros}
          recompensas={doc.recompensas}
          canjes={doc.canjes}
          onCanjear={(c) => {
            casa.canjear(c);
            setAviso({ texto: `${persona(c.quien)?.name} ha canjeado «${c.titulo}». ¡Disfrutadlo!` });
            setTienda(false);
          }}
          onClose={() => setTienda(false)}
        />
      )}
    </>
  );
}

