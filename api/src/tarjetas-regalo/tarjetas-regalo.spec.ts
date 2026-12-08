import { TarjetasRegaloService } from './tarjetas-regalo.service';
import { generarCodigo, montoConTarjeta, normalizarCodigo, resumirVentasCaja, validarEmision, validarLote, vencida } from './tarjetas-regalo.reglas';

jest.mock('../prisma/mysql-adapter', () => ({ ...jest.requireActual('../prisma/mysql-adapter'), motorBase: () => 'mysql' }));

// Tabla en memoria con la semántica mínima de tarjeta_regalo_registros.
function baseFalsa() {
  const filas: any[] = [];
  const coincide = (f: any, w: any) => Object.entries(w || {}).every(([k, v]: any) => {
    if (v && typeof v === 'object' && 'gte' in v) return Number(f[k]) >= v.gte;
    if (v && typeof v === 'object' && 'in' in v) return v.in.includes(f[k]);
    if (v && typeof v === 'object' && 'not' in v) return f[k] !== v.not;
    return f[k] === v || (typeof f[k] === 'object' && f[k] !== null && Number(f[k]) === v);
  });
  const clave = (w: any) => w.empresaId_tipo_clave;
  const aplicar = (f: any, data: any) => {
    for (const [k, v] of Object.entries<any>(data)) {
      if (v && typeof v === 'object' && 'decrement' in v) f[k] = Number(f[k]) - v.decrement;
      else if (v && typeof v === 'object' && 'increment' in v) f[k] = Number(f[k]) + v.increment;
      else f[k] = structuredClone(v);
    }
  };
  const tarjetaRegaloRegistro = {
    findUnique: async ({ where }: any) => structuredClone(where.id ? filas.find((f) => f.id === where.id) : filas.find((f) => coincide(f, clave(where))) || null) ?? null,
    findMany: async ({ where }: any) => structuredClone(filas.filter((f) => coincide(f, where))),
    create: async ({ data }: any) => { if (filas.some((f) => f.empresaId === data.empresaId && f.tipo === data.tipo && f.clave === data.clave)) throw Object.assign(new Error('dup'), { code: 'P2002' }); const f = { creadoEn: new Date(), ...structuredClone(data), monto: Number(data.monto) }; filas.push(f); return structuredClone(f); },
    createMany: async ({ data }: any) => { for (const d of data) await tarjetaRegaloRegistro.create({ data: d }); return { count: data.length }; },
    update: async ({ where, data }: any) => { const f = filas.find((x) => x.id === where.id); aplicar(f, data); return structuredClone(f); },
    updateMany: async ({ where, data }: any) => { const fs = filas.filter((f) => coincide(f, where)); fs.forEach((f) => aplicar(f, data)); return { count: fs.length }; },
  };
  const cajas: any[] = [{ id: 7, sucursalId: 2, usuarioId: 5, estado: 'ABIERTA' }];
  const db: any = {
    filas, cajas, tarjetaRegaloRegistro,
    caja: { findFirst: async ({ where }: any) => cajas.find((c) => (!where.id || c.id === where.id) && c.sucursalId === where.sucursalId && (!where.estado || c.estado === where.estado)) || null },
    eventoCaja: { create: jest.fn() },
    $executeRaw: jest.fn(), $executeRawUnsafe: jest.fn(),
    // La columna ya incluye el valor: no se altera.
    $queryRawUnsafe: jest.fn(async () => [{ tipo: "enum('EFECTIVO','TARJETA_REGALO')", nulo: 'NO', defecto: 'EFECTIVO' }]),
  };
  db.$transaction = async (fn: any) => fn(db);
  return db;
}

const cajero = { id: 5, nombre: 'Caja', rol: 'CAJERO', empresaId: 4, sucursalId: 2 };
const admin = { id: 1, nombre: 'Admin', rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 2 };

