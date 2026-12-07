import { ConteoFisicoService } from './conteo-fisico.service';

jest.mock('../prisma/mysql-adapter', () => ({ ...jest.requireActual('../prisma/mysql-adapter'), motorBase: () => 'mysql' }));

function baseFalsa() {
  const conteos: any[] = [];
  const productos = [{ id: 1, empresaId: 4, nombre: 'Gaseosa', stockActual: 20, costo: 1500, codigoBarras: '770', unidadGranel: null, categoria: { nombre: 'Bebidas' } }];
  const ingredientes = [{ id: 7, empresaId: 4, nombre: 'Carne', unidad: 'g', stock: 5000, costoUnitario: 30 }];
  const movimientos: any[] = [];
  const cumple = (f: any, w: any) => Object.entries(w || {}).every(([k, v]: any) => (v && typeof v === 'object' && 'in' in v ? v.in.includes(f[k]) : f[k] === v));
  const db: any = {
    conteos, productos, ingredientes, movimientos,
    $executeRawUnsafe: jest.fn(),
    conteoFisico: {
      count: async ({ where }: any) => conteos.filter((c) => cumple(c, where)).length,
      create: async ({ data }: any) => { const c = { ...structuredClone(data), creadoEn: new Date(), actualizadoEn: new Date() }; conteos.push(c); return structuredClone(c); },
      findFirst: async ({ where }: any) => structuredClone(conteos.find((c) => cumple(c, where)) ?? null),
      findMany: async ({ where }: any) => structuredClone(conteos.filter((c) => cumple(c, where))),
      updateMany: async ({ where, data }: any) => { const fs = conteos.filter((c) => cumple(c, where)); fs.forEach((c) => Object.assign(c, structuredClone(data))); return { count: fs.length }; },
    },
    producto: {
      findMany: async () => productos,
      findFirst: async ({ where }: any) => { const p = productos.find((x) => x.id === where.id); return p ? { ...p } : null; },
      update: async ({ where, data }: any) => Object.assign(productos.find((p) => p.id === where.id)!, data),
    },
    ingrediente: {
      findMany: async () => ingredientes,
      findFirst: async ({ where }: any) => { const i = ingredientes.find((x) => x.id === where.id); return i ? { ...i } : null; },
      update: async ({ where, data }: any) => Object.assign(ingredientes.find((i) => i.id === where.id)!, data),
    },
    movimientoInventario: { create: async ({ data }: any) => movimientos.push(data) },
    auditoria: { create: jest.fn(async () => ({})) },
  };
  db.$transaction = async (fn: any) => fn(db);
  return db;
}

const admin = { id: 1, nombre: 'Admin', rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 2 };
const cajero = { id: 5, nombre: 'Caja', rol: 'CAJERO', empresaId: 4, sucursalId: 2 };

describe('Conteo físico desde el celular', () => {
  it('cuenta a ciegas y aplica la diferencia frente a la existencia al contar', async () => {
    const db = baseFalsa();
    const s = new ConteoFisicoService(db);
    await expect(s.crear(cajero, { nombre: 'Bodega' })).rejects.toThrow('administrador o el gerente');
    const c = await s.crear(admin, { nombre: 'Bodega' });
    expect(c.items.map((i: any) => i.k)).toEqual(['I:7', 'P:1']);

    const vistaCajero = await s.detalle(cajero, c.id);
    expect(vistaCajero.items[0]).not.toHaveProperty('esperado');
    await expect(s.contar(cajero, c.id, { k: 'P:1', cantidad: 1.5 })).rejects.toThrow('unidades enteras');
    await s.contar(cajero, c.id, { k: 'P:1', cantidad: 17 });
    // Se vende una gaseosa después de contarla: no debe volver a descontarse.
    db.productos[0].stockActual = 19;
    await s.contar(cajero, c.id, { k: 'I:7', cantidad: 5200 });
    await s.enviar(cajero, c.id, { nota: 'Todo revisado' });
    await expect(s.contar(cajero, c.id, { k: 'I:7', cantidad: 1 })).rejects.toThrow('revisión');

    const revision = await s.detalle(admin, c.id);
    expect(revision.resumen).toMatchObject({ contados: 2, conDiferencia: 2, faltante: 4500, sobrante: 6000, neto: 1500 });
    await expect(s.aplicar(cajero, c.id)).rejects.toThrow();
    expect(await s.aplicar(admin, c.id)).toMatchObject({ ok: true, ajustes: 2 });
    expect(db.productos[0].stockActual).toBe(16);
    expect(db.ingredientes[0].stock).toBe(5200);
    expect(db.movimientos.map((m: any) => [m.tipo, m.stockAnterior, m.stockNuevo])).toEqual([['AJUSTE', 5000, 5200], ['AJUSTE', 19, 16]]);
    await expect(s.aplicar(admin, c.id)).rejects.toThrow('cerrado');
  });

  it('no deja enviar un conteo vacío y permite descartarlo', async () => {
    const s = new ConteoFisicoService(baseFalsa());
    const c = await s.crear(admin, { nombre: 'Nevera', incluir: 'PRODUCTOS' });
    expect(c.items).toHaveLength(1);
    await expect(s.enviar(cajero, c.id, {})).rejects.toThrow('al menos un producto');
    await s.descartar(admin, c.id);
    expect((await s.listar(admin))[0].estado).toBe('DESCARTADO');
  });
});
