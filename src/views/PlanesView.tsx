import { Cabecera } from '../components/Cabecera.js';

/** Pantalla de Planes. La construye la fase 4; por ahora solo marca el sitio. */
export function PlanesView() {
  return (
    <>
      <Cabecera oscura titulo={<>Nuestros <em>planes</em></>} />
      <div className="view">
        <p className="empty">Aquí vivirán los viajes, la casa y las ideas para hacer juntos.</p>
      </div>
    </>
  );
}
