import { MesasService } from './mesas.service';
import { MesaQrService, codigoMesa } from './mesa-qr.service';

jest.mock('../prisma/mysql-adapter', () => ({ ...jest.requireActual('../prisma/mysql-adapter'), motorBase: () => 'mysql' }));

const PRODUCTOS = [
  { id: 1, nombre: 'Bandeja', descripcion: null, precio: 25000, imagen: null, controlaStock: false, stockActual: 0, categoriaId: 1, categoria: { id: 1, nombre: 'Platos', parentId: null } },
  { id: 2, nombre: 'Limonada', descripcion: 'Natural', precio: 6000, imagen: null, controlaStock: true, stockActual: 0, categoriaId: 2, categoria: { id: 2, nombre: 'Bebidas', parentId: null } },
  { id: 3, nombre: 'Jugo', descripcion: null, precio: 7000, imagen: null, controlaStock: true, stockActual: 4, categoriaId: 2, categoria: { id: 2, nombre: 'Bebidas', parentId: null } },
];

function baseFalsa() {
  const filas: any[] = [];
  const coincide = (f: any, w: any) => Object.entries(w || {}).every(([k, v]) => f[k] === v);
  const mesaRegistro = {
    findUnique: async ({ where }: any) => structuredClone(filas.find((f) => coincide(f, where.empresaId_sucursalId_tipo_clave)) || null),
    findFirst: async ({ where }: any) => structuredClone(filas.find((f) => coincide(f, where)) || null),
    findMany: async ({ where }: any) => structuredClone(filas.filter((f) => coincide(f, where))),
    count: async ({ where }: any) => filas.filter((f) => coincide(f, where)).length,
    create: async ({ data }: any) => {
      if (filas.some((x) => x.empresaId === data.empresaId && x.sucursalId === data.sucursalId && x.tipo === data.tipo && x.clave === data.clave)) throw Object.assign(new Error('dup'), { code: 'P2002' });
      const f = { version: 1, creadoEn: new Date(), ...structuredClone(data) }; filas.push(f); return structuredClone(f);
    },
    upsert: async ({ where, create, update }: any) => { const f = filas.find((x) => coincide(x, where.empresaId_sucursalId_tipo_clave)); if (f) Object.assign(f, structuredClone(update)); else filas.push({ version: 1, creadoEn: new Date(), ...structuredClone(create) }); },
    updateMany: async ({ where, data }: any) => { const f = filas.find((x) => coincide(x, where)); if (!f) return { count: 0 }; Object.assign(f, structuredClone(data)); return { count: 1 }; },
  };
  const producto = { findMany: async ({ where }: any) => (where.id ? PRODUCTOS.filter((p) => where.id.in.includes(p.id)) : PRODUCTOS) };
  const db: any = { filas, mesaRegistro, producto, empresa: { findUnique: async () => ({ nombre: 'Enchila', logo: null }) }, $executeRawUnsafe: jest.fn() };
  return db;
}

const admin = { id: 1, nombre: 'Admin', rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 2 };
const mesero = { id: 5, nombre: 'Ana', rol: 'CAJERO', empresaId: 4, sucursalId: 2 };

async function escenario() {
  process.env.JWT_SECRET = 'secreto-de-prueba';
  const db = baseFalsa();
  const mesas = new MesasService(db, { horaFeliz: jest.fn(async () => ({ reglas: [] })) } as any);
  const qr = new MesaQrService(db, mesas);
  await mesas.guardarPlano(admin, { mesas: [{ numero: 1 }, { numero: 2 }] });
  return { db, mesas, qr };
}

describe('Pedir desde la mesa con QR', () => {
  it('no deja pedir hasta activarlo y rechaza códigos viejos', async () => {
    const { qr } = await escenario();
    const c = codigoMesa('secreto-de-prueba', 4, 2, 1, 1);
    await expect(qr.menu(4, 2, 1, c)).rejects.toThrow('no está activo');
    const cfg = await qr.configurar(admin, { activo: true });
    expect(cfg.mesas[0].codigo).toBe(c);
    const menu = await qr.menu(4, 2, 1, c);
    expect(menu.categorias.map((x: any) => [x.nombre, x.productos.map((p: any) => p.nombre)])).toEqual([['Bebidas', ['Jugo']], ['Platos', ['Bandeja']]]);
    await expect(qr.menu(4, 2, 2, c)).rejects.toThrow('ya no es válido');
    await qr.configurar(admin, { renovar: true });
    await expect(qr.menu(4, 2, 1, c)).rejects.toThrow('ya no es válido');
    await expect(qr.configurar(mesero, { activo: false })).rejects.toThrow('administrador o el gerente');
  });

  it('el pedido espera al mesero y al aceptarlo entra a la cuenta y a cocina', async () => {
    const { qr, mesas } = await escenario();
    await qr.configurar(admin, { activo: true });
    const codigo = codigoMesa('secreto-de-prueba', 4, 2, 1, 1);
    await expect(qr.pedir(4, 2, 1, { codigo, items: [{ productoId: 2, cantidad: 1 }] })).rejects.toThrow('ya no está disponible');
    expect(await qr.pedir(4, 2, 1, { codigo, nombre: 'Laura', nota: 'Sin cebolla', items: [{ productoId: 1, cantidad: 2 }, { productoId: 3, cantidad: 1 }] })).toEqual({ estado: 'POR_CONFIRMAR', total: 57000 });
    const [s] = await qr.solicitudes(mesero);
    expect(s).toMatchObject({ mesa: 1, nombre: 'Laura', total: 57000 });
    const r: any = await qr.aceptar(mesero, s.id);
    expect(r.comanda.detalles.map((d: any) => [d.producto.nombre, d.cantidad])).toEqual([['Bandeja', 2], ['Jugo', 1]]);
    expect(r.comanda.detalles[0].observacion).toBe('QR (Laura): Sin cebolla');
    await expect(qr.aceptar(mesero, s.id)).rejects.toThrow('ya fue atendido');
    expect((await mesas.cocina(mesero)).map((x: any) => x.mesa)).toEqual([1]);
    const menu = await qr.menu(4, 2, 1, codigo);
    expect(menu.cuenta).toMatchObject({ total: 57000 });
  });

  it('en modo directo va solo a cocina y limita los pedidos en espera', async () => {
    const { qr, mesas } = await escenario();
    await qr.configurar(admin, { activo: true, modo: 'DIRECTO' });
    const codigo = codigoMesa('secreto-de-prueba', 4, 2, 2, 1);
    expect(await qr.pedir(4, 2, 2, { codigo, items: [{ productoId: 1, cantidad: 1 }] })).toMatchObject({ estado: 'EN_COCINA' });
    expect((await mesas.cocina(mesero))[0]).toMatchObject({ mesa: 2, meseroNombre: 'Pedido QR' });
    await qr.configurar(admin, { modo: 'CONFIRMAR' });
    for (let i = 0; i < 3; i++) await qr.pedir(4, 2, 2, { codigo, items: [{ productoId: 1, cantidad: 1 }] });
    await expect(qr.pedir(4, 2, 2, { codigo, items: [{ productoId: 1, cantidad: 1 }] })).rejects.toThrow('esperando');
    const [s] = await qr.solicitudes(mesero);
    await qr.rechazar(mesero, s.id, 'Mesa vacía');
    expect(await qr.solicitudes(mesero)).toHaveLength(2);
  });
});
