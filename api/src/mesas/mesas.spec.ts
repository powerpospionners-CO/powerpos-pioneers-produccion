import { MesasService } from './mesas.service';
import { validarPlano } from './mesas.reglas';
import { rutaBloqueadaMesero, esMesero, moduloRuta } from '../auth/permisos';

// Tabla en memoria con la semántica mínima de mesa_registros (clave única por sede, tipo y clave).
function baseFalsa() {
  const filas: any[] = [];
  const coincide = (f: any, w: any) => Object.entries(w || {}).every(([k, v]) => f[k] === v);
  const unica = (f: any) => filas.some((x) => x.id !== f.id && x.empresaId === f.empresaId && x.sucursalId === f.sucursalId && x.tipo === f.tipo && x.clave === f.clave);
  const p2002 = () => Object.assign(new Error('duplicado'), { code: 'P2002' });
  const mesaRegistro = {
    findUnique: async ({ where }: any) => filas.find((f) => coincide(f, where.empresaId_sucursalId_tipo_clave)) || null,
    findFirst: async ({ where }: any) => structuredClone(filas.find((f) => coincide(f, where)) || null),
    findMany: async ({ where }: any) => structuredClone(filas.filter((f) => coincide(f, where))),
    create: async ({ data }: any) => { const f = { version: 1, creadoEn: new Date(), ...structuredClone(data) }; if (unica(f)) throw p2002(); filas.push(f); return structuredClone(f); },
    upsert: async ({ where, create, update }: any) => { const f = filas.find((x) => coincide(x, where.empresaId_sucursalId_tipo_clave)); if (f) Object.assign(f, structuredClone(update)); else filas.push({ version: 1, creadoEn: new Date(), ...structuredClone(create) }); },
    updateMany: async ({ where, data }: any) => {
      const f = filas.find((x) => coincide(x, where));
      if (!f) return { count: 0 };
      const nuevo = { ...f, ...structuredClone(data) };
      if (unica(nuevo)) throw p2002();
      Object.assign(f, nuevo);
      return { count: 1 };
    },
  };
  const producto = {
    findMany: async ({ where }: any) => [
      { id: 1, nombre: 'Bandeja', precio: 25000, categoria: { nombre: 'Platos' } },
      { id: 2, nombre: 'Limonada', precio: 6000, categoria: { nombre: 'Bebidas' } },
    ].filter((p) => where.id.in.includes(p.id)),
  };
  const db: any = { filas, mesaRegistro, producto, $executeRawUnsafe: jest.fn() };
  db.$transaction = jest.fn(async (fn) => {
    const anterior = structuredClone(filas);
    try { return await fn(db); } catch (e) { filas.splice(0, filas.length, ...anterior); throw e; }
  });
  return db;
}

const admin = { id: 1, nombre: 'Admin', rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 2 };
const mesero = { id: 5, nombre: 'Ana', rol: 'CAJERO', empresaId: 4, sucursalId: 2, permisosUsuario: { perfil: 'MESERO', pos: { ver: true, editar: true } } };
const cajero = { id: 6, nombre: 'Caja', rol: 'CAJERO', empresaId: 4, sucursalId: 2 };

function escenario(horaFeliz: any = { reglas: [] }) {
  const db = baseFalsa();
  let n = 0;
  const pedidos = { horaFeliz: jest.fn(async () => horaFeliz), crearPedido: jest.fn(async (datos: any, _u: number, _e: number, opciones: any) => db.$transaction(async (tx) => {
    const pedido = { id: 100 + ++n, numero: `P-${n}`, total: datos.items.reduce((s: number, i: any) => s + i.cantidad * (i.productoId === 1 ? 25000 : 6000), 0) };
    if (opciones?.confirmar) await opciones.confirmar(tx, pedido);
    return pedido;
  })) };
  const s = new MesasService(db as any, pedidos as any);
  return { db, s, pedidos };
}