describe('Reglas de tarjetas de regalo', () => {
  it('genera y normaliza códigos sin caracteres ambiguos', () => {
    const c = generarCodigo();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizarCodigo(c.toLowerCase().replace('-', ' '))).toBe(c);
    expect(() => normalizarCodigo('ABCD-EF01')).toThrow('no es válido');
  });
  it('valida la emisión, el vencimiento y el resumen de caja', () => {
    expect(() => validarEmision({ monto: 1000, metodoPago: 'EFECTIVO', claveIdempotencia: 'clave-123' })).toThrow('entre');
    expect(() => validarEmision({ monto: 50000, metodoPago: 'TARJETA_REGALO', claveIdempotencia: 'clave-123' })).toThrow('cómo pagó');
    expect(validarEmision({ monto: 50000, metodoPago: 'NEQUI', claveIdempotencia: 'clave-123', para: ' Ana ' })).toMatchObject({ monto: 50000, para: 'Ana' });
    expect(vencida({ vence: '2020-01-01T00:00:00Z' })).toBe(true);
    expect(montoConTarjeta([{ metodoPago: 'TARJETA_REGALO', monto: 30000 }, { metodoPago: 'EFECTIVO', monto: 5000 }])).toBe(30000);
    expect(resumirVentasCaja([{ metodoPago: 'EFECTIVO', monto: 50000, estado: 'ACTIVA' }, { metodoPago: 'NEQUI', monto: 20000, estado: 'ACTIVA' }, { metodoPago: 'EFECTIVO', monto: 10000, estado: 'ANULADA' }]))
      .toMatchObject({ total: 70000, efectivo: 50000, cantidad: 2 });
  });
});

