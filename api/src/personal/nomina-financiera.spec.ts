import { crearCuentasNomina, abonarNetoNomina } from './nomina-financiera';
import { FinancieroService } from '../financiero/financiero.service';
import { EstadosFinancierosService } from '../financiero/estados-financieros.service';

describe('Nómina, obligaciones y resultado financiero conectados', () => {
  const a = { id: 4, empresaId: 2, sucursalId: 3 };
  const p = { id: 'periodo-privado', datos: { desde: '2026-11-01', hasta: '2026-11-15', fechaProgramada: '2026-11-16', totalCentavos: 92000000, pagadoCentavos: 0, conceptos: [
    { tipo: 'DEVENGADO', nombre: 'Salario', montoCentavos: 100000000 },
    { tipo: 'DEDUCCION', nombre: 'Salud', montoCentavos: 4000000 },
    { tipo: 'DEDUCCION', nombre: 'Pensión', montoCentavos: 4000000 },
  ] } };
  it('causa el bruto sin inventar efectivo, paga el neto una sola vez y conserva las deducciones pendientes', async () => {
    const fecha = new Date('2026-11-16T12:00:00Z');
    const cuentas: any[] = [], abonos: any[] = [];
    const movimientos = [{ id: 20, tipo: 'EGRESO', categoria: 'NOMINA', monto: 920000, fecha }];
    const tx: any = {
      cuentaAdministrativa: {
        create: jest.fn(async ({ data }) => { const c = { ...data, id: cuentas.length + 1, creadoEn: fecha, anulada: false, abonos: [] }; cuentas.push(c); return c; }),
        findFirst: jest.fn(async ({ where }) => cuentas.find(c => c.id === where.id && c.empresaId === where.empresaId && c.sucursalId === where.sucursalId && c.documento === where.documento)),
        update: jest.fn(async ({ where, data }) => { const c = cuentas.find(x => x.id === where.id); c.saldo -= data.saldo.decrement; }),
        findMany: jest.fn(async () => cuentas),
      },
      abonoAdministrativo: {
        create: jest.fn(async ({ data }) => { abonos.push(data); cuentas.find(c => c.id === data.cuentaId).abonos.push(data); }),
        findMany: jest.fn(async () => abonos),
      },
      movimientoFinanciero: { findMany: jest.fn(async () => movimientos) },
      pedido: { findMany: jest.fn(async () => []) },
      operacionVentaCaja: { findMany: jest.fn(async () => []) },
      producto: { findMany: jest.fn(async () => []) },
      saldoInicialCuenta: { findUnique: jest.fn(async () => null) },
    };
    const ids = await crearCuentasNomina(tx, a, p);
    expect(cuentas.reduce((n, c) => n + c.monto, 0)).toBe(1000000);
    expect(ids.cuentasDeduccionesIds).toHaveLength(2);
    await abonarNetoNomina(tx, a, { ...p, datos: { ...p.datos, ...ids } }, 20, 92000000, 'clave-privada');
    expect(cuentas[0].saldo).toBe(0);
    expect(cuentas.slice(1).reduce((n, c) => n + c.saldo, 0)).toBe(80000);
    expect(abonos).toHaveLength(1);
    const resumen = await new FinancieroService(tx).resumenFinanciero(2, '2026-11-01', '2026-11-30');
    expect(resumen).toMatchObject({ totalEgresos: 920000, obligacionesGastos: 1000000, abonosGastos: 920000, egresosDevengados: 1000000, utilidad: -1000000 });
    const estados = await new EstadosFinancierosService(tx).obtener(2, '2026-11-01', '2026-11-30');
    expect(estados.resultado).toMatchObject({ gastos: 1000000, resultadoNeto: -1000000 });
    expect(estados.balance.cuentasPorPagar).toBe(80000);
    expect(estados.flujo).toMatchObject({ salidas: 920000, neto: -920000 });
    await expect(abonarNetoNomina(tx, a, { ...p, datos: { ...p.datos, ...ids } }, 21, 92000000, 'otra-clave')).rejects.toThrow('conciliación');
    expect(abonos).toHaveLength(1);
  });
  it('no crea obligaciones ni modifica saldos al leer o pagar expedientes históricos sin vínculo', async () => {
    await abonarNetoNomina({}, a, p, 10, 100, 'clave');
  });
});
