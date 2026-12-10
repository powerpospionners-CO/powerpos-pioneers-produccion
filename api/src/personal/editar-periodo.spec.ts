import { crearCuentasNomina, abonarNetoNomina, reemplazarCuentasNomina } from './nomina-financiera';

const a = { id: 4, empresaId: 2, sucursalId: 3 };
const C = (n: number) => n * 100;
const concepto = (tipo: string, nombre: string, pesos: number) => ({ tipo, nombre, montoCentavos: C(pesos) });
const periodo = (conceptos: any[], extra: any = {}) => {
  const total = conceptos.reduce((n, c) => n + (c.tipo === 'DEVENGADO' ? 1 : -1) * c.montoCentavos, 0);
  return { id: 'p1', datos: { desde: '2026-11-16', hasta: '2026-11-30', fechaProgramada: '2026-11-30', totalCentavos: total, pagadoCentavos: 0, conceptos, ...extra } };
};

function db() {
  const cuentas: any[] = [];
  const tx: any = {
    cuentaAdministrativa: {
      create: jest.fn(async ({ data }) => { const c = { ...data, id: cuentas.length + 1, anulada: false, abonos: [] }; cuentas.push(c); return c; }),
      findFirst: jest.fn(async ({ where }) => cuentas.find((c) => c.id === where.id && c.documento === where.documento) || null),
      findMany: jest.fn(async ({ where }) => cuentas.filter((c) => where.id.in.includes(c.id))),
      update: jest.fn(async ({ where, data }) => {
        const c = cuentas.find((x) => x.id === where.id);
        if (data.saldo?.decrement !== undefined) c.saldo -= data.saldo.decrement;
        else Object.assign(c, data);
        return c;
      }),
    },
    abonoAdministrativo: { create: jest.fn(async ({ data }) => { cuentas.find((c) => c.id === data.cuentaId).abonos.push(data); }) },
  };
  return { tx, cuentas };
}

describe('Editar un periodo de nómina', () => {
  const original = [concepto('DEVENGADO', 'Salario básico', 875_453), concepto('DEDUCCION', 'Salud', 70_036), concepto('DEDUCCION', 'Pensión', 70_036)];
  const corregido = [concepto('DEVENGADO', 'Salario básico', 875_453), concepto('DEVENGADO', 'Auxilio de rodamiento', 50_000), concepto('DEDUCCION', 'Salud', 35_018), concepto('DEDUCCION', 'Pensión', 35_018)];

  it('sin pagos: ajusta el neto y reemplaza las deducciones anulando las anteriores', async () => {
    const { tx, cuentas } = db();
    const p = periodo(original);
    const anterior = { ...p, datos: { ...p.datos, ...(await crearCuentasNomina(tx, a, p)) } };
    const nuevo = periodo(corregido);
    const r = await reemplazarCuentasNomina(tx, a, anterior, nuevo);
    expect(cuentas[0]).toMatchObject({ monto: 855_417, saldo: 855_417 });
    expect(cuentas.slice(1, 3).every((c) => c.anulada && c.saldo === 0 && c.documento.includes(':editado:'))).toBe(true);
    expect(r.cuentasDeduccionesIds).toEqual([4, 5]);
    expect(cuentas.slice(3).map((c) => [c.documento, c.monto])).toEqual([['personal-deduccion:p1:2', 35_018], ['personal-deduccion:p1:3', 35_018]]);
  });

  it('ya pagado: conserva lo pagado, deja el saldo por la diferencia y no baja del valor pagado', async () => {
    const { tx, cuentas } = db();
    const p = periodo(original);
    const conCuentas = { ...p, datos: { ...p.datos, ...(await crearCuentasNomina(tx, a, p)) } };
    await abonarNetoNomina(tx, a, conCuentas, 9, p.datos.totalCentavos, 'clave');
    const pagado = { ...conCuentas, datos: { ...conCuentas.datos, pagadoCentavos: p.datos.totalCentavos } };
    await reemplazarCuentasNomina(tx, a, pagado, periodo(corregido));
    expect(cuentas[0].monto).toBe(855_417);
    expect(cuentas[0].saldo).toBeCloseTo(855_417 - 735_381, 2);
    const { tx: tx2 } = db();
    const p2 = periodo(original);
    const c2 = { ...p2, datos: { ...p2.datos, ...(await crearCuentasNomina(tx2, a, p2)) } };
    await abonarNetoNomina(tx2, a, c2, 9, p2.datos.totalCentavos, 'clave');
    const menos = periodo([concepto('DEVENGADO', 'Salario básico', 500_000)]);
    await expect(reemplazarCuentasNomina(tx2, a, { ...c2, datos: { ...c2.datos, pagadoCentavos: p2.datos.totalCentavos } }, menos)).rejects.toThrow('no puede quedar por debajo');
  });

  it('una deducción ya pagada en la planilla debe quedar igual', async () => {
    const { tx, cuentas } = db();
    const p = periodo(original);
    const anterior = { ...p, datos: { ...p.datos, ...(await crearCuentasNomina(tx, a, p)) } };
    cuentas[1].abonos.push({ monto: 70_036 });
    await expect(reemplazarCuentasNomina(tx, a, anterior, periodo(corregido))).rejects.toThrow('ya se pagó');
    const igual = [...original.slice(0, 2), concepto('DEDUCCION', 'Pensión', 35_018)];
    const r = await reemplazarCuentasNomina(tx, a, anterior, periodo(igual));
    expect(r.cuentasDeduccionesIds[0]).toBe(2);
    expect(cuentas[1].anulada).toBe(false);
    expect(cuentas[2].anulada).toBe(true);
  });
  it('periodo antiguo sin cuenta del neto: se edita y solo crea cuentas para sus deducciones', async () => {
    const { tx, cuentas } = db();
    const antiguo = periodo([concepto('DEVENGADO', 'Salario básico', 1_000_000)], { pagadoCentavos: C(1_000_000) });
    const r = await reemplazarCuentasNomina(tx, a, antiguo, periodo([concepto('DEVENGADO', 'Salario básico', 1_000_000), concepto('DEVENGADO', 'Bono', 100_000), concepto('DEDUCCION', 'Salud', 40_000)]));
    expect(r).toEqual({ cuentasDeduccionesIds: [1] });
    expect(cuentas.map((c) => [c.documento, c.monto])).toEqual([['personal-deduccion:p1:2', 40_000]]);
    await expect(reemplazarCuentasNomina(tx, a, antiguo, periodo([concepto('DEVENGADO', 'Salario básico', 1_000_000), concepto('DEDUCCION', 'Salud', 40_000)]))).rejects.toThrow('no puede quedar por debajo');
  });
});

