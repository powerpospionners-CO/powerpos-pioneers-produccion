import { motivoMerma, resumirMermas } from './mermas';

describe('Mermas', () => {
  it('valida el motivo solo en salidas', () => {
    expect(motivoMerma('SALIDA', 'VENCIDO')).toBe('VENCIDO');
    expect(motivoMerma('ENTRADA', '')).toBeNull();
    expect(() => motivoMerma('ENTRADA', 'VENCIDO')).toThrow('solo aplica a salidas');
    expect(() => motivoMerma('SALIDA', 'PERDIDO')).toThrow('inválido');
  });
  it('suma el costo por motivo e insumo y separa lo que no tiene costo', () => {
    const r = resumirMermas([
      { tipo: 'INSUMO', id: 1, nombre: 'Carne', unidad: 'g', cantidad: 500, costoUnitario: 30, motivo: 'VENCIDO' },
      { tipo: 'INSUMO', id: 1, nombre: 'Carne', unidad: 'g', cantidad: 200, costoUnitario: 30, motivo: 'ERROR_PREPARACION' },
      { tipo: 'PRODUCTO', id: 9, nombre: 'Gaseosa', unidad: 'und', cantidad: 2, costoUnitario: null, motivo: 'DANADO' },
    ]);
    expect(r.total).toBe(21000);
    expect(r.porMotivo.map((m) => [m.etiqueta, m.costo])).toEqual([['Vencido', 15000], ['Error de preparación', 6000], ['Dañado', 0]]);
    expect(r.items[0]).toMatchObject({ nombre: 'Carne', cantidad: 700, costo: 21000, motivos: { VENCIDO: 500, ERROR_PREPARACION: 200 } });
    expect(r.items[1]).toMatchObject({ nombre: 'Gaseosa', sinCosto: true });
  });
});
