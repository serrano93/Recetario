import { useMemo } from 'react';
import type { Pieza, Proyecto } from '../types.js';
import { useStore } from '../store.js';
import { conLapidas, sellar } from './merge.js';
import { eventosTrasCambiar } from './planes.js';
import { borrarFoto } from './imagen.js';
import { newId } from './validate.js';

/** Alta, edicion y borrado de planes y de lo que contienen. */
export function usePlanes() {
  const { data, update } = useStore();

  return useMemo(() => {
    const crearProyecto = (nuevo: Omit<Proyecto, 'id' | 'estado' | 'color'> & Partial<Pick<Proyecto, 'estado' | 'color'>>): Proyecto => {
      const proyecto: Proyecto = { estado: 'idea', color: 'oliva', ...nuevo, id: newId('pr') };
      update((prev) => {
        const { events, eventoId } = eventosTrasCambiar(prev.events, proyecto);
        const final = sellar({ ...proyecto, eventoId });
        proyecto.eventoId = eventoId;
        return {
          ...prev,
          events: events.map((e) => (e.id === eventoId ? sellar(e) : e)),
          proyectos: [...(prev.proyectos ?? []), final],
        };
      });
      return proyecto;
    };

    /** Edita un plan. Si es un viaje, mantiene al dia el plan que bloquea las comidas. */
    const editarProyecto = (id: string, cambios: Partial<Proyecto>) =>
      update((prev) => {
        const actual = (prev.proyectos ?? []).find((p) => p.id === id);
        if (!actual) return prev;
        const nuevo = { ...actual, ...cambios };
        const { events, eventoId } = eventosTrasCambiar(prev.events, nuevo);
        const huboEvento = prev.events.some((e) => e.id === actual.eventoId);
        const final = sellar({ ...nuevo, eventoId });
        return {
          ...prev,
          events: events.map((e) => (e.id === eventoId ? sellar(e) : e)),
          proyectos: (prev.proyectos ?? []).map((p) => (p.id === id ? final : p)),
          // Si el viaje deja de bloquear comidas, el plan vinculado se borra con lapida.
          deleted: huboEvento && !eventoId ? conLapidas(prev, [actual.eventoId!]) : prev.deleted,
        };
      });

    /** Borra un plan con todo lo suyo: piezas, plan de comidas vinculado y fotos. */
    const borrarProyecto = (id: string) => {
      const fotos: string[] = [];
      update((prev) => {
        const p = (prev.proyectos ?? []).find((x) => x.id === id);
        if (!p) return prev;
        const piezas = (prev.piezas ?? []).filter((z) => z.proyectoId === id);
        fotos.push(...piezas.map((z) => z.imagen).filter((u): u is string => !!u), ...(p.portada ? [p.portada] : []));
        const ids = [id, ...piezas.map((z) => z.id), ...(p.eventoId ? [p.eventoId] : [])];
        return {
          ...prev,
          proyectos: (prev.proyectos ?? []).filter((x) => x.id !== id),
          piezas: (prev.piezas ?? []).filter((z) => z.proyectoId !== id),
          events: prev.events.filter((e) => e.id !== p.eventoId),
          // Los gastos se quedan (es dinero real) pero dejan de apuntar a un plan que ya no existe.
          gastos: (prev.gastos ?? []).map((g) => (g.proyecto === id ? sellar({ ...g, proyecto: undefined }) : g)),
          deleted: conLapidas(prev, ids),
        };
      });
      fotos.forEach((u) => void borrarFoto(u));
    };

    const guardarPieza = (pieza: Pieza) =>
      update((prev) => {
        const lista = prev.piezas ?? [];
        const sellada = sellar(pieza);
        return {
          ...prev,
          piezas: lista.some((z) => z.id === pieza.id) ? lista.map((z) => (z.id === pieza.id ? sellada : z)) : [...lista, sellada],
        };
      });

    const guardarPiezas = (piezas: Pieza[]) =>
      update((prev) => ({ ...prev, piezas: [...(prev.piezas ?? []), ...piezas.map((z) => sellar(z))] }));

    const borrarPieza = (pieza: Pieza) => {
      update((prev) => ({
        ...prev,
        piezas: (prev.piezas ?? []).filter((z) => z.id !== pieza.id),
        deleted: conLapidas(prev, [pieza.id]),
      }));
      if (pieza.imagen) void borrarFoto(pieza.imagen);
    };

    const alternarHecho = (pieza: Pieza) => guardarPieza({ ...pieza, hecho: pieza.hecho ? undefined : true });

    return { data, crearProyecto, editarProyecto, borrarProyecto, guardarPieza, guardarPiezas, borrarPieza, alternarHecho };
  }, [data, update]);
}
