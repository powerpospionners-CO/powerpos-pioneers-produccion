import { AsistenciaService } from './asistencia.service';
import { aInstante, codigoQr, codigoQrValido, clasificar, estadoHoy, huellaPin, local, lunes, minutosPorHora, productividadHistorica, resumir, sugerirPersonal, validarPin, validarTurno } from './asistencia.reglas';

jest.mock('../prisma/mysql-adapter', () => ({ ...jest.requireActual('../prisma/mysql-adapter'), motorBase: () => 'mysql' }));

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Tabla en memoria con la semántica mínima de asistencia_registros.
function baseFalsa() {
  const filas: any[] = [];
  let reloj = 0;
  const vale = (valor: any, cond: any) => {
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('in' in cond) return cond.in.includes(valor);
      if ('gte' in cond || 'lte' in cond) return (cond.gte === undefined || valor >= cond.gte) && (cond.lte === undefined || valor <= cond.lte);
    }
    return valor === cond;
  };
  const coincide = (f: any, w: any) => Object.entries(w || {}).every(([k, v]) => vale(f[k], v));
  const unica = (w: any) => { const u = w.empresaId_sucursalId_tipo_clave; return filas.find((f) => f.empresaId === u.empresaId && f.sucursalId === u.sucursalId && f.tipo === u.tipo && f.clave === u.clave) ?? null; };
  const orden = (fs: any[], o: any) => { if (!o) return fs; const [k, d] = Object.entries(o)[0] as [string, string]; return [...fs].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (d === 'desc' ? -1 : 1)); };
  const toca = (f: any, data: any) => { Object.assign(f, structuredClone(data)); f.actualizadoEn = new Date(++reloj); };
  const asistenciaRegistro = {
    findUnique: async ({ where }: any) => structuredClone(unica(where)),
    findFirst: async ({ where, orderBy }: any) => structuredClone(orden(filas.filter((f) => coincide(f, where)), orderBy)[0] ?? null),
    findMany: async ({ where, orderBy }: any) => structuredClone(orden(filas.filter((f) => coincide(f, where)), orderBy)),
    create: async ({ data }: any) => { if (unica({ empresaId_sucursalId_tipo_clave: data })) throw Object.assign(new Error('dup'), { code: 'P2002' }); const f = { creadoEn: new Date(++reloj), actualizadoEn: new Date(reloj), ...structuredClone(data) }; filas.push(f); return structuredClone(f); },
    update: async ({ where, data }: any) => { const f = filas.find((x) => x.id === where.id); toca(f, data); return structuredClone(f); },
    updateMany: async ({ where, data }: any) => { const fs = filas.filter((f) => coincide(f, where)); fs.forEach((f) => toca(f, data)); return { count: fs.length }; },
    deleteMany: async ({ where }: any) => { const antes = filas.length; for (let i = filas.length - 1; i >= 0; i--) if (coincide(filas[i], where)) filas.splice(i, 1); return { count: antes - filas.length }; },
  };
  const db: any = { filas, asistenciaRegistro, $executeRawUnsafe: jest.fn() };
  db.$transaction = async (fn: any) => fn(db);
  return db;
}

const admin = { id: 1, nombre: 'Admin', rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 2 };
const cajero = { id: 5, nombre: 'Caja', rol: 'CAJERO', empresaId: 4, sucursalId: 2 };
const en = (fecha: string, hora: string) => aInstante(fecha, hora);

beforeAll(() => { process.env.JWT_SECRET = 'secreto-de-prueba'; delete process.env.PERSONAL_ENCRYPTION_KEY; });

