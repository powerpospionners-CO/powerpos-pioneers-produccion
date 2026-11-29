import { CONCEPTOS_NOMINA, aplicarCatalogoNomina, validarCatalogoNomina } from './conceptos-nomina';
import { validarPeriodo } from './personal.reglas';
import { PersonalService } from './personal.service';

describe('Códigos, cantidades y catálogo de nómina', () => {
  it('incluye auxilio separado y conserva código y días en la fotografía del período', () => {
    const conceptos = aplicarCatalogoNomina([
      { codigo: 'SAL001', tipo: 'DEVENGADO', monto: '1000000', cantidad: '15' },
      { codigo: 'TRA001', tipo: 'DEVENGADO', monto: '100000', cantidad: '15' },
    ], CONCEPTOS_NOMINA);
    const p = validarPeriodo({ desde: '2026-11-01', hasta: '2026-11-15', fechaProgramada: '2026-11-16', revisado: true, conceptos });
    expect(p.totalCentavos).toBe(110000000);
    expect(p.conceptos[1]).toMatchObject({ codigo: 'TRA001', nombre: 'Auxilio de transporte', cantidad: 15, unidad: 'DIA', montoCentavos: 10000000 });
  });
  it('valida duplicados y conserva salud y pensión como aportes del asistente', () => {
    expect(validarCatalogoNomina(CONCEPTOS_NOMINA)).toHaveLength(9);
    expect(() => validarCatalogoNomina([...CONCEPTOS_NOMINA, CONCEPTOS_NOMINA[0]])).toThrow('únicos');
    expect(() => validarCatalogoNomina(CONCEPTOS_NOMINA.filter(c => c.codigo !== 'SALUD'))).toThrow('salud y pensión');
    expect(() => aplicarCatalogoNomina([{ codigo: 'NOEXISTE', tipo: 'DEVENGADO' }], CONCEPTOS_NOMINA)).toThrow('activo');
    expect(() => aplicarCatalogoNomina([{ codigo: 'SAL001', tipo: 'DEDUCCION' }], CONCEPTOS_NOMINA)).toThrow('activo');
  });
  it('usa el código configurado de la empresa en los aportes sin cambiar el 4% del IBC', async () => {
    const catalogo = CONCEPTOS_NOMINA.map(c => c.codigo === 'SALUD' ? { ...c, codigo: 'EPS001' } : c);
    const store: any = { listar: jest.fn().mockResolvedValue([{ version: 2, datos: { conceptos: catalogo } }]) };
    const s = new PersonalService(store, undefined as any);
    const r = await s.prepararAportesNomina({ id: 1, empresaId: 2, sucursalId: 3 }, { baseCotizacion: '1000000' });
    expect(r.conceptos[0]).toMatchObject({ codigo: 'EPS001', codigoLegal: 'SALUD', monto: '40000.00' });
    expect(store.listar).toHaveBeenCalledWith({ id: 1, empresaId: 2, sucursalId: 3 }, 'CONFIG_CONCEPTOS', undefined, undefined);
  });
  it('rechaza cantidades negativas o con más de tres decimales sin recalcular importes', () => {
    const d = { desde: '2026-11-01', hasta: '2026-11-15', fechaProgramada: '2026-11-16', revisado: true, conceptos: [{ tipo: 'DEVENGADO', nombre: 'Horas', monto: '1000', cantidad: '-1' }] };
    expect(() => validarPeriodo(d)).toThrow('cantidad');
    expect(() => validarPeriodo({ ...d, conceptos: [{ ...d.conceptos[0], cantidad: '1.2345' }] })).toThrow('cantidad');
  });
});