describe('Reglas y permisos de mesas', () => {
  it('valida el plano', () => {
    expect(validarPlano({ mesas: [{ numero: 1 }, { numero: 2, zona: 'Terraza', capacidad: 6 }] })).toEqual([
      { numero: 1, nombre: 'Mesa 1', zona: 'Salón', capacidad: 4 },
      { numero: 2, nombre: 'Mesa 2', zona: 'Terraza', capacidad: 6 },
    ]);
    expect(() => validarPlano({ mesas: [{ numero: 1 }, { numero: 1 }] })).toThrow('repetida');
  });
  it('el mesero no maneja la caja ni cobra', () => {
    expect(esMesero(mesero.permisosUsuario)).toBe(true);
    expect(esMesero({ pos: true })).toBe(false);
    expect(rutaBloqueadaMesero('/caja/abierta', 'GET')).toBe(true);
    expect(rutaBloqueadaMesero('/pedidos', 'POST')).toBe(true);
    expect(rutaBloqueadaMesero('/mesas/cuentas/abc/cobrar', 'POST')).toBe(true);
    expect(rutaBloqueadaMesero('/mesas/cuentas/abc/enviar', 'POST')).toBe(false);
    expect(rutaBloqueadaMesero('/productos', 'GET')).toBe(false);
    // La cocina usa el mismo permiso que la pantalla de preparación (/pedidos).
    expect(moduloRuta('/mesas/cocina')).toBe('pos');
    expect(moduloRuta('/mesas/3/abrir')).toBe('pos');
  });
});

describe('Cuentas de mesa', () => {
  it('abre, envía rondas a cocina, cobra por partes y cierra la mesa', async () => {
    const { s, pedidos } = escenario();
    await expect(s.guardarPlano(mesero, { mesas: [{ numero: 1 }] })).rejects.toThrow('administrador');
    await s.guardarPlano(admin, { mesas: [{ numero: 1 }, { numero: 2 }] });
    await expect(s.abrir(mesero, 9, 2)).rejects.toThrow('plano');
    let c: any = await s.abrir(mesero, 1, 2);
    await expect(s.abrir(cajero, 1, 1)).rejects.toThrow('ya tiene');
    c = await s.agregar(mesero, c.id, [{ productoId: 1, cantidad: 2, observacion: 'sin cebolla' }, { productoId: 2, cantidad: 2 }]);
    expect(c.total).toBe(62000);
    const { comanda } = await s.enviar(mesero, c.id);
    expect(comanda).toMatchObject({ numero: 'Mesa 1 · R1', detalles: [{ cantidad: 2, observacion: 'sin cebolla', producto: { nombre: 'Bandeja' } }, { producto: { nombre: 'Limonada' } }] });
    await expect(s.enviar(mesero, c.id)).rejects.toThrow('No hay productos nuevos');
    expect(await s.cocina(admin)).toMatchObject([{ mesa: 1, n: 1, estado: 'PENDIENTE', lineas: [{ nombre: 'Bandeja' }, { nombre: 'Limonada' }] }]);
    await s.estadoRonda({ ...cajero, rol: 'COCINERO' }, c.id, 1, 'LISTA');
    c = await s.ver(mesero, c.id);
    expect(c.listas).toBe(1);
    // Lo enviado solo lo anula un supervisor con motivo.
    await expect(s.quitar(mesero, c.id, c.lineas[1].id, 'se equivocó')).rejects.toThrow('administrador');
    await expect(s.cobrar(mesero, c.id, { claveIdempotencia: 'clave-123456' })).rejects.toThrow('caja');
    const bandeja = c.lineas[0].id;
    const r1: any = await s.cobrar(cajero, c.id, { claveIdempotencia: 'clave-parte-1', lineas: [bandeja], metodoPago: 'EFECTIVO', propina: { monto: 5000, metodoPago: 'EFECTIVO' } });
    expect(pedidos.crearPedido).toHaveBeenCalledWith(expect.objectContaining({ observacion: 'Mesa 1', items: [{ productoId: 1, cantidad: 2, observacion: 'sin cebolla' }], propina: { monto: 5000, metodoPago: 'EFECTIVO' } }), 6, 4, expect.objectContaining({ entregado: true, confirmar: expect.any(Function) }));
    expect(r1.cuenta).toMatchObject({ estado: 'ABIERTA', total: 12000, cobrado: 50000 });
    // Reintento con la misma clave: no crea otra venta.
    await s.cobrar(cajero, c.id, { claveIdempotencia: 'clave-parte-1', lineas: [bandeja] });
    expect(pedidos.crearPedido).toHaveBeenCalledTimes(1);
    await expect(s.cobrar(cajero, c.id, { claveIdempotencia: 'clave-parte-x', lineas: [bandeja] })).rejects.toThrow('ya se cobró');
    const r2: any = await s.cobrar(cajero, c.id, { claveIdempotencia: 'clave-parte-2', metodoPago: 'TARJETA' });
    expect(r2.cuenta.estado).toBe('COBRADA');
    expect((await s.estado(admin)).mesas[0].cuenta).toBeNull();
    await s.abrir(mesero, 1, 1);
  });

  it('traslada a una mesa libre, une con una ocupada y pasa productos entre mesas', async () => {
    const { s } = escenario();
    await s.guardarPlano(admin, { mesas: [{ numero: 1 }, { numero: 2 }, { numero: 3 }] });
    let a: any = await s.abrir(mesero, 1, 2);
    a = await s.agregar(mesero, a.id, [{ productoId: 1, cantidad: 1 }]);
    await s.enviar(mesero, a.id);
    a = await s.trasladar(mesero, a.id, 2);
    expect(a.mesa).toBe(2);
    let b: any = await s.abrir(mesero, 1, 1);
    b = await s.agregar(mesero, b.id, [{ productoId: 2, cantidad: 3 }]);
    await s.enviar(mesero, b.id);
    const unida: any = await s.trasladar(mesero, b.id, 2);
    expect(unida).toMatchObject({ mesa: 2, personas: 3, total: 43000 });
    expect(unida.rondas.map((r: any) => r.n)).toEqual([1, 2]);
    expect((await s.estado(admin)).mesas.filter((m: any) => m.cuenta).map((m: any) => m.numero)).toEqual([2]);
    const limonada = unida.lineas.find((l: any) => l.nombre === 'Limonada').id;
    const destino: any = await s.moverLineas(mesero, unida.id, [limonada], 3);
    expect(destino).toMatchObject({ mesa: 3, total: 18000 });
    expect((await s.ver(mesero, unida.id)).total).toBe(25000);
    await expect(s.anular(mesero, unida.id, 'cliente se fue')).rejects.toThrow('administrador');
    expect((await s.anular(admin, unida.id, 'cliente se fue')).estado).toBe('ANULADA');
  });
});