describe('Reglas de horarios', () => {
  it('usa la hora de Colombia y reconoce turnos que pasan la medianoche', () => {
    expect(local(new Date('2026-12-07T04:30:00Z'))).toMatchObject({ fecha: '2026-12-06', minuto: 23 * 60 + 30 });
    const t = validarTurno({ empleadoId: ID(1), fecha: '2026-12-07', inicio: '18:00', fin: '02:00' });
    expect((t.fin.getTime() - t.inicio.getTime()) / 3600000).toBe(8);
    expect(() => validarTurno({ empleadoId: ID(1), fecha: '2026-12-07', inicio: '08:00', fin: '08:10' })).toThrow('30 minutos');
    expect(lunes('2026-12-13')).toBe('2026-12-07');
  });

  it('rechaza PIN obvios y guarda solo una huella', () => {
    expect(() => validarPin('1111')).toThrow('obvio');
    expect(() => validarPin('1234')).toThrow('obvio');
    expect(() => validarPin('12a4')).toThrow('4 a 6');
    expect(validarPin(' 4821 ')).toBe('4821');
    expect(huellaPin('s', 4, 2, '4821')).not.toContain('4821');
    expect(huellaPin('s', 4, 2, '4821')).not.toBe(huellaPin('s', 4, 3, '4821'));
  });

  it('separa horas diurnas, nocturnas, extra y de domingo o festivo', () => {
    // Lunes 7 de diciembre de 2026: de 2:00 p. m. a 11:00 p. m. con un turno de 8 horas.
    const r = clasificar([{ inicio: en('2026-12-07', '14:00'), fin: en('2026-12-07', '23:00') }], 8 * 60);
    expect(r).toMatchObject({ total: 540, diurnas: 300, nocturnas: 180, extraDiurna: 0, extraNocturna: 60, descanso: 0 });
    // Martes 8 de diciembre es festivo (Inmaculada Concepción).
    expect(clasificar([{ inicio: en('2026-12-08', '10:00'), fin: en('2026-12-08', '12:00') }], 480).descanso).toBe(120);
  });

  it('resume tardanzas, ausencias y horas por día', () => {
    const turnos = [
      { id: 't1', empleadoId: 'a', fecha: '2026-12-01', inicio: en('2026-12-01', '08:00'), fin: en('2026-12-01', '16:00') },
      { id: 't2', empleadoId: 'a', fecha: '2026-12-02', inicio: en('2026-12-02', '08:00'), fin: en('2026-12-02', '16:00') },
    ];
    const marcas = [{ id: 'm1', empleadoId: 'a', fecha: '2026-12-01', inicio: en('2026-12-01', '08:20'), fin: en('2026-12-01', '17:20'), estado: 'CERRADA' }];
    const r = resumir(turnos, marcas, '2026-12-01', '2026-12-03', en('2026-12-05', '10:00'));
    expect(r).toMatchObject({ programado: 960, tardanzas: 1, minutosTarde: 20, ausencias: 1, diasTrabajados: 1 });
    expect(r.totales).toMatchObject({ total: 540, extraDiurna: 60 });
    expect(r.dias.map((d) => d.fecha)).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('da el estado del día de cada persona', () => {
    const t = [{ id: 't', empleadoId: 'a', fecha: '2026-12-07', inicio: en('2026-12-07', '08:00'), fin: en('2026-12-07', '16:00') }];
    expect(estadoHoy(t, [], en('2026-12-07', '07:50')).estado).toBe('PENDIENTE');
    expect(estadoHoy(t, [], en('2026-12-07', '08:30'))).toMatchObject({ estado: 'TARDE', tarde: 30 });
    expect(estadoHoy(t, [], en('2026-12-07', '17:00')).estado).toBe('AUSENTE');
    expect(estadoHoy(t, [{ id: 'm', empleadoId: 'a', fecha: '2026-12-07', inicio: en('2026-12-07', '08:02'), fin: null, estado: 'ABIERTA' }], en('2026-12-07', '09:00')).estado).toBe('TRABAJANDO');
  });
});

describe('Servicio de horarios', () => {
  async function preparado() {
    const db = baseFalsa();
    const s = new AsistenciaService(db);
    const ana = await s.agregarPersona(admin, { nombre: 'Ana', cargo: 'Mesera' });
    await s.asignarPin(admin, ana.id, { pin: '4821' });
    return { db, s, ana };
  }

  it('marca entrada y luego salida con el PIN, sin repetir en el mismo minuto', async () => {
    const { s } = await preparado();
    const entrada = await s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '08:00'));
    expect(entrada).toMatchObject({ tipo: 'ENTRADA', nombre: 'Ana', hora: '08:00' });
    await expect(s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '08:00'))).rejects.toThrow('hace un momento');
    const salida = await s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '16:30'));
    expect(salida).toMatchObject({ tipo: 'SALIDA', minutos: 510 });
  });

  it('avisa la llegada tarde frente al turno programado', async () => {
    const { s, ana } = await preparado();
    jest.useFakeTimers({ now: en('2026-12-06', '12:00') });
    await s.crearTurno(admin, { empleadoId: ana.id, fecha: '2026-12-07', inicio: '08:00', fin: '16:00' });
    jest.useRealTimers();
    await expect(s.crearTurno(admin, { empleadoId: ana.id, fecha: '2026-12-07', inicio: '15:00', fin: '18:00' })).rejects.toThrow('se cruza');
    expect(await s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '08:25'))).toMatchObject({ tipo: 'ENTRADA', tarde: 25, turno: { inicio: '08:00', fin: '16:00' } });
  });

  it('deja como olvidada una entrada sin salida de hace más de 18 horas', async () => {
    const { s, db } = await preparado();
    await s.marcar(cajero, { pin: '4821' }, en('2026-12-06', '08:00'));
    const nueva = await s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '09:00'));
    expect(nueva).toMatchObject({ tipo: 'ENTRADA', olvidadas: 1 });
    expect(db.filas.filter((f: any) => f.tipo === 'MARCA').map((f: any) => f.estado).sort()).toEqual(['ABIERTA', 'SIN_SALIDA']);
  });

  it('no repite PIN en la sede y frena los intentos fallidos', async () => {
    const { s } = await preparado();
    const beto = await s.agregarPersona(admin, { nombre: 'Beto' });
    await expect(s.asignarPin(admin, beto.id, { pin: '4821' })).rejects.toThrow('otra persona');
    for (let i = 0; i < 8; i++) await expect(s.marcar(cajero, { pin: '9999' })).rejects.toThrow('PIN incorrecto');
    await expect(s.marcar(cajero, { pin: '4821' })).rejects.toThrow('Demasiados');
  });

  it('solo el administrador o el gerente manejan horarios y reportes', async () => {
    const { s } = await preparado();
    await expect(s.turnos(cajero, '2026-12-07', '2026-12-13')).rejects.toThrow('administrador o el gerente');
    await expect(s.agregarPersona(cajero, { nombre: 'X' })).rejects.toThrow('administrador o el gerente');
  });

  it('copia una semana de turnos y arma el reporte con correcciones', async () => {
    const { s, ana } = await preparado();
    jest.useFakeTimers({ now: en('2026-12-20', '12:00') });
    try {
      await s.crearTurno(admin, { empleadoId: ana.id, fecha: '2026-12-07', inicio: '08:00', fin: '16:00' });
      expect(await s.copiarSemana(admin, { desde: '2026-12-09', hacia: '2026-12-14' })).toEqual({ copiados: 1, omitidos: 0 });
      expect(await s.copiarSemana(admin, { desde: '2026-12-07', hacia: '2026-12-14' })).toEqual({ copiados: 0, omitidos: 1 });
      await expect(s.registrarMarca(admin, { empleadoId: ana.id, fecha: '2026-12-14', entrada: '08:00', salida: '16:00', motivo: 'ok' })).rejects.toThrow('motivo');
      const { id } = await s.registrarMarca(admin, { empleadoId: ana.id, fecha: '2026-12-14', entrada: '08:00', salida: '17:00', motivo: 'Olvidó marcar' });
      const rep = await s.reporte(admin, '2026-12-07', '2026-12-14');
      expect(rep.filas[0]).toMatchObject({ persona: { nombre: 'Ana' }, ausencias: 1, diasTrabajados: 1, totales: { total: 540, extraDiurna: 60 } });
      await s.corregirMarca(admin, id, { anular: true, motivo: 'Registro duplicado' });
      expect((await s.reporte(admin, '2026-12-07', '2026-12-14')).filas[0]).toMatchObject({ ausencias: 2, diasTrabajados: 0 });
    } finally { jest.useRealTimers(); }
  });
});

