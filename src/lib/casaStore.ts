import { useCallback, useMemo, useState } from 'react';
import type { CanjeCasa, CronicaCasa, PausaCasa, RecompensaCasa, RegistroCasa, TareaCasa } from '../types.js';
import { useStore } from '../store.js';
import { conLapidas, sellar } from './merge.js';
import { CATALOGO_BASE, ejemplo, RECOMPENSAS_BASE, soloRegistro } from './casa.js';
import { today } from './dates.js';

/** Lo que usa la pestaña Casa, sea de verdad o de ejemplo. */
export interface DocCasa {
  tareas: TareaCasa[];
  registros: RegistroCasa[];
  recompensas: RecompensaCasa[];
  canjes: CanjeCasa[];
  cronicas: CronicaCasa[];
  pausas: PausaCasa[];
}

const upsert = <T extends { id: string }>(lista: T[], nuevos: T[]): T[] => {
  const porId = new Map(lista.map((x) => [x.id, x]));
  for (const n of nuevos) porId.set(n.id, n);
  return [...porId.values()];
};

/**
 * Alta, edicion y borrado de la casa.
 *
 * Con `demo` todo vive en memoria: sirve para enseñar la pestaña con una
 * semana realista sin ensuciar los datos compartidos. Sin `demo`, va al
 * documento sincronizado como el resto de la app (con sellos y lapidas).
 */
export function useCasa() {
  const { data, update } = useStore();
  const [demo, setDemo] = useState<DocCasa | null>(null);

  const real: DocCasa = useMemo(
    () => ({
      tareas: data.tareasCasa ?? [],
      registros: data.registrosCasa ?? [],
      recompensas: data.recompensasCasa?.length ? data.recompensasCasa : RECOMPENSAS_BASE,
      canjes: data.canjesCasa ?? [],
      cronicas: data.cronicasCasa ?? [],
      pausas: data.pausasCasa ?? [],
    }),
    [data.tareasCasa, data.registrosCasa, data.recompensasCasa, data.canjesCasa, data.cronicasCasa, data.pausasCasa],
  );

  const doc = demo ?? real;

  /** Aplica un cambio. `borrados` deja lapida en los datos reales. */
  const mutar = useCallback(
    (fn: (d: DocCasa) => DocCasa, borrados: string[] = []) => {
      if (demo) {
        setDemo((d) => (d ? fn(d) : d));
        return;
      }
      update((prev) => {
        const actual: DocCasa = {
          tareas: prev.tareasCasa ?? [],
          registros: prev.registrosCasa ?? [],
          recompensas: prev.recompensasCasa ?? [],
          canjes: prev.canjesCasa ?? [],
          cronicas: prev.cronicasCasa ?? [],
          pausas: prev.pausasCasa ?? [],
        };
        const n = fn(actual);
        return {
          ...prev,
          tareasCasa: n.tareas,
          registrosCasa: n.registros,
          recompensasCasa: n.recompensas,
          canjesCasa: n.canjes,
          cronicasCasa: n.cronicas,
          pausasCasa: n.pausas,
          deleted: borrados.length ? conLapidas(prev, borrados) : prev.deleted,
        };
      });
    },
    [demo, update],
  );

  return useMemo(
    () => ({
      doc,
      demo: demo !== null,
      entrarDemo: () => {
        const e = ejemplo(today(), data.people);
        setDemo({ tareas: e.tareas, registros: e.registros, recompensas: RECOMPENSAS_BASE, canjes: e.canjes, cronicas: [], pausas: [] });
      },
      salirDemo: () => setDemo(null),
      /** Crea o actualiza registros (completar, mover, gracias...). */
      guardarRegistros: (regs: RegistroCasa[]) =>
        mutar((d) => ({ ...d, registros: upsert(d.registros, regs.map((r) => sellar(soloRegistro(r)))) })),
      borrarRegistro: (id: string) => mutar((d) => ({ ...d, registros: d.registros.filter((r) => r.id !== id) }), [id]),
      guardarTareas: (tareas: TareaCasa[]) => mutar((d) => ({ ...d, tareas: upsert(d.tareas, tareas.map((x) => sellar(x))) })),
      /**
       * Edita una tarea del catalogo. Lo pendiente de hoy en adelante se pone al
       * dia (nombre, minutos, pereza, zona); lo ya hecho no se toca.
       */
      editarTarea: (t: TareaCasa) =>
        mutar((d) => {
          const hoy = today();
          const pendientes = d.registros
            .filter((r) => r.tareaId === t.id && !r.hechoPor && r.fecha >= hoy)
            .map((r) => sellar({ ...r, titulo: t.nombre, minutos: t.minutos, pereza: t.pereza, zona: t.zona }));
          return { ...d, tareas: upsert(d.tareas, [sellar(t)]), registros: upsert(d.registros, pendientes) };
        }),
      /** Borra una tarea y lo que tenia pendiente. El historial de lo hecho se queda. */
      borrarTarea: (id: string) => {
        const pendientes = doc.registros.filter((r) => r.tareaId === id && !r.hechoPor).map((r) => r.id);
        mutar(
          (d) => ({
            ...d,
            tareas: d.tareas.filter((x) => x.id !== id),
            registros: d.registros.filter((r) => !pendientes.includes(r.id)),
          }),
          [id, ...pendientes],
        );
      },
      guardarRecompensa: (r: RecompensaCasa) =>
        mutar((d) => ({ ...d, recompensas: upsert(d.recompensas.length ? d.recompensas : RECOMPENSAS_BASE, [sellar(r)]) })),
      borrarRecompensa: (id: string) =>
        mutar((d) => ({ ...d, recompensas: (d.recompensas.length ? d.recompensas : RECOMPENSAS_BASE).filter((x) => x.id !== id) }), [id]),
      empezarCatalogo: () => mutar((d) => ({ ...d, tareas: upsert(d.tareas, CATALOGO_BASE.map((x) => sellar(x))) })),
      canjear: (c: CanjeCasa) => mutar((d) => ({ ...d, canjes: [...d.canjes, sellar(c)] })),
      borrarCanje: (id: string) => mutar((d) => ({ ...d, canjes: d.canjes.filter((c) => c.id !== id) }), [id]),
      guardarCronica: (c: CronicaCasa) => mutar((d) => ({ ...d, cronicas: upsert(d.cronicas, [sellar(c)]) })),
      /** Un viaje: esos dias no toca nada (lo pendiente se recoloca solo al volver). */
      guardarPausa: (p: PausaCasa) => mutar((d) => ({ ...d, pausas: upsert(d.pausas, [sellar(p)]) })),
      borrarPausa: (id: string) => mutar((d) => ({ ...d, pausas: d.pausas.filter((x) => x.id !== id) }), [id]),
    }),
    [doc, demo, mutar, data.people],
  );
}
