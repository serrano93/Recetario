import { describe, expect, it } from 'vitest';
import { textoSobre } from './color.js';

describe('textoSobre', () => {
  it('blanco sobre fondos oscuros y negro sobre claros', () => {
    expect(textoSobre('#3a4425')).toBe('#ffffff');
    expect(textoSobre('#b4532f')).toBe('#ffffff');
    expect(textoSobre('#f0b79e')).toBe('#121212');
    expect(textoSobre('#ffffff')).toBe('#121212');
  });

  it('con un valor raro no rompe', () => {
    expect(textoSobre('rojo')).toBe('#ffffff');
  });
});
