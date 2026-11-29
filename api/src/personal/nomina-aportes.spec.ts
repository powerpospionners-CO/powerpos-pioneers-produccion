import { prepararAportes } from './nomina-aportes';
import { validarPeriodo } from './personal.reglas';

describe('Aportes del trabajador y neto del comprobante', () => {
  const periodo = (conceptos: any[]) => ({ desde: '2026-11-16', hasta: '2026-11-30', fechaProgramada: '2026-11-30', revisado: true, conceptos });
  it('separa salario y auxilio y conserva los aportes en el período que se copiará al pago', () => {
    const aportes = prepararAportes({ baseCotizacion: '875452.50' });
    const p = validarPeriodo(periodo([
      { tipo: 'DEVENGADO', nombre: 'Salario', monto: '875452.50' },
      { tipo: 'DEVENGADO', nombre: 'Auxilio de transporte', monto: '124547.50' },
      ...aportes,
    ]));
    expect(p.totalCentavos).toBe(92996380);
    expect(p.conceptos.slice(2)).toEqual(expect.arrayContaining([
      expect.objectContaining({ codigoLegal: 'SALUD', montoCentavos: 3501810, baseCotizacionCentavos: 87545250 }),
      expect.objectContaining({ codigoLegal: 'PENSION', montoCentavos: 3501810 }),
    ]));
  });
  it('rechaza alterar el porcentaje y repetir el mismo aporte', () => {
    const salario = { tipo: 'DEVENGADO', nombre: 'Salario', monto: '1000000' };
    const aportes = prepararAportes({ baseCotizacion: '1000000' });
    expect(() => validarPeriodo(periodo([salario, { ...aportes[0], monto: '80000' }]))).toThrow('4%');
    expect(() => validarPeriodo(periodo([salario, aportes[0], aportes[0]]))).toThrow('duplicado');
    expect(() => prepararAportes({ baseCotizacion: '-1' })).toThrow();
  });
  it('no inventa deducciones en un pago realmente recibido completo', () => {
    expect(validarPeriodo(periodo([{ tipo: 'DEVENGADO', nombre: 'Salario', monto: '1000000' }])).totalCentavos).toBe(100000000);
  });
});
