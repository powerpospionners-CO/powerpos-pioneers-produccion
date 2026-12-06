import { alertasControl, diaBogota, horaBogota, nuevoControl, rango, variacion } from './dueno.reglas';
import { DuenoService } from './dueno.service';

describe('Reglas del dueño', () => {
  it('calcula el día de Bogotá, la hora local y la variación', () => {
    const d = diaBogota('2026-11-26');
    expect(d.inicio.toISOString()).toBe('2026-11-26T05:00:00.000Z');
    expect(horaBogota(new Date('2026-11-26T05:30:00Z'))).toBe(0);
    expect(variacion(120, 100)).toBe(20);
    expect(variacion(50, 0)).toBeNull();
    expect(() => rango('2026-01-01', '2026-12-31')).toThrow('92');
  });
  it('señala anulaciones, descuentos y faltantes altos', () => {
    const u = { ...nuevoControl('a', 'Ana', 'CAJERO'), totalVendido: 1000000, anulaciones: 4, montoAnulado: 80000, descuentos: 150000, faltanteCaja: -30000 };
    expect(alertasControl(u)).toEqual(['Anula más del 5 % de lo que vende', 'Descuentos mayores al 10 %', 'Faltantes de caja acumulados']);
    expect(alertasControl({ ...nuevoControl('b', 'Beto', 'CAJERO'), totalVendido: 1000000, anulaciones: 1, montoAnulado: 90000 })).toEqual([]);
  });
});

