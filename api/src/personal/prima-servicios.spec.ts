import { prepararPrima, seCruzanPeriodos } from './prima-servicios';
import { validarPeriodo } from './personal.reglas';
const empleado = { ingreso: '2026-01-01' };
const d = { desde: '2026-07-01', hasta: '2026-12-31', fechaProgramada: '2026-12-20', salarioBase: '1750905', auxilioTransporte: '249095', otrosSalariales: '0', dias: '180', revisado: true };
describe('Prima de servicios', () => {
  it('incluye auxilio en la base y calcula medio salario para un semestre sin aportes salariales', () => {
    const p = validarPeriodo(prepararPrima(d, empleado));
    expect(p.totalCentavos).toBe(100000000);
    expect(p.conceptos).toHaveLength(1);
    expect(p.prima.baseCentavos).toBe(200000000);
    expect(p.conceptos[0].cantidad).toBe(180);
  });
  it('permite una liquidación proporcional con factores salariales revisados', () => {
    const p = prepararPrima({ ...d, desde: '2026-09-09', dias: 112, otrosSalariales: '100000' }, empleado);
    expect(p.conceptos[0].monto).toBe('653333.33');
  });
  it.each([{ dias: 181 }, { dias: true }, { dias: 1.5 }, { salarioBase: '-1' }, { desde: '2026-06-30' }, { hasta: '2027-01-01' }])('rechaza datos inválidos %o', cambio => {
    expect(() => prepararPrima({ ...d, ...cambio }, empleado)).toThrow();
  });
  it('no liquida antes del ingreso ni más días que el intervalo', () => {
    expect(() => prepararPrima(d, { ingreso: '2026-09-09' })).toThrow();
    expect(() => prepararPrima({ ...d, desde: '2026-12-01', dias: 31 }, empleado)).toThrow();
  });
  it('no bloquea nómina del mismo semestre y sí evita primas duplicadas', () => {
    const p = prepararPrima(d, empleado);
    expect(seCruzanPeriodos({ desde: '2026-11-01', hasta: '2026-11-15' }, p)).toBe(false);
    expect(seCruzanPeriodos(p, p)).toBe(true);
    expect(seCruzanPeriodos({ ...p, desde: '2026-01-01', hasta: '2026-06-30' }, p)).toBe(false);
  });
  it('conserva el límite de 32 días en nómina y exige revisión', () => {
    const p = prepararPrima(d, empleado);
    expect(() => validarPeriodo({ ...p, tipoPeriodo: undefined })).toThrow();
    expect(() => validarPeriodo({ ...p, revisado: false })).toThrow();
  });
});

import { PersonalService } from './personal.service';
import { CONCEPTOS_NOMINA } from './conceptos-nomina';
describe('Registro de prima integrado con obligaciones', () => {
  const a = { id: 1, empresaId: 2, sucursalId: 3 };
  function servicio(existentes: any[] = []) {
    const tx = { cuentaAdministrativa: { create: jest.fn().mockResolvedValue({ id: 41 }) } };
    const store: any = { preparar: jest.fn(), obtener: jest.fn().mockResolvedValue({ id: 'empleado', datos: empleado }),
      bloquear: jest.fn(), listar: jest.fn(async (_a, tipo) => tipo === 'PERIODO' ? existentes : []),
      crear: jest.fn(async (_a, tipo, datos) => ({ id: 'prima', tipo, datos, estado: 'PENDIENTE' })),
      actualizar: jest.fn(async (_a, p, datos) => ({ ...p, datos })), evento: jest.fn(),
      prisma: { $transaction: (fn: any) => fn(tx) } };
    const s = new PersonalService(store, undefined as any);
    jest.spyOn(s, 'catalogoNomina').mockResolvedValue({ version: 0, conceptos: CONCEPTOS_NOMINA });
    return { s, store, tx };
  }
  it('registra la obligación sin pago ni descuento de inventario, aislada por empresa y sede', async () => {
    const { s, tx } = servicio([{ datos: { desde: '2026-11-01', hasta: '2026-11-15' } }]);
    const p = await s.prima(a, { ...d, empleadoId: 'empleado' });
    expect(p.datos).toMatchObject({ tipoPeriodo: 'PRIMA', pagadoCentavos: 0, cuentaNetoId: 41, totalCentavos: 100000000 });
    expect(tx.cuentaAdministrativa.create).toHaveBeenCalledTimes(1);
    expect(tx.cuentaAdministrativa.create.mock.calls[0][0].data).toMatchObject({ empresaId: 2, sucursalId: 3, tipo: 'PAGAR', categoria: 'NOMINA', monto: 1000000, saldo: 1000000 });
  });
  it('rechaza otra prima del mismo intervalo dentro del bloqueo transaccional', async () => {
    const { s, store, tx } = servicio([{ datos: { ...d, tipoPeriodo: 'PRIMA' } }]);
    await expect(s.prima(a, { ...d, empleadoId: 'empleado' })).rejects.toThrow('se cruza');
    expect(store.bloquear).toHaveBeenCalled();
    expect(tx.cuentaAdministrativa.create).not.toHaveBeenCalled();
  });
  it('no permite enviar metadatos de prima por el registro ordinario', async () => {
    const { s } = servicio();
    await expect(s.periodo(a, { ...d, tipoPeriodo: 'PRIMA' })).rejects.toThrow('preparación');
  });
});

