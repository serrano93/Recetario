import type { AppData } from '../types.js';
import { merge } from './merge.js';
import type { Estado } from './servidor.js';

/**
 * Las reglas de la sincronización, sin React ni red para poder probarlas.
 *
 * El servidor es la copia buena. Este móvil solo manda cuando tiene cambios sin
 * enviar; si no los tiene, se queda con lo que diga el servidor.
 */

export interface Marca {
  /** Versión del servidor sobre la que está construido lo de este móvil. */
  version: number | null;
  /** Hay cambios aquí que el servidor no tiene. */
  pendiente: boolean;
  /** Además, hay que sustituir el recetario entero (importar, restaurar...). */
  reemplazar: boolean;
}

export interface Puerto {
  datos: () => AppData;
  /** Cuenta ediciones locales: sirve para saber si hubo alguna mientras se enviaba. */
  ediciones: () => number;
  marca: () => Marca;
  guardar: (data: AppData | null, marca: Marca) => void;
  traer: (version: number | null) => Promise<Estado>;
  enviar: (data: AppData, base: number | null, reemplazar: boolean) => Promise<Estado>;
}

/** Una vuelta de sincronización. Devuelve true si queda algo por enviar. */
export async function sincronizarUnaVez(p: Puerto): Promise<boolean> {
  const marca = p.marca();

  if (!marca.pendiente) {
    const antes = p.ediciones();
    const estado = await p.traer(marca.version);
    if (estado.sinCambios) return false;
    // Servidor vacío: este móvil pone la primera copia.
    if (!estado.data) {
      p.guardar(null, { version: null, pendiente: true, reemplazar: false });
      return true;
    }
    // Si se ha editado mientras llegaba, no se pisa: se envía y el servidor fusiona.
    if (p.ediciones() !== antes) return true;
    p.guardar(estado.data, { version: estado.version, pendiente: false, reemplazar: false });
    return false;
  }

  const antes = p.ediciones();
  const estado = await p.enviar(p.datos(), marca.version, marca.reemplazar);
  if (!estado.data) throw new Error('El servidor no ha devuelto los datos.');

  if (p.ediciones() === antes) {
    p.guardar(estado.data, { version: estado.version, pendiente: false, reemplazar: false });
    return false;
  }
  // Hubo cambios mientras se enviaba: se conserva lo de aquí, sin avanzar la
  // versión base, para que el siguiente envío se fusione en vez de pisar.
  p.guardar(merge(estado.data, p.datos()), { ...p.marca(), version: marca.version, pendiente: true });
  return true;
}