describe('Integridad de cambios entre mesas', () => {
  it('revierte la unión si cambia la mesa de destino', async () => {
    const { s, db } = escenario();
    await s.guardarPlano(admin, { mesas: [{ numero: 1 }, { numero: 2 }] });
    const a: any = await s.abrir(mesero, 1, 1);
    const b: any = await s.abrir(mesero, 2, 1);
    await s.agregar(mesero, a.id, [{ productoId: 1, cantidad: 1 }]);
    const original = db.mesaRegistro.updateMany;
    db.mesaRegistro.updateMany = async (args: any) => args.where.id === b.id ? { count: 0 } : original(args);
    await expect(s.trasladar(mesero, a.id, 2)).rejects.toThrow('cambió');
    expect(await s.ver(mesero, a.id)).toMatchObject({ estado: 'ABIERTA', total: 25000 });
    expect(await s.ver(mesero, b.id)).toMatchObject({ estado: 'ABIERTA', total: 0 });
  });
  it('revierte el traslado de productos si falla el destino', async () => {
    const { s, db } = escenario();
    await s.guardarPlano(admin, { mesas: [{ numero: 1 }, { numero: 2 }] });
    let a: any = await s.abrir(mesero, 1, 1);
    const b: any = await s.abrir(mesero, 2, 1);
    a = await s.agregar(mesero, a.id, [{ productoId: 1, cantidad: 1 }]);
    const original = db.mesaRegistro.updateMany;
    db.mesaRegistro.updateMany = async (args: any) => args.where.id === b.id ? { count: 0 } : original(args);
    await expect(s.moverLineas(mesero, a.id, [a.lineas[0].id], 2)).rejects.toThrow('cambió');
    expect((await s.ver(mesero, a.id)).total).toBe(25000);
    expect((await s.ver(mesero, b.id)).total).toBe(0);
  });
});