describe('Corrección de prima antes del pago', () => {
  const a = { id: 1, empresaId: 2, sucursalId: 3 };
  function montar(pagado = 0, abonos: any[] = []) {
    const datos = { ...validarPeriodo(prepararPrima(d, empleado)), empleadoId: 'e', pagadoCentavos: pagado, cuentaNetoId: 41 };
    const p = { id: 'p', tipo: 'PERIODO', datos, estado: 'PENDIENTE' };
    const cuenta = { id: 41, monto: 1000000, saldo: 1000000, abonos, anulada: false };
    const tx = { cuentaAdministrativa: { findFirst: jest.fn().mockResolvedValue(cuenta), update: jest.fn() } };
    const store: any = { preparar: jest.fn(), bloquear: jest.fn(), obtener: jest.fn(async (_a, _id, tipo) => tipo === 'PERIODO' ? p : { id: 'e', datos: empleado }),
      listar: jest.fn(async (_a, tipo) => tipo === 'PERIODO' ? [p] : []), actualizar: jest.fn(async (_a, p, datos) => ({ ...p, datos })), evento: jest.fn(), prisma: { $transaction: (fn: any) => fn(tx) } };
    const s = new PersonalService(store, undefined as any);
    jest.spyOn(s, 'catalogoNomina').mockResolvedValue({ version: 0, conceptos: CONCEPTOS_NOMINA });
    return { s, store, tx };
  }
  it('corrige base y cuenta en la misma transacción, conservando trazabilidad', async () => {
    const { s, store, tx } = montar();
    const p = await s.editarPrima(a, 'p', { ...d, otrosSalariales: '100000' });
    expect(p.datos.totalCentavos).toBe(105000000);
    expect(tx.cuentaAdministrativa.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ monto: 1050000, saldo: 1050000 }) }));
    expect(store.evento).toHaveBeenCalledWith(a, 'p', 'EDITAR_PRIMA', expect.objectContaining({ anteriorCentavos: 100000000, nuevoCentavos: 105000000 }), tx);
  });
  it('no altera una prima con pagos', async () => {
    const { s, tx } = montar(100);
    await expect(s.editarPrima(a, 'p', d)).rejects.toThrow('sin pagos');
    expect(tx.cuentaAdministrativa.update).not.toHaveBeenCalled();
  });
  it('no altera una cuenta con abonos o inconsistencias', async () => {
    const { s, tx } = montar(0, [{ id: 1 }]);
    await expect(s.editarPrima(a, 'p', d)).rejects.toThrow('conciliación');
    expect(tx.cuentaAdministrativa.update).not.toHaveBeenCalled();
  });
});
