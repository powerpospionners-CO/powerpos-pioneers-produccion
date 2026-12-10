import { aportePila, calcularAportes, CONFIG_VACIA, ibcDelMes, normalizarConfig, validarConfig } from './seguridad-social.reglas';
import { SeguridadSocialService } from './seguridad-social.service';

const COP = (n: number) => n * 100;

describe('Reglas de seguridad social', () => {
  it('redondea cada aporte al múltiplo de 100 superior', () => {
    expect(aportePila(COP(1_500_000), 0.522)).toBe(COP(7_900));
    expect(aportePila(COP(1_500_000), 12)).toBe(COP(180_000));
    expect(aportePila(COP(1_423_500), 4)).toBe(COP(57_000));
    expect(aportePila(0, 4)).toBe(0);
  });
  it('calcula los aportes de la empresa y del trabajador', () => {
    const r = calcularAportes(COP(1_500_000), 1, CONFIG_VACIA);
    expect(r.aportes).toEqual({ saludEmpresa: COP(127_500), pensionEmpresa: COP(180_000), arl: COP(7_900), caja: COP(60_000), icbf: COP(45_000), sena: COP(30_000), saludEmpleado: COP(60_000), pensionEmpleado: COP(60_000) });
    expect(r.empresaCentavos).toBe(COP(450_400));
    expect(r.empleadoCentavos).toBe(COP(120_000));
    expect(calcularAportes(COP(1_500_000), 5, CONFIG_VACIA).aportes.arl).toBe(COP(104_400));
  });
  it('exonera ICBF y SENA, y por separado la salud de la empresa, por debajo de 10 salarios mínimos', () => {
    const cfg = { sinParafiscales: true, sinSaludEmpresa: true, salarioMinimoCentavos: COP(1_423_500), riesgos: {} };
    expect(calcularAportes(COP(1_500_000), 1, cfg)).toMatchObject({ exonerado: true, sinSaludEmpresa: true, empresaCentavos: COP(247_900) });
    // Solo ICBF y SENA: la salud de la empresa sí se paga.
    const parafiscales = calcularAportes(COP(1_500_000), 1, { ...cfg, sinSaludEmpresa: false });
    expect(parafiscales).toMatchObject({ exonerado: true, sinSaludEmpresa: false, empresaCentavos: COP(375_400) });
    expect(parafiscales.aportes).toMatchObject({ icbf: 0, sena: 0, saludEmpresa: COP(127_500) });
    const alto = calcularAportes(COP(15_000_000), 1, cfg);
    expect(alto.exonerado).toBe(false);
    expect(alto.avisos[0]).toContain('10 salarios mínimos');
    // Sin el mínimo no hay con qué comparar el tope: se respeta la exoneración marcada.
    expect(calcularAportes(COP(1_500_000), 1, { ...cfg, salarioMinimoCentavos: 0 }).exonerado).toBe(true);
    expect(calcularAportes(COP(1_000_000), 1, cfg).avisos[0]).toContain('menor a un salario mínimo');
    // La configuración antigua de una sola casilla equivale a las dos.
    expect(normalizarConfig({ exonerada: true, salarioMinimoCentavos: 5 })).toMatchObject({ sinParafiscales: true, sinSaludEmpresa: true, salarioMinimoCentavos: 5 });
    expect(normalizarConfig(undefined)).toEqual(CONFIG_VACIA);
  });
  it('toma el IBC de la nómina del mes y valida la configuración', () => {
    const p = (base: number) => ({ datos: { conceptos: [{ codigoLegal: 'SALUD', baseCotizacionCentavos: base }] } });
    expect(ibcDelMes([p(COP(750_000)), p(COP(750_000))], COP(2_000_000))).toEqual({ ibcCentavos: COP(1_500_000), origen: 'NOMINA' });
    expect(ibcDelMes([], COP(2_000_000))).toEqual({ ibcCentavos: COP(2_000_000), origen: 'SALARIO' });
    expect(() => validarConfig({ salarioMinimo: 1423500, riesgos: { a: 6 } })).toThrow('I a V');
    expect(validarConfig({ salarioMinimo: 1423500, sinParafiscales: true, riesgos: { a: '3' } })).toEqual({ sinParafiscales: true, sinSaludEmpresa: false, salarioMinimoCentavos: COP(1_423_500), riesgos: { a: 3 } });
  });
});

