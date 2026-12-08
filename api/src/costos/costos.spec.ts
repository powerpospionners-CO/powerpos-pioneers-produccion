import { armarKardex, clasificarMenu, precioSugerido, costoReceta, leerConsumos, margen, periodo, sugerirCompra } from './costos.reglas';
import { CostosService } from './costos.service';
import { moduloRuta } from '../auth/permisos';

const f = (iso: string) => new Date(iso);

describe('Reglas de costos', () => {
  it('reconstruye el kardex hacia atrás desde el stock actual', () => {
    const eventos = [
      { fecha: f('2026-11-02T15:00:00Z'), concepto: 'Venta', referencia: 'P-2', entrada: 0, salida: 3 },
      { fecha: f('2026-11-01T15:00:00Z'), concepto: 'Entrada', referencia: 'Compra', entrada: 10, salida: 0 },
      { fecha: f('2026-11-05T15:00:00Z'), concepto: 'Venta', referencia: 'P-9', entrada: 0, salida: 2 },
    ];
    const { inicio, fin } = periodo('2026-11-01', '2026-11-03');
    const k = armarKardex(eventos, 15, inicio, fin);
    expect(k).toMatchObject({ saldoInicial: 10, entradas: 10, salidas: 3, saldoFinal: 17 });
    expect(k.filas.map((x) => x.saldo)).toEqual([20, 17]);
    const vacio = armarKardex(eventos, 15, ...Object.values(periodo('2026-11-03', '2026-11-04')) as [Date, Date]);
    expect(vacio).toMatchObject({ saldoInicial: 17, saldoFinal: 17, filas: [] });
  });
  it('clasifica el menú en estrella, popular, enigma y perro', () => {
    const r = clasificarMenu([
      { id: 1, vendidos: 100, utilidadUnidad: 10000 },
      { id: 2, vendidos: 90, utilidadUnidad: 2000 },
      { id: 3, vendidos: 5, utilidadUnidad: 15000 },
      { id: 4, vendidos: 5, utilidadUnidad: 1000 },
      { id: 5, vendidos: 50, utilidadUnidad: null },
    ]);
    // Total 200 entre 4 con costo → promedio 50, umbral 35; utilidad ponderada 1.260.000 / 200 = 6300.
    expect(r.umbralPopularidad).toBe(35);
    expect(r.utilidadPromedio).toBe(6300);
    expect([1, 2, 3, 4, 5].map((id) => r.clases.get(id) ?? null)).toEqual(['ESTRELLA', 'POPULAR', 'ENIGMA', 'PERRO', null]);
    expect(clasificarMenu([{ id: 1, vendidos: 3, utilidadUnidad: 5 }]).clases.size).toBe(0);
  });
  it('valida el periodo y lee consumos válidos', () => {
    expect(() => periodo('2026-01-01', '2026-12-31')).toThrow('92 días');
    expect(() => periodo('2026-11-05', '2026-11-01')).toThrow();
    expect(leerConsumos([{ tipo: 'PRODUCTO', id: 1, cantidad: 2 }, { tipo: 'X', id: 2, cantidad: 1 }, null])).toEqual([{ tipo: 'PRODUCTO', id: 1, cantidad: 2 }]);
  });
  it('calcula el costo de receta, el margen y la compra sugerida', () => {
    expect(costoReceta({ ingredientes: [{ cantidad: 0.2, ingrediente: { nombre: 'Carne', costoUnitario: 30000 } }, { cantidad: 1, ingrediente: { nombre: 'Pan', costoUnitario: 800 } }] })).toMatchObject({ costo: 6800, incompleto: false });
    expect(costoReceta({ ingredientes: [{ cantidad: 1, ingrediente: { nombre: 'Salsa', costoUnitario: null } }] }).incompleto).toBe(true);
    expect(costoReceta({ costo: null })).toMatchObject({ costo: null, incompleto: true });
    expect(margen(20000, 6800)).toBe(66);
    expect(margen(0, 10)).toBeNull();
    expect(precioSugerido(5000, 30)).toBe(7200);
    expect(precioSugerido(9000, 65)).toBe(25800);
    expect(precioSugerido(null, 30)).toBeNull();
    expect(precioSugerido(5000, 100)).toBeNull();
    expect(sugerirCompra(5, 2, 28, 28, 7)).toEqual({ consumoDiario: 1, diasCobertura: 5, sugerido: 4 });
    expect(sugerirCompra(50, 0, 0, 28, 7)).toEqual({ consumoDiario: 0, diasCobertura: null, sugerido: 0 });
  });
  it('los costos usan el permiso de inventario', () => {
    expect(moduloRuta('/costos/platos')).toBe('inventario');
  });
});

