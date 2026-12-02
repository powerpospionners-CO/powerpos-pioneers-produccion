import { cuadra, libroDiario } from './contabilidad.reglas';
import { ContabilidadService } from './contabilidad.service';

const vacio = { restaurante: true, ventas: [], devoluciones: [], cobrosCredito: [], propinas: [], movimientos: [], obligaciones: [] };

describe('Libro diario', () => {
  it('arma asientos que cuadran para ventas, costo, crédito, devoluciones y propinas', () => {
    const c = libroDiario({
      ...vacio,
      ventas: [
        { fecha: '2026-11-20', total: 50000, costo: 20000, pagos: [{ metodo: 'EFECTIVO', monto: 30000 }, { metodo: 'NEQUI', monto: 20000 }] },
        { fecha: '2026-11-20', total: 40000, costo: null, pagos: [] },
      ],
      devoluciones: [{ fecha: '2026-11-21', metodo: 'EFECTIVO', monto: 5000 }],
      cobrosCredito: [{ fecha: '2026-11-21', metodo: 'TRANSFERENCIA', monto: 10000 }],
      propinas: [{ fecha: '2026-11-20', metodo: 'TARJETA', monto: 4000 }],
    });
    expect(c.map((x) => x.numero)).toEqual(['VT-00001', 'CV-00002', 'PR-00003', 'DV-00004', 'RC-00005']);
    expect(c.every(cuadra)).toBe(true);
    expect(c[0].lineas.map((l) => [l.cuenta, l.debito, l.credito])).toEqual([['110505', 30000, 0], ['111005', 20000, 0], ['130505', 40000, 0], ['414005', 0, 90000]]);
    expect(c[1]).toMatchObject({ verificar: '1 ventas sin costo registrado' });
    expect(c[2].lineas[1]).toMatchObject({ cuenta: '238095', credito: 4000 });
  });
  it('separa gastos pagados, compras por pagar y sus pagos, con la cuenta asignada si existe', () => {
    const c = libroDiario({
      ...vacio,
      restaurante: false,
      movimientos: [
        { id: 1, fecha: '2026-11-20', tipo: 'EGRESO', categoria: 'ARRIENDO', descripcion: 'Arriendo', monto: 1000000 },
        { id: 2, fecha: '2026-11-22', tipo: 'EGRESO', categoria: 'COMPRA_MERCANCIA', descripcion: 'Pago factura 12', monto: 300000, abono: true },
        { id: 3, fecha: '2026-11-22', tipo: 'INGRESO', categoria: 'OTROS', descripcion: 'Reciclaje', monto: 20000, cuenta: '425050' },
      ],
      obligaciones: [{ id: 9, fecha: '2026-11-21', categoria: 'COMPRA_MERCANCIA', descripcion: 'Factura 12', monto: 300000, cuenta: '143505' }],
      nombres: { '425050': 'Aprovechamientos' },
    });
    expect(c.every(cuadra)).toBe(true);
    expect(c.map((x) => [x.numero, x.lineas[0].cuenta, x.lineas[1].cuenta])).toEqual([
      ['EG-00001', '512010', '110505'],
      ['CP-00002', '143505', '220505'],
      ['PG-00003', '220505', '110505'],
      ['IN-00004', '110505', '425050'],
    ]);
    expect(c[3].lineas[1].nombre).toBe('Aprovechamientos');
  });
});

describe('Servicio de contabilidad', () => {
  it('lee la sede, excluye propinas de ventas anuladas y reporta si todo cuadra', async () => {
    const prisma: any = {
      empresa: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Mi Restaurante', nit: '900', tipoNegocio: 'RESTAURANTE' }) },
      pedido: { findMany: jest.fn().mockResolvedValue([
        { id: 1, creadoEn: new Date('2026-11-20T20:00:00Z'), total: 30000, metodoPago: 'EFECTIVO', pagos: [], detalles: [{ costoVentaHistorico: 9000 }] },
        { id: 2, creadoEn: new Date('2026-11-21T03:00:00Z'), total: 10000, metodoPago: 'TARJETA', pagos: [{ metodoPago: 'TARJETA', monto: 10000 }], detalles: [{ costoVentaHistorico: null }] },
      ]) },
      operacionVentaCaja: { findMany: jest.fn().mockResolvedValue([]) },
      movimientoFinanciero: { findMany: jest.fn().mockResolvedValue([]) },
      cuentaAdministrativa: { findMany: jest.fn().mockResolvedValue([]) },
      asignacionPuc: { findMany: jest.fn().mockResolvedValue([]) },
      cuentaPuc: { findMany: jest.fn().mockResolvedValue([]) },
      propinaRegistro: { findMany: jest.fn().mockResolvedValue([{ pedidoId: 1, metodoPago: 'EFECTIVO', monto: 3000, creadoEn: new Date('2026-11-20T20:00:00Z') }, { pedidoId: 77, metodoPago: 'EFECTIVO', monto: 9000, creadoEn: new Date('2026-11-20T20:00:00Z') }]) },
    };
    const r: any = await new ContabilidadService(prisma).libroDiario(4, '2026-11-20', '2026-11-20');
    // La venta de las 10 p. m. del 20 en Bogotá cae el 20 aunque en UTC sea el 21.
    expect(r.comprobantes[0]).toMatchObject({ fecha: '2026-11-20', tipo: 'Ventas del día' });
    expect(r.comprobantes[0].lineas.find((l: any) => l.cuenta === '414005').credito).toBe(40000);
    expect(r.comprobantes.find((c: any) => c.tipo === 'Propinas recibidas').lineas[0].debito).toBe(3000);
    expect(r).toMatchObject({ descuadrados: [], porVerificar: 1 });
    expect(r.totales.debitos).toBe(r.totales.creditos);
    await expect(new ContabilidadService(prisma).libroDiario(4, '2026-01-01', '2026-12-31')).rejects.toThrow('92');
  });
});


