import { useState } from 'react';
import { MealsView } from './MealsView.js';
import { PlannerView } from './PlannerView.js';
import { ShoppingView } from './ShoppingView.js';

const SECCIONES = [
  { id: 'semana', texto: 'Semana', Vista: PlannerView },
  { id: 'comidas', texto: 'Comidas', Vista: MealsView },
  { id: 'compra', texto: 'Compra', Vista: ShoppingView },
] as const;

type Seccion = (typeof SECCIONES)[number]['id'];

const CLAVE = 'recetario:cocina';

/** Todo lo de comer, junto. Recuerda en que parte estabas. */
export function CocinaView() {
  const [seccion, setSeccion] = useState<Seccion>(() => {
    const guardada = localStorage.getItem(CLAVE);
    return SECCIONES.some((s) => s.id === guardada) ? (guardada as Seccion) : 'semana';
  });
  const { Vista } = SECCIONES.find((s) => s.id === seccion)!;

  const elegir = (id: Seccion) => {
    setSeccion(id);
    try {
      localStorage.setItem(CLAVE, id);
    } catch {
      // Modo privado: la proxima vez abrira en Semana.
    }
  };

  return (
    <>
      <div className="segmentos" role="group" aria-label="Sección de cocina">
        {SECCIONES.map((s) => (
          <button key={s.id} type="button" aria-pressed={seccion === s.id} onClick={() => elegir(s.id)}>
            {s.texto}
          </button>
        ))}
      </div>
      <Vista />
    </>
  );
}