describe('Servicio de costos', () => {
  const ahora = Date.now();
  const prisma: any = {
    producto: {
      findFirst: jest.fn().mockResolvedValue({ id: 1, nombre: 'Hamburguesa', stockActual: 8, costo: 6000, controlaStock: true }),
      findMany: jest.fn(async ({ where }: any) => where.controlaStock
        ? [{ id: 1, nombre: 'Gaseosa', stockActual: 3, stockMinimo: 2, costo: 1500 }]
        : [
            { id: 1, nombre: 'Hamburguesa', precio: 20000, costo: null, categoria: { nombre: 'Platos' }, ingredientes: [{ cantidad: 1, ingrediente: { nombre: 'Carne', costoUnitario: 9000 } }] },
            { id: 2, nombre: 'Jugo', precio: 6000, costo: 5000, categoria: { nombre: 'Bebidas' }, ingredientes: [] },
          ]),
    },
    ingrediente: { findMany: jest.fn().mockResolvedValue([{ id: 7, nombre: 'Carne', unidad: 'g', unidadCompra: 'kg', factorConversion: 1000, stock: 500, stockMinimo: 200, costoUnitario: 30 }]) },
    movimientoInventario: { findMany: jest.fn().mockResolvedValue([{ creadoEn: new Date(ahora - 3 * 86400000), stockAnterior: 0, stockNuevo: 10, tipo: 'ENTRADA', descripcion: 'Compra', usuario: { nombre: 'Admin' } }]) },
    pedido: { findMany: jest.fn().mockResolvedValue([{ numero: 'P-1', creadoEn: new Date(ahora - 86400000), consumoInventario: [{ tipo: 'PRODUCTO', id: 1, cantidad: 2 }, { tipo: 'INGREDIENTE', id: 7, cantidad: 2800 }] }]) },
    detallePedido: { findMany: jest.fn().mockResolvedValue([{ productoId: 1, cantidad: 10, subtotal: 200000, costoVentaHistorico: 90000 }, { productoId: 2, cantidad: 4, subtotal: 24000, costoVentaHistorico: null }]) },
  };
  const s = new CostosService(prisma);
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const hace = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(ahora - 10 * 86400000));
  it('incluye ventas y movimientos en el kardex', async () => {
    const k: any = await s.kardex(4, 'PRODUCTO', 1, hace, hoy);
    expect(k.filas.map((x: any) => [x.concepto, x.entrada, x.salida, x.saldo])).toEqual([['Entrada', 10, 0, 10], ['Venta', 0, 2, 8]]);
    expect(k).toMatchObject({ saldoInicial: 0, saldoFinal: 8, valorSaldoFinal: 48000 });
    await expect(s.kardex(4, 'OTRO', 1, hace, hoy)).rejects.toThrow('Elige');
  });
  it('marca margen bajo y productos sin costo, y separa el margen real', async () => {
    const r: any = await s.platos(4, 30, 30);
    const hamb = r.productos.find((p: any) => p.id === 1), jugo = r.productos.find((p: any) => p.id === 2);
    expect(hamb).toMatchObject({ costo: 9000, margen: 55, margenReal: 55, utilidad: 110000, alerta: null });
    expect(jugo).toMatchObject({ margen: 16.7, alerta: 'MARGEN_BAJO', margenReal: null, precioSugerido: 7200 });
    expect(hamb.precioSugerido).toBeNull();
  });
  it('excluye del margen histórico las ventas del mismo producto sin costo registrado', async () => {
    prisma.detallePedido.findMany.mockResolvedValueOnce([
      { productoId: 1, cantidad: 1, subtotal: 20000, costoVentaHistorico: 9000 },
      { productoId: 1, cantidad: 1, subtotal: 20000, costoVentaHistorico: null },
    ]);
    const r = await s.platos(4, 30, 30);
    expect(r.productos.find((p) => p.id === 1)).toMatchObject({ ventas: 40000, margenReal: 55, utilidad: 11000 });
  });
  it('sugiere comprar lo que no alcanza para la cobertura pedida', async () => {
    const r: any = await s.sugerencia(4, 28, 7);
    const carne = r.items.find((x: any) => x.tipo === 'INGREDIENTE');
    expect(carne).toMatchObject({ consumoDiario: 100, diasCobertura: 5, sugerido: 400, enUnidadCompra: 1, unidadCompra: 'kg', costoEstimado: 12000 });
    // La gaseosa alcanza para 42 días: no se sugiere.
    expect(r.items.find((x: any) => x.tipo === 'PRODUCTO')).toBeUndefined();
    expect(r.total).toBe(12000);
  });
  it('agrupa la compra por proveedor habitual y envía el pedido por correo', async () => {
    const guardado: any = { items: { 'INGREDIENTE:7': 3, 'PRODUCTO:9': 99 } };
    const ajustes: any = { leer: jest.fn(async () => guardado), guardar: jest.fn(async (_e: number, _s: number, _c: string, d: any) => Object.assign(guardado, d)) };
    const notificaciones: any = { enviarPedidoProveedor: jest.fn(async () => true) };
    const db: any = {
      ...prisma,
      proveedor: {
        findMany: jest.fn(async () => [{ id: 3, nombre: 'Carnes del Valle', email: 'pedidos@carnes.test', telefono: null }]),
        findFirst: jest.fn(async ({ where }: any) => (where.id === 3 ? { id: 3, nombre: 'Carnes del Valle', email: 'pedidos@carnes.test' } : where.id === 4 ? { id: 4, nombre: 'Sin correo', email: null } : null)),
      },
      empresa: { findUnique: jest.fn(async () => ({ nombre: 'Enchila' })) },
      sucursal: { findFirst: jest.fn(async () => ({ nombre: 'Centro', direccion: 'Cra 1', telefono: '300' })) },
    };
    const c = new CostosService(db, ajustes, notificaciones);
    const r: any = await c.sugerencia(4, 28, 7, 2);
    expect(r.items.find((x: any) => x.tipo === 'INGREDIENTE').proveedorId).toBe(3);
    expect(r.proveedores).toHaveLength(1);
    const u = { id: 1, empresaId: 4, sucursalId: 2 };
    await expect(c.asignarProveedor(u, { tipo: 'INGREDIENTE', id: 7, proveedorId: 50 })).rejects.toThrow('no existe');
    await c.asignarProveedor(u, { tipo: 'INGREDIENTE', id: 7, proveedorId: null });
    expect(guardado.items['INGREDIENTE:7']).toBeUndefined();
    await expect(c.enviarPedido(u, { proveedorId: 4, items: [{ nombre: 'Carne', cantidad: 1, unidad: 'kg' }] })).rejects.toThrow('no tiene correo');
    await expect(c.enviarPedido(u, { proveedorId: 3, items: [{ nombre: '', cantidad: 0 }] })).rejects.toThrow('no tiene productos');
    expect(await c.enviarPedido(u, { proveedorId: 3, items: [{ nombre: 'Carne molida', cantidad: 2.5, unidad: 'kg' }] })).toEqual({ ok: true, correo: 'pedidos@carnes.test' });
    expect(notificaciones.enviarPedidoProveedor.mock.calls[0][1]).toMatchObject({ empresa: 'Enchila', sede: 'Centro', lineas: ['2,5 kg · Carne molida'] });
  });
});