describe('Dividir la cuenta y hora feliz en mesas', () => {
  const todoElDia = { reglas: [{ id: 'r1', nombre: 'Feliz', activa: true, dias: [0, 1, 2, 3, 4, 5, 6], desde: '00:00', hasta: '23:59', porcentaje: 20, categorias: [] }] };
  async function cuentaCon(s: MesasService, items: any[]) {
    await s.guardarPlano(admin, { mesas: [{ numero: 1 }] });
    const c = await s.abrir(admin, 1, 3);
    return s.agregar(admin, c.id, items);
  }
  it('fija el precio de hora feliz al pedir y envía la hora del pedido al cobrar', async () => {
    const { s, pedidos } = escenario(todoElDia);
    const c: any = await cuentaCon(s, [{ productoId: 1, cantidad: 1 }]);
    expect(c.lineas[0]).toMatchObject({ precioUnitario: 20000, precioLista: 25000, horaFeliz: 'Feliz' });
    expect(c.total).toBe(20000);
    await s.cobrar(cajero, c.id, { claveIdempotencia: 'clave-feliz-1', metodoPago: 'EFECTIVO' });
    const momentos = pedidos.crearPedido.mock.calls[0][3].momentos;
    expect(momentos[0]).toBeInstanceOf(Date);
    expect(momentos[0].toISOString()).toBe(c.lineas[0].agregadaEn);
  });
  it('separa unidades, las asigna por persona y cobra solo las de una persona', async () => {
    const { s, pedidos } = escenario();
    const c: any = await cuentaCon(s, [{ productoId: 2, cantidad: 3 }, { productoId: 1, cantidad: 1 }]);
    const separada: any = await s.separar(admin, c.id, c.lineas[0].id);
    const limonadas = separada.lineas.filter((l: any) => l.productoId === 2);
    expect(limonadas.map((l: any) => l.cantidad)).toEqual([1, 1, 1]);
    await expect(s.separar(admin, c.id, limonadas[0].id)).rejects.toThrow('una sola unidad');
    const bandeja = separada.lineas.find((l: any) => l.productoId === 1);
    const asignada: any = await s.asignar(admin, c.id, { [limonadas[0].id]: 1, [bandeja.id]: 1, [limonadas[1].id]: 2, [limonadas[2].id]: 3 });
    expect(asignada.lineas.filter((l: any) => l.persona === 1)).toHaveLength(2);
    await expect(s.asignar(admin, c.id, { [bandeja.id]: 4 })).rejects.toThrow('entre 1 y 3');
    const persona1 = asignada.lineas.filter((l: any) => l.persona === 1).map((l: any) => l.id);
    const r: any = await s.cobrar(cajero, c.id, { claveIdempotencia: 'clave-persona-1', lineas: persona1, metodoPago: 'EFECTIVO' });
    expect(pedidos.crearPedido.mock.calls[0][0].items).toEqual([{ productoId: 2, cantidad: 1 }, { productoId: 1, cantidad: 1 }]);
    expect(r.cuenta.estado).toBe('ABIERTA');
    await expect(s.asignar(admin, c.id, { [bandeja.id]: 2 })).rejects.toThrow('ya se cobró');
  });
});

describe('Lista de espera', () => {
  it('anota grupos, los sienta abriendo la mesa y quita a los que se van', async () => {
    const { s } = escenario();
    await s.guardarPlano(admin, { mesas: [{ numero: 1 }, { numero: 2 }] });
    await expect(s.anotarEspera(admin, { nombre: '', personas: 2 })).rejects.toThrow('nombre');
    await expect(s.anotarEspera(admin, { nombre: 'Ana', personas: 2, telefono: 'abc' })).rejects.toThrow('Teléfono');
    await s.anotarEspera(admin, { nombre: 'Familia Ruiz', personas: 5, telefono: '+57 300 123 4567' });
    const lista: any = await s.anotarEspera(mesero, { nombre: 'Ana', personas: 2 });
    expect(lista.grupos.map((g: any) => [g.nombre, g.personas])).toEqual([['Familia Ruiz', 5], ['Ana', 2]]);
    const [ruiz, ana] = lista.grupos;
    const r: any = await s.sentarEspera(admin, ruiz.id, 2);
    expect(r.cuenta).toMatchObject({ mesa: 2, personas: 5 });
    expect(r.espera.grupos.map((g: any) => g.nombre)).toEqual(['Ana']);
    await expect(s.sentarEspera(admin, ruiz.id, 1)).rejects.toThrow('ya salió');
    await expect(s.sentarEspera(admin, ana.id, 2)).rejects.toThrow('ya tiene una cuenta abierta');
    expect((await s.retirarEspera(admin, ana.id)).grupos).toEqual([]);
    expect((await s.estado(admin)).espera.grupos).toEqual([]);
  });
  it('calcula la espera promedio de los grupos sentados', () => {
    const { esperaPromedio } = jest.requireActual('./mesas.reglas');
    expect(esperaPromedio([
      { llegoEn: '2026-12-07T23:00:00Z', sentadoEn: '2026-12-07T23:20:00Z' },
      { llegoEn: '2026-12-07T23:00:00Z', sentadoEn: '2026-12-07T23:10:00Z' },
      { llegoEn: '2026-12-07T23:00:00Z' },
    ])).toBe(15);
    expect(esperaPromedio([])).toBeNull();
  });
});