function entorno() {
  const registros: any[] = [
    { id: 'e1', tipo: 'EMPLEADO', version: 1, datos: { nombre: 'Ana', identificacion: '1', activo: true, salarioCentavos: COP(1_500_000) } },
    { id: 'e2', tipo: 'EMPLEADO', version: 1, datos: { nombre: 'Beto', identificacion: '2', activo: true, salarioCentavos: COP(2_000_000) } },
    { id: 'e3', tipo: 'EMPLEADO', version: 1, datos: { nombre: 'Retirado', identificacion: '3', activo: false, salarioCentavos: COP(2_000_000) } },
    { id: 'p1', tipo: 'PERIODO', referenciaId: 'e1', version: 1, datos: { hasta: '2026-11-30', conceptos: [
      { tipo: 'DEVENGADO', montoCentavos: COP(1_500_000) },
      { tipo: 'DEDUCCION', codigoLegal: 'SALUD', montoCentavos: COP(60_000), baseCotizacionCentavos: COP(1_500_000) },
      { tipo: 'DEDUCCION', codigoLegal: 'PENSION', montoCentavos: COP(60_000), baseCotizacionCentavos: COP(1_500_000) },
    ] } },
    { id: 'p0', tipo: 'PERIODO', referenciaId: 'e1', version: 1, datos: { hasta: '2026-10-31', conceptos: [] } },
  ];
  const cuentas = [
    { id: 11, documento: 'personal-deduccion:p1:1', saldo: 60000, anulada: false },
    { id: 12, documento: 'personal-deduccion:p1:2', saldo: 60000, anulada: false },
  ];
  const movimientos: any[] = [], abonos: any[] = [];
  const db: any = {
    personalRegistro: { findFirst: jest.fn(async ({ where }: any) => registros.find((r) => r.tipo === where.tipo && r.llave === where.llave) || null) },
    cuentaAdministrativa: {
      findMany: jest.fn(async ({ where }: any) => cuentas.filter((c) => where.documento.in.includes(c.documento)).map((c) => ({ ...c }))),
      updateMany: jest.fn(async ({ where, data }: any) => { const c = cuentas.find((x) => x.id === where.id && x.saldo === where.saldo); if (!c) return { count: 0 }; c.saldo -= data.saldo.decrement; return { count: 1 }; }),
    },
    movimientoFinanciero: {
      create: jest.fn(async ({ data }: any) => { const m = { id: movimientos.length + 1, ...data }; movimientos.push(m); return m; }),
      findFirst: jest.fn(async ({ where }: any) => movimientos.find((m) => m.id === where.id) || null),
      update: jest.fn(async ({ where, data }: any) => Object.assign(movimientos.find((m) => m.id === where.id), data)),
    },
    abonoAdministrativo: { create: jest.fn(async ({ data }: any) => { abonos.push(data); return data; }) },
    saldoInicialCuenta: { findUnique: jest.fn(async () => ({ desde: new Date('2026-01-01') })) },
    $executeRaw: jest.fn(),
  };
  db.$transaction = async (fn: any) => fn(db);
  const store: any = {
    prisma: db,
    preparar: jest.fn(),
    db: (tx?: any) => tx || db,
    scope: () => ({ empresaId: 1, sucursalId: 2 }),
    abrir: (r: any) => r,
    listar: jest.fn(async (_a: any, tipo: string) => registros.filter((r) => r.tipo === tipo)),
    bloquear: jest.fn(),
    evento: jest.fn(),
    crear: jest.fn(async (_a: any, tipo: string, datos: any, o: any) => { const r = { id: `r${registros.length}`, tipo, datos, version: 1, llave: o.llave, estado: o.estado }; registros.push(r); return r; }),
    actualizar: jest.fn(async (_a: any, r: any, datos: any) => { r.datos = datos; r.version++; return r; }),
  };
  return { s: new SeguridadSocialService(store), db, cuentas, movimientos, abonos, registros };
}
const admin = { id: 9, empresaId: 1, sucursalId: 2, rol: 'ADMIN_EMPRESA' };

