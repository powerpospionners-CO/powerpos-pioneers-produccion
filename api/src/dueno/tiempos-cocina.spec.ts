import { registraTiempoCocina, resumirTiempos } from './tiempos-cocina';

const t = (pedidoId: number, minutos: number, hora: number, cocinero: string, productos: string[]) => ({ pedidoId, minutos, hora, cocinero, productos });

describe('Tiempos de cocina', () => {
  it('registra solo cambios reales a cocina o listo', () => {
    expect(registraTiempoCocina('PENDIENTE', 'EN_COCINA')).toBe(true);
    expect(registraTiempoCocina('EN_COCINA', 'LISTO')).toBe(true);
    expect(registraTiempoCocina('LISTO', 'LISTO')).toBe(false);
    expect(registraTiempoCocina('LISTO', 'ENTREGADO')).toBe(false);
  });
  it('resume promedio, mediana, atrasos, horas, cocineros y platos lentos', () => {
    const r = resumirTiempos([
      t(1, 8, 12, 'Ana', ['Hamburguesa', 'Papas']),
      t(2, 20, 12, 'Ana', ['Costillas']),
      t(3, 10, 13, 'Luis', ['Hamburguesa']),
      t(4, 18, 19, 'Luis', ['Costillas', 'Costillas']),
      t(5, 25, 19, 'Luis', ['Costillas', 'Hamburguesa']),
    ], 15);
    expect(r).toMatchObject({ total: 5, promedio: 16.2, mediana: 18, atrasados: 3, porcentajeAtrasados: 60 });
    expect(r.porHora).toEqual([
      { hora: 12, cantidad: 2, promedio: 14, atrasados: 1 },
      { hora: 13, cantidad: 1, promedio: 10, atrasados: 0 },
      { hora: 19, cantidad: 2, promedio: 21.5, atrasados: 2 },
    ]);
    expect(r.porCocinero.map((c) => [c.nombre, c.cantidad, c.promedio])).toEqual([['Luis', 3, 17.7], ['Ana', 2, 14]]);
    // Costillas aparece en 3 pedidos (el repetido cuenta una vez); Papas en 1 y se descarta.
    expect(r.platosLentos.map((p) => [p.nombre, p.cantidad, p.promedio])).toEqual([['Costillas', 3, 21], ['Hamburguesa', 3, 14.3]]);
  });
  it('sin datos no divide por cero', () => {
    expect(resumirTiempos([], 15)).toMatchObject({ total: 0, promedio: null, mediana: null, porcentajeAtrasados: 0, platosLentos: [] });
  });
});