describe('Marcación con QR desde el celular', () => {
  it('el código fijo no cambia y el dinámico vence a los pocos minutos', () => {
    const t = Date.parse('2026-12-07T13:00:30Z');
    expect(codigoQrValido('s', 'FIJO', codigoQr('s', 'FIJO'))).toBe(true);
    const dinamico = codigoQr('s', 'DINAMICO', t);
    expect(codigoQrValido('s', 'DINAMICO', dinamico, t + 90000)).toBe(true);
    expect(codigoQrValido('s', 'DINAMICO', dinamico, t + 5 * 60000)).toBe(false);
    expect(codigoQrValido('s', 'DINAMICO', 'xyz', t)).toBe(false);
  });

  it('marca sin sesión con el QR vigente y el PIN; renovar invalida el QR impreso', async () => {
    const db = baseFalsa();
    const s = new AsistenciaService(db);
    const ana = await s.agregarPersona(admin, { nombre: 'Ana' });
    await s.asignarPin(admin, ana.id, { pin: '4821' });
    const publico = { id: 0, rol: 'QR', empresaId: 4, sucursalId: 2 };
    await expect(s.marcarConQr(publico, { codigo: 'a'.repeat(24), pin: '4821' })).rejects.toThrow('no está activa');
    const { codigo, modo } = await s.qr(admin);
    expect(modo).toBe('FIJO');
    await expect(s.marcarConQr(publico, { codigo: 'b'.repeat(24), pin: '4821' })).rejects.toThrow('ya no es válido');
    const r = await s.marcarConQr(publico, { codigo, pin: '4821' }, { ip: '1.2.3.4' }, en('2026-12-07', '08:00'));
    expect(r).toMatchObject({ tipo: 'ENTRADA', nombre: 'Ana' });
    expect(db.filas.find((f: any) => f.tipo === 'MARCA').datos).toMatchObject({ origen: 'QR', entrada: { ip: '1.2.3.4' } });
    expect((await s.estadoQr(publico, codigo)).activo).toBe(true);
    await s.configurarQr(admin, { renovar: true });
    expect((await s.estadoQr(publico, codigo)).activo).toBe(false);
    await s.configurarQr(admin, { activo: false });
    const nuevo = (await s.qr(admin)).codigo;
    await expect(s.marcarConQr(publico, { codigo: nuevo, pin: '4821' })).rejects.toThrow('no está activa');
    await expect(s.configurarQr(cajero, { modo: 'DINAMICO' })).rejects.toThrow('administrador o el gerente');
  });
});

