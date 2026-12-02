import { createContext, useContext } from 'react';

export type Tab = 'inicio' | 'cocina' | 'planes' | 'gastos' | 'casa';
export type SeccionCocina = 'semana' | 'comidas' | 'compra';

export interface NavValue {
  /** Cambia de pestana. Para Cocina se puede indicar la parte que se abre. */
  irA: (tab: Tab, seccion?: SeccionCocina) => void;
  /** Ajustes ya no es una pestana: se abre desde los avatares. */
  abrirAjustes: () => void;
  /** El asistente de menus (planificar la semana con IA). */
  abrirAsistente: () => void;
}

export const NavCtx = createContext<NavValue | null>(null);

export function useNav(): NavValue {
  const ctx = useContext(NavCtx);
  if (!ctx) throw new Error('useNav fuera de NavCtx');
  return ctx;
}