describe('Devoluciones y límites del libro diario', () => {
  const db = (operaciones: any[] = []) => ({
    empresa: { findUnique: jest.fn().mockResolvedValue({ tipoNegocio: 'COMERCIO' }) },
    pedido: { findMany: jest.fn().mockResolvedValue([]) },
    operacionVentaCaja: { findMany: jest.fn().mockResolvedValue(operaciones) },
    movimientoFinanciero: { findMany: jest.fn().mockResolvedValue([]) },
    cuentaAdministrativa: { findMany: jest.fn().mockResolvedValue([]) },
    asignacionPuc: { findMany: jest.fn().mockResolvedValue([]) },
    cuentaPuc: { findMany: jest.fn().mockResolvedValue([]) },
    propinaRegistro: { findMany: jest.fn().mockResolvedValue([]) },
  });
  it.each([[0, 100, 60], [30, 70, 0], [100, 0, 60]])(
    'separa reembolso %s, deuda reducida %s y costo repuesto %s', (monto, deudaReducida, costoRestituido) => {
      const c = libroDiario({ ...vacio, devoluciones: [{ fecha: '2026-11-20', metodo: 'EFECTIVO', monto, deudaReducida, costoRestituido }] });
      expect(c.every(cuadra)).toBe(true);
      const lineas = c[0].lineas;
      expect(lineas.find(l => l.cuenta === '417505')?.debito).toBe(100);
      expect(lineas.find(l => l.cuenta === '130505')?.credito || 0).toBe(deudaReducida);
      expect(lineas.find(l => l.cuenta === '110505')?.credito || 0).toBe(monto);
      expect(c.find(x => x.tipo === 'Costo restituido por devoluciones')?.lineas[0].debito || 0).toBe(costoRestituido);
    });
  it('advierte costos faltantes incluso cuando no existe ningún costo conocido', () => {
    const c = libroDiario({ ...vacio, ventas: [{ fecha: '2026-11-20', total: 100, costo: null, pagos: [] }] });
    expect(c[0].verificar).toBe('1 ventas sin costo registrado');
  });
  it('lee deuda, costo e IVA de los productos devueltos, sin usar los demás productos de la venta', async () => {
    const prisma = db([{ tipo: 'DEVOLUCION', metodoPago: 'EFECTIVO', monto: 19, creadoEn: new Date('2026-11-20T15:00:00Z'),
      detalle: { deudaReducida: 100, costoRestituido: 59.5, lineas: [{ productoId: 1, valor: 119, costo: 59.5 }] },
      pedido: { detalles: [{ productoId: 1, subtotal: 119 }, { productoId: 2, subtotal: 1000 }] } }]);
    const iva: any = { config: jest.fn().mockResolvedValue({ responsable: true, costoIncluyeIva: true, porDefecto: 'EXCLUIDO', productos: { '1': 'IVA19', '2': 'EXCLUIDO' } }) };
    const r = await new ContabilidadService(prisma as any, iva).libroDiario(4, '2026-11-20', '2026-11-20');
    const dev = r.comprobantes[0].lineas;
    expect(dev.find(l => l.cuenta === '417505')?.debito).toBe(100);
    expect(dev.find(l => l.cuenta === '240805')?.debito).toBe(19);
    expect(dev.find(l => l.cuenta === '130505')?.credito).toBe(100);
    expect(r.comprobantes[1].lineas[0].debito).toBe(50);
    expect(r.descuadrados).toEqual([]);
  });
  it.each(['2026-02-30', '2026-13-01'])('rechaza la fecha inexistente %s antes de consultar', async fecha => {
    const prisma = db();
    await expect(new ContabilidadService(prisma as any).libroDiario(4, fecha, fecha)).rejects.toThrow();
    expect(prisma.pedido.findMany).not.toHaveBeenCalled();
  });
  it('impide presentar un libro truncado como si estuviera completo', async () => {
    const prisma = db();
    prisma.pedido.findMany.mockResolvedValue(new Array(100000) as never[]);
    await expect(new ContabilidadService(prisma as any).libroDiario(4, '2026-11-20', '2026-11-20')).rejects.toThrow('rango menor');
  });
});