describe('Personal frente a las ventas', () => {
  it('reparte minutos por hora y calcula la productividad de referencia', () => {
    const m = minutosPorHora([{ inicio: en('2026-12-07', '08:30'), fin: en('2026-12-07', '10:00') }]);
    expect(Object.fromEntries(m)).toEqual({ '2026-12-07|8': 30, '2026-12-07|9': 60 });
    const ventas = new Map([['2026-12-07|8', 50000], ['2026-12-07|9', 300000]]);
    expect(productividadHistorica(ventas, m)).toBe(200000);
  });

  it('sugiere personas por día y hora con el promedio de las semanas', () => {
    const ventas = new Map([['2026-12-07|12', 400000], ['2026-12-14|12', 200000], ['2026-12-08|9', 10000]]);
    expect(sugerirPersonal(ventas, 2, 100000)).toEqual([
      { dia: 1, hora: 12, ventasEsperadas: 300000, personas: 3 },
      { dia: 2, hora: 9, ventasEsperadas: 5000, personas: 1 },
    ]);
  });

  it('cruza el costo de las horas trabajadas con las ventas del día', async () => {
    const db = baseFalsa();
    db.pedido = { findMany: jest.fn(async () => [{ total: 300000, creadoEn: en('2026-12-07', '12:20') }, { total: 100000, creadoEn: en('2026-12-07', '13:10') }]) };
    const s = new AsistenciaService(db);
    const ana = await s.agregarPersona(admin, { nombre: 'Ana' });
    await s.agregarPersona(admin, { nombre: 'Beto' });
    await s.configurarCostos(admin, { empleadoId: ana.id, valorHora: 10000 });
    await s.asignarPin(admin, ana.id, { pin: '4821' });
    await s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '12:00'));
    await s.marcar(cajero, { pin: '4821' }, en('2026-12-07', '14:00'));
    const r = await s.productividad(admin, '2026-12-07', '2026-12-07');
    expect(r.dias).toEqual([{ fecha: '2026-12-07', ventas: 400000, horas: 2, costo: 20000, porcentaje: 5, ventasPorHora: 200000 }]);
    expect(r.referencia).toBe(200000);
    expect(r.sinValorHora).toEqual([]);
    await expect(s.configurarCostos(admin, { ventasPorPersona: 5 })).rejects.toThrow('no son válidas');
    await expect(s.productividad(cajero, '2026-12-07', '2026-12-07')).rejects.toThrow();
  });
});

describe('Respuesta de marcación sin errores en la consola', () => {
  it('un PIN incorrecto llega como { ok: false } y los fallos inesperados siguen siendo error', async () => {
    const { resultadoMarca } = await import('./asistencia.controller');
    const { BadRequestException, HttpException } = await import('@nestjs/common');
    expect(await resultadoMarca(async () => { throw new BadRequestException('PIN incorrecto'); })).toEqual({ ok: false, mensaje: 'PIN incorrecto' });
    expect(await resultadoMarca(async () => { throw new HttpException('Demasiados PIN incorrectos', 429); })).toEqual({ ok: false, mensaje: 'Demasiados PIN incorrectos' });
    expect(await resultadoMarca(async () => ({ tipo: 'ENTRADA' }))).toEqual({ tipo: 'ENTRADA' });
    await expect(resultadoMarca(async () => { throw new Error('base caída'); })).rejects.toThrow('base caída');
  });
});