describe('Servicio del dueño', () => {
  const dbFalsa = (ventas: number[], diferencia: number | null) => ({
    pedido: {
      findMany: jest.fn(async ({ where }: any) => (where.estado?.not ? ventas.map((t, i) => ({ total: t, descuento: 0, creadoEn: new Date('2026-11-26T15:00:00Z'), usuarioId: i % 2 ? 2 : 1 })) : [])),
      aggregate: jest.fn(async ({ where }: any) => (where.estado === 'ANULADO' ? { _sum: { total: 5000 }, _count: { _all: 1 } } : { _sum: { total: 100 }, _count: { _all: 1 } })),
    },
    caja: { findMany: jest.fn(async ({ where }: any) => (where.estado === 'ABIERTA' ? [{ id: 1, abiertaEn: new Date(), montoInicial: 100000, usuario: { nombre: 'Caja' } }] : [{ id: 2, usuarioId: 1, diferencia, cerradaEn: new Date(), usuario: { nombre: 'Ana' } }])) },
    producto: { findMany: jest.fn().mockResolvedValue([{ stockActual: 1, stockMinimo: 2 }]) },
    ingrediente: { findMany: jest.fn().mockResolvedValue([]) },
    usuario: { findMany: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Ana', email: 'ANA@x.co', rol: 'CAJERO' }, { id: 2, nombre: 'Beto', email: 'beto@x.co', rol: 'CAJERO' }]) },
    movimientoFinanciero: { findMany: jest.fn().mockResolvedValue([{ usuarioId: 1, monto: 5000 }]) },
    operacionVentaCaja: { findMany: jest.fn().mockResolvedValue([]) },
    eventoCaja: { findMany: jest.fn().mockResolvedValue([{ usuarioId: 2, tipo: 'APERTURA_IRREGULAR' }]) },
  });
  const sede1 = dbFalsa([100, 200], -5000), sede2 = dbFalsa([300], 0);
  const prisma: any = {
    aislamientoActivo: true,
    control: {
      sucursal: { findMany: jest.fn(async ({ where }: any) => [{ id: 1, nombre: 'Centro' }, { id: 2, nombre: 'Norte' }, { id: 3, nombre: 'Sur' }].filter((s) => !where.id || s.id === where.id)) },
      baseSede: { findMany: jest.fn().mockResolvedValue([{ sucursalId: 1 }, { sucursalId: 2 }, { sucursalId: 3 }]) },
    },
    contexto: jest.fn(async (_e: number, s: number) => (s === 3 ? Promise.reject(new Error('sin conexión')) : { cliente: s === 1 ? sede1 : sede2 })),
  };
  const s = new DuenoService(prisma);
  const admin = { id: 9, rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 1 };
  it('suma las sedes, compara con la semana anterior y arma alertas', async () => {
    const r: any = await s.resumen(admin, '2026-11-26');
    expect(r.totales).toMatchObject({ ventas: 600, cantidad: 3, ticketPromedio: 200, semanaAnterior: 200, variacion: 200, cajasAbiertas: 2 });
    expect(r.sedes.find((x: any) => x.nombre === 'Centro').porHora[10]).toBe(300);
    expect(r.alertas.map((x: any) => x.tipo)).toEqual(['DIFERENCIA_CAJA', 'ANULACIONES', 'ANULACIONES', 'STOCK_BAJO', 'STOCK_BAJO', 'SEDE_SIN_DATOS']);
  });
  it('el gerente solo ve su sede', async () => {
    const r: any = await s.resumen({ ...admin, rol: 'GERENTE' }, '2026-11-26');
    expect(r.sedes.map((x: any) => x.nombre)).toEqual(['Centro']);
    await expect(s.resumen({ ...admin, rol: 'CAJERO' })).rejects.toThrow('permisos');
  });
  it('agrupa el control por persona entre sedes', async () => {
    const r: any = await s.control(admin, '2026-11-01', '2026-11-26');
    const ana = r.personas.find((p: any) => p.nombre === 'Ana');
    expect(ana).toMatchObject({ sedes: ['Centro', 'Norte'], ventas: 2, totalVendido: 400, anulaciones: 2, montoAnulado: 10000, diferenciasCaja: 1, faltanteCaja: -5000 });
    expect(r.personas.find((p: any) => p.nombre === 'Beto').alertas).toContain('Aperturas irregulares de caja');
    expect(r.sedesSinDatos).toEqual(['Sur']);
  });
});

describe('Pronóstico y metas del dueño', () => {
  const ahora = Date.now();
  const sede = {
    pedido: { findMany: jest.fn(async () => Array.from({ length: 30 }, (_, i) => ({ total: 1000, usuarioId: 1, creadoEn: new Date(ahora - (i + 1) * 86400000) }))) },
    detallePedido: { findMany: jest.fn().mockResolvedValue([{ cantidad: 2, factorUnidades: 1, pedido: { creadoEn: new Date(ahora - 7 * 86400000) }, producto: { nombre: 'Arepa' } }]) },
    usuario: { findMany: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Ana', email: 'ana@x.co', rol: 'CAJERO', activo: true }, { id: 2, nombre: 'Beto', email: 'beto@x.co', rol: 'CAJERO', activo: true }]) },
  };
  const auditoria = { findFirst: jest.fn().mockResolvedValue({ detalle: { sedes: { '1': 90000 }, personas: { 'beto@x.co': 50000 } } }), create: jest.fn().mockResolvedValue({}) };
  const prisma: any = {
    aislamientoActivo: true,
    control: {
      sucursal: { findMany: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Centro' }]) },
      baseSede: { findMany: jest.fn().mockResolvedValue([{ sucursalId: 1 }]) },
      auditoria,
    },
    contexto: jest.fn(async () => ({ cliente: sede })),
    conEscritura: jest.fn(async (_o: string, fn: () => Promise<unknown>) => fn()),
  };
  const s = new DuenoService(prisma);
  const admin = { id: 9, rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 1 };

  it('pronostica por día con productos', async () => {
    const r: any = await s.pronostico(admin, '7');
    expect(r.dias).toHaveLength(7);
    expect(r.dias.find((d: any) => !d.festivo).esperado).toBe(1000);
    expect(r.sinHistoria).toBe(false);
    await expect(s.pronostico(admin, '90')).rejects.toThrow('1 y 31');
  });

  it('muestra avance de metas por sede y persona, incluso sin ventas', async () => {
    const r: any = await s.metas(admin);
    expect(r.sedes[0].meta).toBe(90000);
    expect(r.personas.map((p: any) => p.nombre)).toEqual(['Beto', 'Ana']);
    expect(r.personas[0]).toMatchObject({ vendido: 0, meta: 50000 });
    expect(r.puedeEditar).toBe(true);
  });

  it('solo el administrador guarda metas de sus sedes', async () => {
    await expect(s.guardarMetas({ ...admin, rol: 'GERENTE' }, { sedes: { '1': 5 } })).rejects.toThrow('administrador');
    await expect(s.guardarMetas(admin, { sedes: { '99': 5 } })).rejects.toThrow('no pertenece');
    await s.guardarMetas(admin, { mes: '2026-12', sedes: { '1': 120000 }, personas: { 'ana@x.co': 1000 } });
    expect(auditoria.create).toHaveBeenCalledWith({ data: expect.objectContaining({ empresaId: 4, entidad: 'MetaVentas', accion: 'CONFIGURAR:2026-12', detalle: { mes: '2026-12', sedes: { '1': 120000 }, personas: { 'ana@x.co': 1000 } } }) });
  });
});