describe('Servicio de tarjetas de regalo', () => {
  it('vende una tarjeta en la caja abierta, sin duplicar reintentos', async () => {
    const db = baseFalsa();
    const s = new TarjetasRegaloService(db);
    const t = await s.emitir(cajero, { monto: 50000, metodoPago: 'EFECTIVO', claveIdempotencia: 'emision-001', para: 'Ana' });
    expect(t).toMatchObject({ saldo: 50000, saldoInicial: 50000, estado: 'ACTIVA', para: 'Ana', vencida: false });
    const otra = await s.emitir(cajero, { monto: 50000, metodoPago: 'EFECTIVO', claveIdempotencia: 'emision-001' });
    expect(otra.codigo).toBe(t.codigo);
    expect(await s.deCaja(4, 7)).toMatchObject({ total: 50000, efectivo: 50000, cantidad: 1 });
    expect((await s.listar(cajero)).saldoPendiente).toBe(50000);
    db.cajas[0].estado = 'CERRADA';
    await expect(s.emitir(cajero, { monto: 20000, metodoPago: 'EFECTIVO', claveIdempotencia: 'emision-002' })).rejects.toThrow('Abre la caja');
  });
  it('agrega el medio de pago a las columnas ENUM de MySQL que no lo tienen', async () => {
    const db = baseFalsa();
    db.$queryRawUnsafe.mockImplementation(async (_sql: string, tabla: string) => tabla === 'pagos_pedido'
      ? [{ tipo: "enum('EFECTIVO','TARJETA','MIXTO')", nulo: 'NO', defecto: null }]
      : tabla === 'pedidos' ? [{ tipo: "enum('EFECTIVO','MIXTO')", nulo: 'NO', defecto: "'EFECTIVO'" }] : [{ tipo: "enum('EFECTIVO','TARJETA_REGALO')", nulo: 'NO', defecto: null }]);
    await new TarjetasRegaloService(db).preparar();
    const alter = db.$executeRawUnsafe.mock.calls.map((c: any[]) => c[0]).filter((q: string) => q.startsWith('ALTER'));
    expect(alter).toEqual([
      "ALTER TABLE `pedidos` MODIFY `metodoPago` enum('EFECTIVO','MIXTO','TARJETA_REGALO') NOT NULL DEFAULT 'EFECTIVO'",
      "ALTER TABLE `pagos_pedido` MODIFY `metodoPago` enum('EFECTIVO','TARJETA','MIXTO','TARJETA_REGALO') NOT NULL",
    ]);
  });
  it('descuenta el saldo al redimir, rechaza sin saldo y lo devuelve al anular la venta', async () => {
    const db = baseFalsa();
    const s = new TarjetasRegaloService(db);
    const { codigo } = await s.emitir(cajero, { monto: 50000, metodoPago: 'EFECTIVO', claveIdempotencia: 'emision-003' });
    const pedido = { id: 31, sucursalId: 2, cajaId: 7, numero: 'P-31' };
    await s.redimir(db, 4, pedido, codigo.toLowerCase(), 30000, 5);
    expect((await s.consultar(cajero, codigo)).saldo).toBe(20000);
    await expect(s.redimir(db, 4, { ...pedido, id: 32 }, codigo, 25000, 5)).rejects.toThrow('Saldo insuficiente');
    await expect(s.redimir(db, 4, { ...pedido, id: 33, sucursalId: 9 }, codigo, 1000, 5)).rejects.toThrow('otra sede');
    await expect(s.redimir(db, 4, { ...pedido, id: 34 }, 'ZZZZ-ZZZZ', 1000, 5)).rejects.toThrow('No existe');
    await s.reintegrar(db, 4, pedido, 1);
    expect((await s.consultar(cajero, codigo)).saldo).toBe(50000);
    await expect(s.reintegrar(db, 4, pedido, 1)).rejects.toThrow('conciliación');
  });
  it('solo el supervisor anula una tarjeta sin usar con su caja abierta', async () => {
    const db = baseFalsa();
    const s = new TarjetasRegaloService(db);
    const a = await s.emitir(cajero, { monto: 40000, metodoPago: 'EFECTIVO', claveIdempotencia: 'emision-004' });
    const b = await s.emitir(cajero, { monto: 40000, metodoPago: 'NEQUI', claveIdempotencia: 'emision-005' });
    await s.redimir(db, 4, { id: 40, sucursalId: 2, cajaId: 7 }, b.codigo, 1000, 5);
    await expect(s.anular(cajero, a.codigo, 'cliente arrepentido')).rejects.toThrow('administrador');
    await expect(s.anular(admin, b.codigo, 'cliente arrepentido')).rejects.toThrow('ya se usó');
    expect((await s.anular(admin, a.codigo, 'cliente arrepentido')).estado).toBe('ANULADA');
    expect(await s.deCaja(4, 7)).toMatchObject({ total: 40000, efectivo: 0 });
    await expect(s.redimir(db, 4, { id: 41, sucursalId: 2, cajaId: 7 }, a.codigo, 1000, 5)).rejects.toThrow('no está activa');
  });

  it('crea lotes en blanco que solo sirven después de activarse en la caja', async () => {
    const db = baseFalsa();
    const s = new TarjetasRegaloService(db);
    await expect(s.crearLote(cajero, { cantidad: 5, claveIdempotencia: 'lote-0001' })).rejects.toThrow('administrador');
    const libre = await s.crearLote(admin, { cantidad: 5, claveIdempotencia: 'lote-0001', nombre: 'Navidad' });
    expect(libre).toMatchObject({ nombre: 'Navidad', cantidad: 5, sinActivar: 5, valorFijo: null });
    expect((await s.crearLote(admin, { cantidad: 5, claveIdempotencia: 'lote-0001' })).id).toBe(libre.id);
    const fijo = await s.crearLote(admin, { cantidad: 3, valorFijo: 50000, claveIdempotencia: 'lote-0002' });
    expect(fijo).toMatchObject({ numero: 2, nombre: 'Lote 2' });
    const { codigos } = await s.lote(admin, libre.id);
    expect(codigos.map((c: any) => c.consecutivo)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(codigos.map((c: any) => c.codigo)).size).toBe(5);
    const c1 = codigos[0].codigo;
    // En blanco no se puede pagar con ella ni aparece en el listado de vendidas.
    await expect(s.redimir(db, 4, { id: 50, sucursalId: 2, cajaId: 7 }, c1, 1000, 5)).rejects.toThrow('no se ha activado');
    expect((await s.listar(cajero)).tarjetas).toHaveLength(0);
    // Al escanearla en la caja se activa con el valor que pide el cliente.
    const t = await s.activar(cajero, c1.replace('-', '').toLowerCase(), { monto: 70000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-001', para: 'Luis' });
    expect(t).toMatchObject({ codigo: c1, saldo: 70000, estado: 'ACTIVA', para: 'Luis', lote: libre.id });
    expect((await s.activar(cajero, c1, { monto: 70000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-001' })).saldo).toBe(70000);
    await expect(s.activar(cajero, c1, { monto: 70000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-002' })).rejects.toThrow('ya está activa');
    expect(await s.deCaja(4, 7)).toMatchObject({ total: 70000, efectivo: 70000 });
    await s.redimir(db, 4, { id: 51, sucursalId: 2, cajaId: 7 }, c1, 20000, 5);
    expect((await s.consultar(cajero, c1)).saldo).toBe(50000);
    // Valor impreso: no se activa por otro valor.
    const cf = (await s.lote(admin, fijo.id)).codigos[0].codigo;
    await expect(s.activar(cajero, cf, { monto: 20000, metodoPago: 'NEQUI', claveIdempotencia: 'activa-003' })).rejects.toThrow('impreso');
    expect((await s.activar(cajero, cf, { monto: 50000, metodoPago: 'NEQUI', claveIdempotencia: 'activa-004' })).saldo).toBe(50000);
    expect((await s.lotes(admin)).find((l: any) => l.id === libre.id)).toMatchObject({ sinActivar: 4, activas: 1 });
    // Anular una impresa la deja en blanco para volver a venderla.
    expect((await s.anular(admin, cf, 'valor equivocado')).estado).toBe('SIN_ACTIVAR');
    expect(await s.deCaja(4, 7)).toMatchObject({ total: 70000 });
    expect((await s.activar(cajero, cf, { monto: 50000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-005' })).estado).toBe('ACTIVA');
    db.cajas[0].estado = 'CERRADA';
    await expect(s.activar(cajero, codigos[1].codigo, { monto: 20000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-006' })).rejects.toThrow('Abre la caja');
  });
  it('bloquea una tarjeta perdida y la desbloquea a su estado anterior', async () => {
    const db = baseFalsa();
    const s = new TarjetasRegaloService(db);
    const lote = await s.crearLote(admin, { cantidad: 2, claveIdempotencia: 'lote-0003' });
    const [a, b] = (await s.lote(admin, lote.id)).codigos.map((c: any) => c.codigo);
    await s.activar(cajero, a, { monto: 30000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-010' });
    await expect(s.bloquear(cajero, a, 'se le perdió')).rejects.toThrow('administrador');
    expect((await s.bloquear(admin, a, 'se le perdió')).estado).toBe('BLOQUEADA');
    expect((await s.bloquear(admin, b, 'robada del exhibidor')).estado).toBe('BLOQUEADA');
    await expect(s.redimir(db, 4, { id: 60, sucursalId: 2, cajaId: 7 }, a, 1000, 5)).rejects.toThrow('bloqueada');
    await expect(s.activar(cajero, b, { monto: 20000, metodoPago: 'EFECTIVO', claveIdempotencia: 'activa-011' })).rejects.toThrow('bloqueada');
    expect((await s.listar(cajero)).saldoPendiente).toBe(30000);
    expect((await s.desbloquear(admin, a)).estado).toBe('ACTIVA');
    expect((await s.desbloquear(admin, b)).estado).toBe('SIN_ACTIVAR');
    expect(() => validarLote({ cantidad: 1001, claveIdempotencia: 'lote-0004' })).toThrow('entre 1 y 1000');
    expect(() => validarLote({ cantidad: 10, valorFijo: 100, claveIdempotencia: 'lote-0004' })).toThrow('valor impreso');
  });
});
