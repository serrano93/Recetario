import { describe, expect, it } from 'vitest';
import { leerCronica, leerEntrada, leerEstimacion, leerPlan, mensajesPlanificador } from './casaIA.js';
import type { PeticionPlan } from './casaIA.js';

const plan: PeticionPlan = {
  lunes: '2026-11-30',
  dias: ['2026-12-02', '2026-12-03'],
  personas: [
    { id: 'javi', nombre: 'Javi', fuera: ['2026-12-03'] },
    { id: 'andrea', nombre: 'Andrea', fuera: [] },
  ],
  tareas: [
    { id: 'a', nombre: 'Baños', minutos: 30, pereza: 2, puntos: 60, vence: '2026-12-02' },
    { id: 'b', nombre: 'Aspirar', minutos: 20, pereza: 1.5, puntos: 30, vence: '2026-12-03' },
  ],
  cargaFija: {},
  llevan: { javi: 10, andrea: 0 },
};

describe('estimador', () => {
  it('convierte la respuesta en una tarea del catalogo', () => {
    const e = leerEstimacion('```json\n{"nombre":"Limpiar filtros del aire","minutos_estimados":25,"multiplicador_pereza":1.4,"frecuencia_dias":90,"zona_casa":"salon"}\n```');
    expect(e).toEqual({ nombre: 'Limpiar filtros del aire', minutos: 25, pereza: 1.5, cadaDias: 90, cadencia: 'periodica', zona: 'salon' });
  });

  it('una frecuencia de 5 dias es semanal', () => {
    expect(leerEstimacion('{"minutos_estimados":5,"frecuencia_dias":5,"zona_casa":"x"}', 'Algo')?.cadencia).toBe('semanal');
  });

  it('sin minutos no sirve', () => {
    expect(leerEstimacion('{"nombre":"x"}')).toBeNull();
  });
});

describe('planificador', () => {
  it('el prompt lleva el schema y las restricciones', () => {
    const [sys, user] = mensajesPlanificador(plan);
    expect(sys.content).toContain('"asignaciones"');
    expect(user.content).toContain('fuera: 2026-12-03');
  });

  it('descarta ids inventados, repetidos, fechas fuera y personas que estan de viaje', () => {
    const r = leerPlan(
      JSON.stringify({
        asignaciones: [
          { tarea_id: 'a', fecha: '2026-12-02', persona_id: 'javi' },
          { tarea_id: 'a', fecha: '2026-12-03', persona_id: 'andrea' },
          { tarea_id: 'b', fecha: '2026-12-03', persona_id: 'javi' },
          { tarea_id: 'zz', fecha: '2026-12-02', persona_id: 'andrea' },
        ],
        resumen: 'Ok',
      }),
      plan,
    );
    expect(r.asignaciones).toEqual([{ tareaId: 'a', fecha: '2026-12-02', persona: 'javi' }]);
    expect(r.avisos).toHaveLength(1);
  });
});

describe('entrada rapida', () => {
  it('solo marca ids que existian y limpia los extras', () => {
    const r = leerEntrada(
      '{"completadas":["p1","inventado","p1"],"extras":[{"titulo":"Ordenar un cajón","minutos":10,"pereza":1,"zona":"dormitorio"},{"titulo":"","minutos":5}]}',
      { frase: 'x', pendientes: [{ id: 'p1', titulo: 'Lavavajillas' }] },
    );
    expect(r.completadas).toEqual(['p1']);
    expect(r.extras).toEqual([{ titulo: 'Ordenar un cajón', minutos: 10, pereza: 1, zona: 'dormitorio' }]);
  });
});

describe('cronista', () => {
  it('se queda solo con los destacados de personas reales', () => {
    const p = { lunes: '2026-11-30', salud: 90, diasBonus: 3, personas: [{ id: 'javi', nombre: 'Javi', puntos: 1, minutos: 1, micro: 1, tareas: 1, kudosRecibidos: 0, destacadas: [], constancia: [], extras: [] }] };
    const c = leerCronica('{"titulo":"Semana redonda","texto":"Hola","destacados":{"javi":"Bien","otro":"x"}}', p);
    expect(c?.destacados).toEqual({ javi: 'Bien' });
    expect(leerCronica('{"titulo":"x"}', p)).toBeNull();
  });
});
