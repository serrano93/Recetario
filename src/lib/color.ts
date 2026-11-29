/**
 * Color de texto legible sobre un fondo cualquiera (#rrggbb).
 * Los colores de las personas los elige el usuario, asi que no se puede
 * suponer que el blanco se lea encima.
 */
export function textoSobre(fondo: string): '#ffffff' | '#121212' {
  const m = /^#?([0-9a-f]{6})$/i.exec(fondo.trim());
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contraste con blanco = 1.05 / (l + .05); con negro = (l + .05) / .0585.
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.0585 ? '#ffffff' : '#121212';
}
