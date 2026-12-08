import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { motorBase } from '../prisma/mysql-adapter';
import { jwtSecret } from '../auth/jwt-secret';
import { descifrar, identidad } from '../personal/personal.reglas';
import {
  aInstante, HORAS_MES, minutosPorHora, productividadHistorica, sugerirPersonal, codigoQr, codigoQrValido, estadoHoy, MODOS_QR, ModoQr, VENTANA_QR_MS, fechaValida, hhmm, hoyColombia, huellaPin, local, lunes, Marca, REPETICION_MIN_MS, resumir, SESION_MAXIMA_MIN,
  sumarDias, Turno, validarNombre, validarPin, validarTurno,
} from './asistencia.reglas';

export type ActorAsistencia = { id: number; nombre?: string; rol: string; empresaId: number; sucursalId: number };
export type Persona = { id: string; nombre: string; cargo: string; origen: 'PERSONAL' | 'HORARIOS'; tienePin: boolean; valorHora: number | null; valorHoraManual: boolean };

const SUPERVISOR = ['ADMIN_EMPRESA', 'GERENTE'];
const RANGO_MAXIMO_DIAS = 62;
// Intentos fallidos de PIN por sede antes de pausar la marcación un momento.
const INTENTOS = 8;
const VENTANA_MS = 5 * 60000;