describe('Planilla de seguridad social', () => {
  it('liquida el mes con la nómina registrada y el salario de quien no tiene nómina', async () => {
    const { s } = entorno();
    const r = await s.liquidar(admin, '2026-11');
    expect(r.filas.map((f: any) => f.nombre)).toEqual(['Ana', 'Beto']);
    expect(r.filas[0]).toMatchObject({ origenIbc: 'NOMINA', ibcCentavos: COP(1_500_000), retenidoCentavos: COP(120_000), noRetenidoCentavos: 0 });
    expect(r.filas[1]).toMatchObject({ origenIbc: 'SALARIO', ibcCentavos: COP(2_000_000), retenidoCentavos: 0, noRetenidoCentavos: COP(160_000) });
    expect(r.totales.porPagarDeduccionesCentavos).toBe(COP(120_000));
    expect(r.totalPlanillaCentavos).toBe(r.totales.empresaCentavos + r.totales.empleadoCentavos);
    const ajustado = await s.liquidar(admin, '2026-11', { e2: 1_000_000 });
    expect(ajustado.filas[1]).toMatchObject({ origenIbc: 'AJUSTE', ibcCentavos: COP(1_000_000) });
    await expect(s.liquidar(admin, '2026-13')).rejects.toThrow('mes válido');
  });
  it('registra el pago: abona las deducciones y el aporte de la empresa como gasto, una sola vez', async () => {
    const { s, cuentas, movimientos, abonos } = entorno();
    await expect(s.pagar(admin, { mes: '2026-11', planilla: '9001', fechaPago: '2026-12-05' })).rejects.toThrow('Confirma');
    const liq = await s.liquidar(admin, '2026-11');
    const r = await s.pagar(admin, { mes: '2026-11', planilla: '9001', operador: 'Aportes en Línea', fechaPago: '2026-12-05', revisado: true });
    expect(cuentas.map((c) => c.saldo)).toEqual([0, 0]);
    expect(abonos).toHaveLength(2);
    expect(movimientos).toHaveLength(3);
    expect(movimientos.every((m) => m.tipo === 'EGRESO' && m.categoria === 'NOMINA' && m.comprobante === 'seguridad-social:2026-11:9001')).toBe(true);
    expect(movimientos[2].monto).toBe((liq.totales.empresaCentavos + COP(160_000)) / 100);
    expect(r).toMatchObject({ mes: '2026-11', planilla: '9001', totalPlanillaCentavos: liq.totalPlanillaCentavos });
    expect((await s.liquidar(admin, '2026-11')).pago).toMatchObject({ planilla: '9001' });
    await expect(s.pagar(admin, { mes: '2026-11', planilla: '9002', fechaPago: '2026-12-05', revisado: true })).rejects.toThrow('ya se registró');
  });
  it('registra el total cobrado por el operador y lleva la diferencia al aporte de la empresa', async () => {
    const { s, movimientos } = entorno();
    const liq = await s.liquidar(admin, '2026-11');
    const pagado = liq.totalPlanillaCentavos / 100 + 12_300;
    const r = await s.pagar(admin, { mes: '2026-11', planilla: '9003', fechaPago: '2026-12-05', revisado: true, totalPagado: pagado });
    expect(r).toMatchObject({ totalPlanillaCentavos: pagado * 100, calculadoCentavos: liq.totalPlanillaCentavos, diferenciaCentavos: COP(12_300) });
    expect(movimientos[2].monto).toBe((liq.totales.empresaCentavos + COP(160_000) + COP(12_300)) / 100);
    expect(movimientos[2].descripcion).toContain('diferencia con lo calculado +$12.300');
    const otro = entorno();
    await expect(otro.s.pagar(admin, { mes: '2026-11', planilla: '9004', fechaPago: '2026-12-05', revisado: true, totalPagado: 1000 })).rejects.toThrow('menor que lo descontado');
    await expect(otro.s.pagar(admin, { mes: '2026-11', planilla: '9004', fechaPago: '2026-12-05', revisado: true, totalPagado: 'abc' })).rejects.toThrow('total pagado');
  });
  it('aplica una planilla registrada antes de la nómina a las deducciones que se crearon después', async () => {
    const { s, cuentas, movimientos, abonos, registros } = entorno();
    // Se registra la planilla sin periodos en noviembre: toda la parte del trabajador queda a cargo de la empresa.
    const periodo = registros.find((r) => r.id === 'p1');
    registros.splice(registros.indexOf(periodo), 1);
    const r = await s.pagar(admin, { mes: '2026-11', planilla: '77', fechaPago: '2026-12-05', revisado: true });
    expect(r.deduccionesAbonadasCentavos).toBe(0);
    const gastoAntes = movimientos[0].monto;
    await expect(s.conciliar(admin, '2026-11')).rejects.toThrow('No hay deducciones pendientes');
    // Después se crea la nómina con sus deducciones.
    registros.push(periodo);
    const c = await s.conciliar(admin, '2026-11');
    expect(cuentas.map((x) => x.saldo)).toEqual([0, 0]);
    expect(abonos).toHaveLength(2);
    expect(movimientos[0].monto).toBe(gastoAntes - 120_000);
    expect(movimientos.slice(1).reduce((n, m) => n + m.monto, 0)).toBe(120_000);
    expect(c).toMatchObject({ deduccionesAbonadasCentavos: COP(120_000), empresaCentavos: r.empresaCentavos - COP(120_000) });
    expect((await s.liquidar(admin, '2026-11')).totales.porPagarDeduccionesCentavos).toBe(0);
    await expect(s.conciliar(admin, '2026-11')).rejects.toThrow('No hay deducciones pendientes');
  });
});
