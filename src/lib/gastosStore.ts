import type { Gasto } from '../types.js';
import { useStore } from '../store.js';
import { sellar } from './merge.js';

/**
 * Guardar un gasto, nuevo o editado. Vive aparte porque se apunta desde dos
 * sitios: la pestana Gastos y el atajo de la portada.
 */
export function useGuardarGasto(): (g: Gasto) => void {
  const { update } = useStore();
  return (g) =>
    update((prev) => {
      const lista = prev.gastos ?? [];
      const sellado = sellar(g);
      return {
        ...prev,
        gastos: lista.some((x) => x.id === g.id)
          ? lista.map((x) => (x.id === g.id ? sellado : x))
          : [...lista, sellado],
        // Guardar un pendiente es confirmarlo.
        porConfirmar: prev.porConfirmar?.filter((x) => x.id !== g.id),
      };
    });
}