@Injectable()
export class AsistenciaService {
  private readonly logger = new Logger(AsistenciaService.name);
  private readonly fallos = new Map<string, number[]>();
  private tablaLista = false;
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: any): any {
    return tx || this.prisma;
  }

  private scope(a: ActorAsistencia) {
    if (!Number.isSafeInteger(a?.empresaId) || !Number.isSafeInteger(a?.sucursalId) || a.sucursalId < 1) throw new ForbiddenException('Selecciona una sede válida');
    return { empresaId: a.empresaId, sucursalId: a.sucursalId };
  }

  private supervisor(a: ActorAsistencia) {
    if (!SUPERVISOR.includes(a.rol)) throw new ForbiddenException('Solo el administrador o el gerente manejan los horarios');
  }

  // DDL aditivo: crea la tabla de la sede si aún no existe.
  async preparar() {
    if (this.tablaLista) return;
    const mysql = motorBase() === 'mysql';
    await this.prisma.$executeRawUnsafe(
      mysql
        ? `CREATE TABLE IF NOT EXISTS asistencia_registros (id VARCHAR(36) NOT NULL PRIMARY KEY, empresaId INT NOT NULL, sucursalId INT NOT NULL, tipo VARCHAR(12) NOT NULL, clave VARCHAR(64) NOT NULL, empleadoId VARCHAR(36) NOT NULL, fecha VARCHAR(10) NOT NULL, inicio DATETIME(3) NULL, fin DATETIME(3) NULL, estado VARCHAR(16) NOT NULL, datos JSON NOT NULL, usuarioId INT NOT NULL, creadoEn DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), actualizadoEn DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), UNIQUE KEY asistencia_clave (empresaId,sucursalId,tipo,clave), KEY asistencia_fecha (empresaId,sucursalId,tipo,fecha), KEY asistencia_empleado (empresaId,sucursalId,tipo,empleadoId)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
        : `CREATE TABLE IF NOT EXISTS asistencia_registros (id VARCHAR(36) PRIMARY KEY, "empresaId" INTEGER NOT NULL, "sucursalId" INTEGER NOT NULL, tipo VARCHAR(12) NOT NULL, clave VARCHAR(64) NOT NULL, "empleadoId" VARCHAR(36) NOT NULL, fecha VARCHAR(10) NOT NULL, inicio TIMESTAMP(3), fin TIMESTAMP(3), estado VARCHAR(16) NOT NULL, datos JSONB NOT NULL, "usuarioId" INTEGER NOT NULL, "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "actualizadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE ("empresaId","sucursalId",tipo,clave))`,
    );
    if (!mysql) await this.prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS asistencia_fecha ON asistencia_registros ("empresaId","sucursalId",tipo,fecha)`);
    this.tablaLista = true;
  }

  private registros(a: ActorAsistencia, tipo: string, filtro: Record<string, unknown> = {}, tx?: any): Promise<any[]> {
    return this.db(tx).asistenciaRegistro.findMany({ where: { ...this.scope(a), tipo, ...filtro }, orderBy: { creadoEn: 'asc' } });
  }

  // Personas: los empleados activos del módulo Personal (si la empresa lo usa) y las que se agregan en Horarios.
  async personas(a: ActorAsistencia, tx?: any): Promise<Persona[]> {
    await this.preparar();
    const pines = new Set((await this.registros(a, 'PIN', {}, tx)).map((r) => r.empleadoId));
    const costos = await this.costos(a, tx);
    const propias = (await this.registros(a, 'PERSONA', { estado: 'ACTIVA' }, tx)).map((r) => ({ id: r.empleadoId, nombre: r.datos?.nombre || 'Sin nombre', cargo: r.datos?.cargo || '', origen: 'HORARIOS' as const, base: null as number | null }));
    let delPersonal: Array<Omit<Persona, 'tienePin' | 'valorHora' | 'valorHoraManual'> & { base: number | null }> = [];
    if (process.env.PERSONAL_ENCRYPTION_KEY) {
      try {
        const filas: any[] = await this.db(tx).personalRegistro.findMany({ where: { ...this.scope(a), tipo: 'EMPLEADO', estado: 'ACTIVO' }, take: 500 });
        // Valor hora aproximado: salario mensual sobre las horas laborales del mes (sin prestaciones).
        delPersonal = filas.map((r) => { const d = descifrar(r.datos, identidad(r)); return { id: r.id, nombre: d?.nombre || 'Empleado', cargo: d?.cargo || '', origen: 'PERSONAL' as const, base: Number(d?.salarioCentavos) > 0 ? Math.round(Number(d.salarioCentavos) / 100 / HORAS_MES) : null }; });
      } catch (e) {
        if (e?.code !== 'P2021') this.logger.warn(`No se pudieron leer los empleados de Personal: ${e?.message}`);
      }
    }
    return [...delPersonal, ...propias].map(({ base, ...p }) => {
      const manual = costos.valores[p.id];
      // El valor que sale del salario solo lo ve el administrador de la empresa.
      return { ...p, tienePin: pines.has(p.id), valorHora: manual ?? (a.rol === 'ADMIN_EMPRESA' ? base : null), valorHoraManual: manual !== undefined };
    }).sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  }

  private async persona(a: ActorAsistencia, id: string, tx?: any) {
    const p = (await this.personas(a, tx)).find((x) => x.id === id);
    if (!p) throw new NotFoundException('No se encontró esa persona en esta sede');
    return p;
  }

  private async costos(a: ActorAsistencia, tx?: any): Promise<{ valores: Record<string, number>; ventasPorPersona: number | null }> {
    const r = await this.db(tx).asistenciaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.scope(a), tipo: 'CONFIG', clave: 'costos' } } });
    return { valores: r?.datos?.valores ?? {}, ventasPorPersona: r?.datos?.ventasPorPersona ?? null };
  }

  // Valor hora por persona (reemplaza el calculado del salario) y la meta de ventas por persona-hora.
  async configurarCostos(a: ActorAsistencia, body: any) {
    this.supervisor(a);
    await this.preparar();
    const actual = await this.costos(a);
    const valores = { ...actual.valores };
    if (body?.empleadoId !== undefined) {
      const p = await this.persona(a, String(body.empleadoId));
      if (body.valorHora === null || body.valorHora === '') delete valores[p.id];
      else {
        const v = Number(body.valorHora);
        if (!Number.isFinite(v) || v < 0 || v > 1000000) throw new BadRequestException('El valor hora no es válido');
        valores[p.id] = Math.round(v);
      }
    }
    let ventasPorPersona = actual.ventasPorPersona;
    if (body?.ventasPorPersona !== undefined) {
      const v = body.ventasPorPersona === null || body.ventasPorPersona === '' ? null : Number(body.ventasPorPersona);
      if (v !== null && (!Number.isFinite(v) || v < 1000 || v > 100000000)) throw new BadRequestException('Las ventas por persona-hora no son válidas');
      ventasPorPersona = v === null ? null : Math.round(v);
    }
    const datos = { valores, ventasPorPersona };
    const clave = { empresaId_sucursalId_tipo_clave: { ...this.scope(a), tipo: 'CONFIG', clave: 'costos' } };
    const previo = await this.db().asistenciaRegistro.findUnique({ where: clave });
    if (previo) await this.db().asistenciaRegistro.update({ where: { id: previo.id }, data: { datos } });
    else await this.db().asistenciaRegistro.create({ data: { id: randomUUID(), ...this.scope(a), tipo: 'CONFIG', clave: 'costos', empleadoId: 'costos', fecha: hoyColombia(), estado: 'ACTIVO', datos, usuarioId: a.id } });
    return datos;
  }

  // Ventas por fecha y hora de Colombia, sin ventas anuladas.
  private async ventasPorHora(a: ActorAsistencia, desde: string, hasta: string) {
    const pedidos: any[] = await this.db().pedido.findMany({
      where: { sucursalId: a.sucursalId, sucursal: { empresaId: a.empresaId }, estado: { not: 'ANULADO' }, creadoEn: { gte: aInstante(desde, '00:00'), lt: aInstante(sumarDias(hasta, 1), '00:00') } },
      select: { total: true, creadoEn: true }, take: 300000,
    });
    const m = new Map<string, number>();
    for (const p of pedidos) {
      const l = local(new Date(p.creadoEn));
      const k = `${l.fecha}|${Math.floor(l.minuto / 60)}`;
      m.set(k, (m.get(k) ?? 0) + Number(p.total));
    }
    return m;
  }

  private async minutosTrabajados(a: ActorAsistencia, desde: string, hasta: string) {
    const marcas = (await this.registros(a, 'MARCA', { estado: 'CERRADA', fecha: { gte: sumarDias(desde, -1), lte: hasta } })).map(aMarca);
    const porPersona = new Map<string, Map<string, number>>();
    for (const m of marcas) {
      const horas = minutosPorHora([{ inicio: m.inicio, fin: m.fin! }]);
      const actual = porPersona.get(m.empleadoId) ?? new Map<string, number>();
      for (const [k, v] of horas) if (k.slice(0, 10) >= desde && k.slice(0, 10) <= hasta) actual.set(k, (actual.get(k) ?? 0) + v);
      porPersona.set(m.empleadoId, actual);
    }
    return porPersona;
  }

  // Costo de personal frente a las ventas, por día y por hora.
  async productividad(a: ActorAsistencia, desde: unknown, hasta: unknown) {
    this.supervisor(a);
    await this.preparar();
    const r = this.rango(desde, hasta);
    const [ventas, porPersona, personas, costos] = await Promise.all([this.ventasPorHora(a, r.desde, r.hasta), this.minutosTrabajados(a, r.desde, r.hasta), this.personas(a), this.costos(a)]);
    const valor = new Map(personas.map((p) => [p.id, p.valorHora]));
    const sinValor = new Set<string>();
    const dias = new Map<string, { ventas: number; minutos: number; costo: number }>();
    const horas = new Map<number, { ventas: number; minutos: number; dias: Set<string> }>();
    const total = new Map<string, number>();
    const dia = (f: string) => dias.get(f) ?? { ventas: 0, minutos: 0, costo: 0 };
    const hora = (h: number) => horas.get(h) ?? { ventas: 0, minutos: 0, dias: new Set<string>() };
    for (const [k, v] of ventas) { const [f, h] = k.split('|'); const d = dia(f); d.ventas += v; dias.set(f, d); const x = hora(Number(h)); x.ventas += v; x.dias.add(f); horas.set(Number(h), x); }
    for (const [id, mapa] of porPersona) for (const [k, minutos] of mapa) {
      const [f, h] = k.split('|');
      const vh = valor.get(id);
      if (vh == null) sinValor.add(id);
      const d = dia(f); d.minutos += minutos; d.costo += ((vh ?? 0) * minutos) / 60; dias.set(f, d);
      const x = hora(Number(h)); x.minutos += minutos; x.dias.add(f); horas.set(Number(h), x);
      total.set(k, (total.get(k) ?? 0) + minutos);
    }
    const lista = [...dias].sort(([x], [y]) => x.localeCompare(y)).map(([fecha, d]) => ({ fecha, ventas: Math.round(d.ventas), horas: Math.round(d.minutos / 6) / 10, costo: Math.round(d.costo), porcentaje: d.ventas > 0 ? Math.round((d.costo / d.ventas) * 1000) / 10 : null, ventasPorHora: d.minutos > 0 ? Math.round(d.ventas / (d.minutos / 60)) : null }));
    const suma = lista.reduce((s, d) => ({ ventas: s.ventas + d.ventas, costo: s.costo + d.costo, horas: s.horas + d.horas }), { ventas: 0, costo: 0, horas: 0 });
    return {
      ...r,
      dias: lista,
      porHora: [...horas].sort(([x], [y]) => x - y).map(([h, x]) => ({ hora: h, ventasPromedio: Math.round(x.ventas / Math.max(1, x.dias.size)), personasPromedio: Math.round((x.minutos / 60 / Math.max(1, x.dias.size)) * 10) / 10, ventasPorPersona: x.minutos > 0 ? Math.round(x.ventas / (x.minutos / 60)) : null })),
      totales: { ...suma, horas: Math.round(suma.horas * 10) / 10, porcentaje: suma.ventas > 0 ? Math.round((suma.costo / suma.ventas) * 1000) / 10 : null },
      referencia: productividadHistorica(ventas, total),
      meta: costos.ventasPorPersona,
      sinValorHora: personas.filter((p) => sinValor.has(p.id)).map((p) => p.nombre),
    };
  }

  // Personas sugeridas por hora para una semana, según las ventas de las últimas 8 semanas.
  async sugerencia(a: ActorAsistencia, semana: unknown, ahora = new Date()) {
    this.supervisor(a);
    await this.preparar();
    const desdeSemana = lunes(fechaValida(semana, 'semana'));
    const hasta = sumarDias(lunes(hoyColombia(ahora)), -1);
    const desde = sumarDias(hasta, -55);
    const [ventas, porPersona, costos, turnos] = await Promise.all([
      this.ventasPorHora(a, desde, hasta), this.minutosTrabajados(a, desde, hasta), this.costos(a),
      this.registros(a, 'TURNO', { estado: 'ACTIVO', fecha: { gte: sumarDias(desdeSemana, -1), lte: sumarDias(desdeSemana, 6) } }),
    ]);
    const total = new Map<string, number>();
    for (const mapa of porPersona.values()) for (const [k, v] of mapa) total.set(k, (total.get(k) ?? 0) + v);
    const referencia = productividadHistorica(ventas, total);
    const meta = costos.ventasPorPersona ?? referencia;
    // Turnos ya programados: personas por día de la semana y hora.
    const programados = minutosPorHoraTurnos(turnos.map(aTurno), desdeSemana);
    if (!meta) return { semana: desdeSemana, meta: null, referencia, celdas: [], semanasHistoria: 8 };
    const semanas = Math.max(1, new Set([...ventas.keys()].map((k) => lunes(k.slice(0, 10)))).size);
    const celdas = sugerirPersonal(ventas, semanas, meta).map((c) => ({ ...c, programadas: programados.get(`${c.dia}|${c.hora}`) ?? 0 }));
    return { semana: desdeSemana, meta, referencia, celdas, semanasHistoria: semanas };
  }

  async agregarPersona(a: ActorAsistencia, body: any) {
    this.supervisor(a);
    await this.preparar();
    const id = randomUUID();
    await this.db().asistenciaRegistro.create({ data: { id, ...this.scope(a), tipo: 'PERSONA', clave: id, empleadoId: id, fecha: hoyColombia(), estado: 'ACTIVA', datos: { nombre: validarNombre(body?.nombre), cargo: typeof body?.cargo === 'string' ? body.cargo.trim().slice(0, 60) : '' }, usuarioId: a.id } });
    return this.persona(a, id);
  }

  async retirarPersona(a: ActorAsistencia, id: string) {
    this.supervisor(a);
    await this.preparar();
    const n = await this.db().asistenciaRegistro.updateMany({ where: { ...this.scope(a), tipo: 'PERSONA', empleadoId: id, estado: 'ACTIVA' }, data: { estado: 'RETIRADA' } });
    if (!n.count) throw new NotFoundException('Solo se retiran aquí las personas agregadas en Horarios; las del módulo Personal se retiran allá');
    await this.db().asistenciaRegistro.deleteMany({ where: { ...this.scope(a), tipo: 'PIN', empleadoId: id } });
    return { ok: true };
  }

  async asignarPin(a: ActorAsistencia, empleadoId: string, body: any) {
    this.supervisor(a);
    const pin = validarPin(body?.pin);
    const p = await this.persona(a, empleadoId);
    const clave = huellaPin(jwtSecret(), a.empresaId, a.sucursalId, pin);
    return this.prisma.$transaction(async (tx: any) => {
      const otro = await tx.asistenciaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.scope(a), tipo: 'PIN', clave } } });
      if (otro && otro.empleadoId !== empleadoId) throw new ConflictException('Ese PIN ya lo tiene otra persona de la sede. Elige otro.');
      await tx.asistenciaRegistro.deleteMany({ where: { ...this.scope(a), tipo: 'PIN', empleadoId } });
      await tx.asistenciaRegistro.create({ data: { id: randomUUID(), ...this.scope(a), tipo: 'PIN', clave, empleadoId, fecha: hoyColombia(), estado: 'ACTIVO', datos: { nombre: p.nombre }, usuarioId: a.id } });
      return { ok: true, nombre: p.nombre };
    });
  }

  private frenarIntentos(a: ActorAsistencia) {
    const k = `${a.empresaId}:${a.sucursalId}`;
    const ahora = Date.now();
    const recientes = (this.fallos.get(k) ?? []).filter((t) => ahora - t < VENTANA_MS);
    this.fallos.set(k, recientes);
    if (recientes.length >= INTENTOS) throw new HttpException('Demasiados PIN incorrectos. Espera unos minutos y vuelve a intentar.', HttpStatus.TOO_MANY_REQUESTS);
    return () => { recientes.push(ahora); this.fallos.set(k, recientes); };
  }

  private async configQr(a: ActorAsistencia, crear: boolean, tx?: any) {
    await this.preparar();
    const db = this.db(tx);
    let c = await db.asistenciaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.scope(a), tipo: 'CONFIG', clave: 'qr' } } });
    if (!c && crear) {
      try {
        c = await db.asistenciaRegistro.create({ data: { id: randomUUID(), ...this.scope(a), tipo: 'CONFIG', clave: 'qr', empleadoId: 'qr', fecha: hoyColombia(), estado: 'ACTIVO', datos: { secreto: randomBytes(32).toString('hex'), modo: 'FIJO' }, usuarioId: a.id } });
      } catch (e) {
        if (e?.code !== 'P2002') throw e;
        c = await db.asistenciaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.scope(a), tipo: 'CONFIG', clave: 'qr' } } });
      }
    }
    return c as { id: string; estado: string; datos: { secreto: string; modo: ModoQr } } | null;
  }

  // Datos para mostrar o imprimir el QR de marcación de la sede.
  async qr(a: ActorAsistencia, ahora = Date.now()) {
    this.supervisor(a);
    const c = (await this.configQr(a, true))!;
    const modo = c.datos.modo;
    return { empresaId: a.empresaId, sucursalId: a.sucursalId, modo, activo: c.estado === 'ACTIVO', codigo: codigoQr(c.datos.secreto, modo, ahora), cambiaEn: modo === 'DINAMICO' ? VENTANA_QR_MS - (ahora % VENTANA_QR_MS) : null };
  }

  async configurarQr(a: ActorAsistencia, body: any) {
    this.supervisor(a);
    const c = (await this.configQr(a, true))!;
    const modo = body?.modo === undefined ? c.datos.modo : body.modo;
    if (!MODOS_QR.includes(modo)) throw new BadRequestException('Modo de QR no válido');
    const activo = body?.activo === undefined ? c.estado === 'ACTIVO' : body.activo === true;
    // Renovar invalida el QR impreso anterior.
    const secreto = body?.renovar === true ? randomBytes(32).toString('hex') : c.datos.secreto;
    await this.db().asistenciaRegistro.update({ where: { id: c.id }, data: { estado: activo ? 'ACTIVO' : 'INACTIVO', datos: { secreto, modo, cambiadoPor: a.nombre || a.id, cambiadoEn: new Date().toISOString() } } });
    return this.qr(a);
  }

  // Marcación desde el celular del empleado: escanea el QR del local y escribe su PIN, sin iniciar sesión.
  async marcarConQr(a: ActorAsistencia, body: any, origen: { ip?: string; agente?: string } = {}, ahora = new Date()) {
    const c = await this.configQr(a, false);
    if (!c || c.estado !== 'ACTIVO') throw new ForbiddenException('La marcación con QR no está activa en esta sede');
    if (!codigoQrValido(c.datos.secreto, c.datos.modo, body?.codigo, ahora.getTime()))
      throw new ForbiddenException(c.datos.modo === 'DINAMICO' ? 'El código ya cambió. Vuelve a escanear el QR de la pantalla.' : 'Este QR ya no es válido. Pide el nuevo al administrador.');
    return this.marcar({ ...a, id: 0, nombre: 'QR', rol: 'QR' }, body, ahora, { origen: 'QR', ip: (origen.ip || '').slice(0, 64), agente: (origen.agente || '').slice(0, 160) });
  }

  async estadoQr(a: ActorAsistencia, codigo: unknown) {
    const c = await this.configQr(a, false);
    return { activo: !!c && c.estado === 'ACTIVO' && codigoQrValido(c.datos.secreto, c.datos.modo, codigo), modo: c?.datos.modo ?? null };
  }

  // Marca entrada o salida con el PIN de la persona, desde el equipo de la sede.
  async marcar(a: ActorAsistencia, body: any, ahora = new Date(), via: Record<string, string> = { origen: 'PIN' }) {
    await this.preparar();
    const fallo = this.frenarIntentos(a);
    const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
    if (!/^\d{4,6}$/.test(pin)) { fallo(); throw new BadRequestException('PIN incorrecto'); }
    const registroPin = await this.db().asistenciaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.scope(a), tipo: 'PIN', clave: huellaPin(jwtSecret(), a.empresaId, a.sucursalId, pin) } } });
    if (!registroPin) { fallo(); throw new BadRequestException('PIN incorrecto'); }
    const empleadoId = registroPin.empleadoId;
    const nombre = registroPin.datos?.nombre || 'Persona';
    return this.prisma.$transaction(async (tx: any) => {
      const abiertas: any[] = await tx.asistenciaRegistro.findMany({ where: { ...this.scope(a), tipo: 'MARCA', empleadoId, estado: 'ABIERTA' }, orderBy: { inicio: 'desc' } });
      const ultima = await tx.asistenciaRegistro.findFirst({ where: { ...this.scope(a), tipo: 'MARCA', empleadoId }, orderBy: { actualizadoEn: 'desc' } });
      const ultimaHora = ultima ? Math.max(new Date(ultima.inicio).getTime(), ultima.fin ? new Date(ultima.fin).getTime() : 0) : 0;
      if (ultimaHora && ahora.getTime() - ultimaHora < REPETICION_MIN_MS) throw new ConflictException(`${nombre}, ya marcaste hace un momento`);
      const abierta = abiertas[0];
      const quien = { usuarioId: a.id, usuario: a.nombre || '', ...via };
      if (abierta && ahora.getTime() - new Date(abierta.inicio).getTime() <= SESION_MAXIMA_MIN * 60000) {
        const n = await tx.asistenciaRegistro.updateMany({ where: { id: abierta.id, estado: 'ABIERTA' }, data: { fin: ahora, estado: 'CERRADA', datos: { ...abierta.datos, salida: quien } } });
        if (!n.count) throw new ConflictException('La marca cambió mientras se registraba. Intenta de nuevo.');
        return { tipo: 'SALIDA', nombre, hora: hhmm(ahora), minutos: Math.round((ahora.getTime() - new Date(abierta.inicio).getTime()) / 60000) };
      }
      // Entradas olvidadas (sin salida) quedan para que el administrador las corrija.
      for (const vieja of abiertas) await tx.asistenciaRegistro.update({ where: { id: vieja.id }, data: { estado: 'SIN_SALIDA' } });
      const id = randomUUID();
      await tx.asistenciaRegistro.create({ data: { id, ...this.scope(a), tipo: 'MARCA', clave: id, empleadoId, fecha: local(ahora).fecha, inicio: ahora, fin: null, estado: 'ABIERTA', datos: { nombre, origen: via.origen, entrada: quien }, usuarioId: a.id } });
      const hoy = local(ahora).fecha;
      const turnos = (await tx.asistenciaRegistro.findMany({ where: { ...this.scope(a), tipo: 'TURNO', empleadoId, fecha: { in: [sumarDias(hoy, -1), hoy] }, estado: 'ACTIVO' } })).map(aTurno);
      const turno = turnos.filter((t: Turno) => t.fin.getTime() > ahora.getTime()).sort((x: Turno, y: Turno) => x.inicio.getTime() - y.inicio.getTime())[0];
      const tarde = turno ? Math.round((ahora.getTime() - turno.inicio.getTime()) / 60000) : 0;
      return { tipo: 'ENTRADA', nombre, hora: hhmm(ahora), ...(turno ? { turno: { inicio: hhmm(turno.inicio), fin: hhmm(turno.fin) } } : {}), ...(tarde > 5 ? { tarde } : {}), olvidadas: abiertas.length };
    });
  }

  private rango(desde: unknown, hasta: unknown) {
    const d = fechaValida(desde, 'fecha inicial');
    const h = fechaValida(hasta, 'fecha final');
    if (h < d) throw new BadRequestException('La fecha final debe ser posterior a la inicial');
    if ((Date.parse(h) - Date.parse(d)) / 86400000 > RANGO_MAXIMO_DIAS) throw new BadRequestException(`Consulta máximo ${RANGO_MAXIMO_DIAS} días`);
    return { desde: d, hasta: h };
  }

  async turnos(a: ActorAsistencia, desde: unknown, hasta: unknown) {
    this.supervisor(a);
    await this.preparar();
    const r = this.rango(desde, hasta);
    const [personas, filas] = await Promise.all([this.personas(a), this.registros(a, 'TURNO', { estado: 'ACTIVO', fecha: { gte: r.desde, lte: r.hasta } })]);
    return { ...r, personas, turnos: filas.map((t) => ({ id: t.id, empleadoId: t.empleadoId, fecha: t.fecha, inicio: hhmm(new Date(t.inicio)), fin: hhmm(new Date(t.fin)), nota: t.datos?.nota || '' })) };
  }

  async crearTurno(a: ActorAsistencia, body: any) {
    this.supervisor(a);
    await this.preparar();
    const t = validarTurno(body);
    await this.persona(a, t.empleadoId);
    const cruces = (await this.registros(a, 'TURNO', { estado: 'ACTIVO', empleadoId: t.empleadoId, fecha: { gte: sumarDias(t.fecha, -1), lte: sumarDias(t.fecha, 1) } }))
      .filter((x) => new Date(x.inicio) < t.fin && new Date(x.fin) > t.inicio);
    if (cruces.length) throw new ConflictException('Ese turno se cruza con otro de la misma persona');
    const id = randomUUID();
    await this.db().asistenciaRegistro.create({ data: { id, ...this.scope(a), tipo: 'TURNO', clave: id, empleadoId: t.empleadoId, fecha: t.fecha, inicio: t.inicio, fin: t.fin, estado: 'ACTIVO', datos: { nota: t.nota }, usuarioId: a.id } });
    return { id, empleadoId: t.empleadoId, fecha: t.fecha, inicio: hhmm(t.inicio), fin: hhmm(t.fin), nota: t.nota };
  }

  async eliminarTurno(a: ActorAsistencia, id: string) {
    this.supervisor(a);
    await this.preparar();
    const n = await this.db().asistenciaRegistro.updateMany({ where: { ...this.scope(a), tipo: 'TURNO', id, estado: 'ACTIVO' }, data: { estado: 'ELIMINADO' } });
    if (!n.count) throw new NotFoundException('Ese turno ya no existe');
    return { ok: true };
  }

  // Copia los turnos de una semana (lunes a domingo) a otra, sin duplicar los que ya existan.
  async copiarSemana(a: ActorAsistencia, body: any) {
    this.supervisor(a);
    await this.preparar();
    const origen = lunes(fechaValida(body?.desde, 'semana de origen'));
    const destino = lunes(fechaValida(body?.hacia, 'semana de destino'));
    if (origen === destino) throw new BadRequestException('Elige otra semana de destino');
    const dias = Math.round((Date.parse(destino) - Date.parse(origen)) / 86400000);
    const fuente = await this.registros(a, 'TURNO', { estado: 'ACTIVO', fecha: { gte: origen, lte: sumarDias(origen, 6) } });
    const existentes = (await this.registros(a, 'TURNO', { estado: 'ACTIVO', fecha: { gte: sumarDias(destino, -1), lte: sumarDias(destino, 7) } })).map(aTurno);
    const activos = new Set((await this.personas(a)).map((p) => p.id));
    let copiados = 0, omitidos = 0;
    for (const t of fuente) {
      const inicio = new Date(new Date(t.inicio).getTime() + dias * 86400000);
      const fin = new Date(new Date(t.fin).getTime() + dias * 86400000);
      if (!activos.has(t.empleadoId) || existentes.some((e) => e.empleadoId === t.empleadoId && e.inicio < fin && e.fin > inicio)) { omitidos++; continue; }
      const id = randomUUID();
      await this.db().asistenciaRegistro.create({ data: { id, ...this.scope(a), tipo: 'TURNO', clave: id, empleadoId: t.empleadoId, fecha: sumarDias(t.fecha, dias), inicio, fin, estado: 'ACTIVO', datos: { nota: t.datos?.nota || '' }, usuarioId: a.id } });
      existentes.push({ id, empleadoId: t.empleadoId, fecha: sumarDias(t.fecha, dias), inicio, fin });
      copiados++;
    }
    return { copiados, omitidos };
  }

  // Tablero del día: quién está trabajando, quién llegó tarde y quién no ha llegado.
  async hoy(a: ActorAsistencia, ahora = new Date()) {
    this.supervisor(a);
    await this.preparar();
    const hoy = local(ahora).fecha;
    const [personas, turnos, marcas] = await Promise.all([
      this.personas(a),
      this.registros(a, 'TURNO', { estado: 'ACTIVO', fecha: { in: [sumarDias(hoy, -1), hoy] } }),
      this.registros(a, 'MARCA', { estado: { in: ['ABIERTA', 'CERRADA', 'SIN_SALIDA'] }, fecha: { gte: sumarDias(hoy, -1) } }),
    ]);
    const filas = personas.map((p) => {
      // Del día anterior solo cuentan los turnos de noche que siguen en curso.
      const ts = turnos.map(aTurno).filter((t) => t.empleadoId === p.id && (t.fecha === hoy || t.fin.getTime() > ahora.getTime()));
      const ms = marcas.map(aMarca).filter((m) => m.empleadoId === p.id && (m.fecha === hoy || (!m.fin && m.estado === 'ABIERTA')));
      return { persona: p, ...estadoHoy(ts, ms, ahora) };
    }).filter((f) => f.estado !== 'SIN_TURNO');
    const sinSalida = marcas.filter((m) => m.estado === 'SIN_SALIDA' || (m.estado === 'ABIERTA' && ahora.getTime() - new Date(m.inicio).getTime() > SESION_MAXIMA_MIN * 60000))
      .map((m) => ({ id: m.id, empleadoId: m.empleadoId, nombre: m.datos?.nombre || '', entrada: new Date(m.inicio).toISOString() }));
    return { fecha: hoy, filas, sinSalida };
  }

  async reporte(a: ActorAsistencia, desde: unknown, hasta: unknown, ahora = new Date()) {
    this.supervisor(a);
    await this.preparar();
    const r = this.rango(desde, hasta);
    const [personas, turnos, marcas] = await Promise.all([
      this.personas(a),
      this.registros(a, 'TURNO', { estado: 'ACTIVO', fecha: { gte: r.desde, lte: r.hasta } }),
      this.registros(a, 'MARCA', { fecha: { gte: r.desde, lte: r.hasta } }),
    ]);
    const ids = new Set([...turnos, ...marcas].map((x) => x.empleadoId));
    // Incluye a quienes marcaron aunque ya no estén activos.
    const todas = [...personas, ...[...ids].filter((id) => !personas.some((p) => p.id === id)).map((id) => ({ id, nombre: marcas.find((m) => m.empleadoId === id)?.datos?.nombre || 'Persona retirada', cargo: '', origen: 'HORARIOS' as const, tienePin: false }))];
    const filas = todas.filter((p) => ids.has(p.id)).map((p) => ({
      persona: p,
      ...resumir(turnos.map(aTurno).filter((t) => t.empleadoId === p.id), marcas.map(aMarca).filter((m) => m.empleadoId === p.id), r.desde, r.hasta, ahora),
    }));
    return { ...r, filas };
  }

  // Corrección manual de marcas (olvidos, errores): queda el motivo y quién la hizo.
  async registrarMarca(a: ActorAsistencia, body: any) {
    this.supervisor(a);
    await this.preparar();
    const { entrada, salida } = this.horasMarca(body);
    const motivo = this.motivo(body);
    const p = await this.persona(a, typeof body?.empleadoId === 'string' ? body.empleadoId : '');
    const id = randomUUID();
    await this.db().asistenciaRegistro.create({ data: { id, ...this.scope(a), tipo: 'MARCA', clave: id, empleadoId: p.id, fecha: local(entrada).fecha, inicio: entrada, fin: salida, estado: salida ? 'CERRADA' : 'ABIERTA', datos: { nombre: p.nombre, origen: 'MANUAL', historial: [{ por: a.nombre || a.id, en: new Date().toISOString(), motivo, accion: 'CREAR' }] }, usuarioId: a.id } });
    return { id };
  }

  async corregirMarca(a: ActorAsistencia, id: string, body: any) {
    this.supervisor(a);
    await this.preparar();
    const motivo = this.motivo(body);
    const m = await this.db().asistenciaRegistro.findFirst({ where: { ...this.scope(a), tipo: 'MARCA', id } });
    if (!m || m.estado === 'ANULADA') throw new NotFoundException('Esa marca ya no existe');
    const historial = [...(m.datos?.historial ?? []), { por: a.nombre || a.id, en: new Date().toISOString(), motivo, accion: body?.anular ? 'ANULAR' : 'CORREGIR', antes: { entrada: m.inicio, salida: m.fin } }];
    if (body?.anular) {
      await this.db().asistenciaRegistro.update({ where: { id }, data: { estado: 'ANULADA', datos: { ...m.datos, historial } } });
      return { ok: true };
    }
    const { entrada, salida } = this.horasMarca(body);
    await this.db().asistenciaRegistro.update({ where: { id }, data: { inicio: entrada, fin: salida, fecha: local(entrada).fecha, estado: salida ? 'CERRADA' : 'ABIERTA', datos: { ...m.datos, historial } } });
    return { ok: true };
  }

  private motivo(body: any) {
    const motivo = typeof body?.motivo === 'string' ? body.motivo.trim().slice(0, 200) : '';
    if (motivo.length < 5) throw new BadRequestException('Escribe el motivo de la corrección (mínimo 5 caracteres)');
    return motivo;
  }

  private horasMarca(body: any) {
    const fecha = fechaValida(body?.fecha);
    const hora = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
    const he = hora(body?.entrada);
    if (!he) throw new BadRequestException('Indica la hora de entrada (HH:MM)');
    const entrada = aInstante(fecha, he);
    const hs = body?.salida ? hora(body.salida) : null;
    if (body?.salida && !hs) throw new BadRequestException('La hora de salida no es válida');
    let salida = hs ? aInstante(fecha, hs) : null;
    if (salida && salida <= entrada) salida = new Date(salida.getTime() + 86400000);
    if (entrada.getTime() > Date.now() + 60000 || (salida && salida.getTime() > Date.now() + 60000)) throw new BadRequestException('No se pueden registrar horas futuras');
    if (salida && (salida.getTime() - entrada.getTime()) / 60000 > SESION_MAXIMA_MIN) throw new BadRequestException('Una jornada no puede pasar de 18 horas');
    return { entrada, salida };
  }
}

// Personas programadas (en promedio por minuto) por día de la semana y hora, dentro de la semana dada.
function minutosPorHoraTurnos(turnos: Turno[], desdeSemana: string) {
  const m = minutosPorHora(turnos.map((t) => ({ inicio: t.inicio, fin: t.fin })));
  const salida = new Map<string, number>();
  for (const [k, minutos] of m) {
    const [f, h] = k.split('|');
    if (f < desdeSemana || f > sumarDias(desdeSemana, 6)) continue;
    const clave = `${new Date(`${f}T00:00:00Z`).getUTCDay()}|${h}`;
    salida.set(clave, Math.round(((salida.get(clave) ?? 0) + minutos / 60) * 10) / 10);
  }
  return salida;
}

const aTurno = (t: any): Turno => ({ id: t.id, empleadoId: t.empleadoId, fecha: t.fecha, inicio: new Date(t.inicio), fin: new Date(t.fin) });
const aMarca = (m: any): Marca => ({ id: m.id, empleadoId: m.empleadoId, fecha: m.fecha, inicio: new Date(m.inicio), fin: m.fin ? new Date(m.fin) : null, estado: m.estado });
