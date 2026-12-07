import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { motorBase } from '../prisma/mysql-adapter';
import { bloquearCajaSucursal } from '../caja/caja-lock';
import { generarCodigo, MEDIO_TARJETA, normalizarCodigo, resumirVentasCaja, ResumenTarjetasCaja, SIN_TARJETAS, validarEmision, vencida, venceEn } from './tarjetas-regalo.reglas';

export type ActorTarjeta = { id: number; nombre?: string; rol: string; empresaId: number; sucursalId: number };
const SUPERVISOR = ['ADMIN_EMPRESA', 'GERENTE'];
// Columnas del enum MetodoPago en MySQL; se les agrega el valor nuevo al final, sin tocar los datos.
const COLUMNAS_MEDIO = ['pedidos', 'pagos_pedido', 'operaciones_venta_caja', 'pedidos_web'];

@Injectable()
export class TarjetasRegaloService {
  private readonly logger = new Logger(TarjetasRegaloService.name);
  constructor(private readonly prisma: PrismaService) {}

  private db(tx?: any): any {
    return tx || this.prisma;
  }

  private async leer<T>(fn: () => Promise<T>, vacio: T): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e?.code === 'P2021') return vacio;
      throw e;
    }
  }

  // DDL aditivo, fuera de transacciones: crea la tabla y habilita el medio de pago en la base de la sede.
  async preparar() {
    await this.prepararTabla();
    if (motorBase() === 'mysql') await this.asegurarMedioMysql();
    else await this.prisma.$executeRawUnsafe(`ALTER TYPE "MetodoPago" ADD VALUE IF NOT EXISTS '${MEDIO_TARJETA}'`);
  }

  async prepararTabla() {
    const mysql = motorBase() === 'mysql';
    await this.prisma.$executeRawUnsafe(
      mysql
        ? `CREATE TABLE IF NOT EXISTS tarjeta_regalo_registros (id VARCHAR(36) NOT NULL PRIMARY KEY, empresaId INT NOT NULL, sucursalId INT NOT NULL, tipo VARCHAR(16) NOT NULL, clave VARCHAR(64) NOT NULL, cajaId INT NULL, pedidoId INT NULL, usuarioId INT NOT NULL, metodoPago VARCHAR(16) NULL, monto DECIMAL(12,2) NOT NULL DEFAULT 0, estado VARCHAR(16) NOT NULL, datos JSON NOT NULL, creadoEn DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), actualizadoEn DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), UNIQUE KEY tarjeta_clave (empresaId,tipo,clave), KEY tarjeta_caja (empresaId,cajaId), KEY tarjeta_listado (empresaId,tipo,creadoEn)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
        : `CREATE TABLE IF NOT EXISTS tarjeta_regalo_registros (id VARCHAR(36) PRIMARY KEY, "empresaId" INTEGER NOT NULL, "sucursalId" INTEGER NOT NULL, tipo VARCHAR(16) NOT NULL, clave VARCHAR(64) NOT NULL, "cajaId" INTEGER, "pedidoId" INTEGER, "usuarioId" INTEGER NOT NULL, "metodoPago" VARCHAR(16), monto DECIMAL(12,2) NOT NULL DEFAULT 0, estado VARCHAR(16) NOT NULL, datos JSONB NOT NULL, "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "actualizadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE ("empresaId",tipo,clave))`,
    );
    if (!mysql) await this.prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS tarjeta_regalo_caja ON tarjeta_regalo_registros ("empresaId", "cajaId")`);
  }

  // Agrega TARJETA_REGALO al final de cada ENUM de medio de pago que aún no lo tenga.
  // Agregar un valor al final no reescribe filas; conserva nulidad y valor por defecto.
  private async asegurarMedioMysql() {
    for (const tabla of COLUMNAS_MEDIO) {
      const filas: any[] = await this.prisma.$queryRawUnsafe(
        'SELECT COLUMN_TYPE AS tipo, IS_NULLABLE AS nulo, COLUMN_DEFAULT AS defecto FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
        tabla, 'metodoPago',
      );
      const col = filas[0];
      const tipo = String(col?.tipo ?? col?.COLUMN_TYPE ?? '');
      if (!/^enum\('[A-Z_]+'(,'[A-Z_]+')*\)$/i.test(tipo) || tipo.includes(`'${MEDIO_TARJETA}'`)) continue;
      const defecto = col.defecto === null || col.defecto === undefined ? null : String(col.defecto).replace(/^'|'$/g, '');
      if (defecto !== null && !/^[A-Z_]+$/.test(defecto)) throw new Error(`Valor por defecto inesperado en ${tabla}.metodoPago`);
      const nuevo = `${tipo.slice(0, -1)},'${MEDIO_TARJETA}')`;
      await this.prisma.$executeRawUnsafe(`ALTER TABLE \`${tabla}\` MODIFY \`metodoPago\` ${nuevo} ${col.nulo === 'YES' ? 'NULL' : 'NOT NULL'}${defecto ? ` DEFAULT '${defecto}'` : ''}`);
      this.logger.log(`Medio de pago ${MEDIO_TARJETA} habilitado en ${tabla}`);
    }
  }

  private vista(r: any) {
    const d = r.datos || {};
    return {
      codigo: r.clave, saldo: Number(r.monto), saldoInicial: Number(d.saldoInicial ?? r.monto), estado: r.estado,
      vence: d.vence ?? null, vencida: vencida(d), para: d.para || '', de: d.de || '', mensaje: d.mensaje || '',
      emitidaEn: d.emitidaEn ?? r.creadoEn, emitidaPor: d.emitidaPor || '',
    };
  }

  private async tarjeta(empresaId: number, codigo: string, tx?: any) {
    const r = await this.leer(() => this.db(tx).tarjetaRegaloRegistro.findUnique({ where: { empresaId_tipo_clave: { empresaId, tipo: 'TARJETA', clave: codigo } } }), null);
    if (!r) throw new NotFoundException('No existe una tarjeta de regalo con ese código');
    return r;
  }

  // Venta de una tarjeta: el dinero entra a la caja abierta, pero no es una venta hasta que se redime.
  async emitir(a: ActorTarjeta, body: unknown) {
    const datos = validarEmision(body);
    await this.preparar();
    const clave = `emision:${datos.clave}`;
    const r = await this.prisma.$transaction(async (tx: any) => {
      await bloquearCajaSucursal(tx, a.sucursalId);
      const previa = await tx.tarjetaRegaloRegistro.findUnique({ where: { empresaId_tipo_clave: { empresaId: a.empresaId, tipo: 'VENTA', clave } } });
      if (previa) return this.tarjeta(a.empresaId, previa.datos.codigo, tx);
      const caja = await tx.caja.findFirst({ where: { sucursalId: a.sucursalId, sucursal: { empresaId: a.empresaId }, estado: 'ABIERTA' }, select: { id: true, usuarioId: true } });
      if (!caja) throw new BadRequestException('Abre la caja antes de vender una tarjeta de regalo');
      if (caja.usuarioId !== a.id && !SUPERVISOR.includes(a.rol)) throw new ForbiddenException('La caja abierta está asignada a otro cajero');
      let codigo = generarCodigo();
      for (let i = 0; i < 5 && (await tx.tarjetaRegaloRegistro.findUnique({ where: { empresaId_tipo_clave: { empresaId: a.empresaId, tipo: 'TARJETA', clave: codigo } } })); i++) codigo = generarCodigo();
      const ahora = new Date();
      const tarjeta = await tx.tarjetaRegaloRegistro.create({
        data: {
          id: randomUUID(), empresaId: a.empresaId, sucursalId: a.sucursalId, tipo: 'TARJETA', clave: codigo, cajaId: caja.id, usuarioId: a.id,
          metodoPago: datos.metodoPago, monto: datos.monto, estado: 'ACTIVA',
          datos: { saldoInicial: datos.monto, venta: clave, para: datos.para, de: datos.de, mensaje: datos.mensaje, emitidaEn: ahora.toISOString(), vence: venceEn(ahora).toISOString(), emitidaPor: a.nombre || '' },
        },
      });
      await tx.tarjetaRegaloRegistro.create({
        data: { id: randomUUID(), empresaId: a.empresaId, sucursalId: a.sucursalId, tipo: 'VENTA', clave, cajaId: caja.id, usuarioId: a.id, metodoPago: datos.metodoPago, monto: datos.monto, estado: 'ACTIVA', datos: { codigo } },
      });
      await tx.eventoCaja.create({ data: { cajaId: caja.id, usuarioId: a.id, tipo: 'MOVIMIENTO', descripcion: `Tarjeta de regalo ${codigo} vendida por $${datos.monto.toLocaleString('es-CO')} (${datos.metodoPago.toLowerCase()})`, esAlerta: false } });
      return tarjeta;
    });
    return this.vista(r);
  }

  async consultar(a: ActorTarjeta, codigo: unknown) {
    return this.vista(await this.tarjeta(a.empresaId, normalizarCodigo(codigo)));
  }

  async listar(a: ActorTarjeta) {
    const filas: any[] = await this.leer(() => this.db().tarjetaRegaloRegistro.findMany({ where: { empresaId: a.empresaId, sucursalId: a.sucursalId, tipo: 'TARJETA' }, orderBy: { creadoEn: 'desc' }, take: 300 }), []);
    const tarjetas = filas.map((r) => this.vista(r));
    const activas = tarjetas.filter((t) => t.estado === 'ACTIVA' && !t.vencida);
    return {
      tarjetas,
      // Saldo pendiente: dinero ya recibido que se debe en productos.
      saldoPendiente: Math.round(activas.reduce((s, t) => s + t.saldo, 0) * 100) / 100,
      vendidas: tarjetas.filter((t) => t.estado !== 'ANULADA').length,
    };
  }

  // Solo una tarjeta sin usar, y mientras siga abierta la caja donde se vendió (se devuelve el dinero).
  async anular(a: ActorTarjeta, codigo: unknown, motivo: unknown) {
    if (!SUPERVISOR.includes(a.rol)) throw new ForbiddenException('Solo el administrador o el gerente anulan una tarjeta');
    const texto = typeof motivo === 'string' ? motivo.trim() : '';
    if (texto.length < 5 || texto.length > 200) throw new BadRequestException('Escribe el motivo (5 a 200 caracteres)');
    const c = normalizarCodigo(codigo);
    const r = await this.prisma.$transaction(async (tx: any) => {
      await bloquearCajaSucursal(tx, a.sucursalId);
      const t = await this.tarjeta(a.empresaId, c, tx);
      if (t.estado !== 'ACTIVA') throw new ConflictException('Esa tarjeta ya no está activa');
      if (Number(t.monto) !== Number(t.datos?.saldoInicial)) throw new BadRequestException('La tarjeta ya se usó: no se puede anular');
      const caja = t.cajaId ? await tx.caja.findFirst({ where: { id: t.cajaId, sucursalId: a.sucursalId } }) : null;
      if (!caja || caja.estado !== 'ABIERTA') throw new BadRequestException('Solo se anula mientras siga abierta la caja donde se vendió');
      const n = await tx.tarjetaRegaloRegistro.updateMany({ where: { id: t.id, estado: 'ACTIVA', monto: t.monto }, data: { estado: 'ANULADA', datos: { ...t.datos, anulada: { por: a.nombre || a.id, motivo: texto, en: new Date().toISOString() } } } });
      if (!n.count) throw new ConflictException('La tarjeta cambió mientras se anulaba. Intenta de nuevo.');
      // El cobro de la emisión sale del cuadre de la caja: el dinero se devuelve al cliente.
      const venta = await tx.tarjetaRegaloRegistro.updateMany({ where: { empresaId: a.empresaId, tipo: 'VENTA', clave: t.datos?.venta, estado: 'ACTIVA' }, data: { estado: 'ANULADA' } });
      if (!venta.count) throw new ConflictException('No se encontró el cobro de esa tarjeta. Requiere conciliación.');
      await tx.eventoCaja.create({ data: { cajaId: caja.id, usuarioId: a.id, tipo: 'ANULACION', descripcion: `Tarjeta de regalo ${c} anulada: se devuelven $${Number(t.monto).toLocaleString('es-CO')} (${t.metodoPago?.toLowerCase()}). ${texto}`, esAlerta: false } });
      return tx.tarjetaRegaloRegistro.findUnique({ where: { id: t.id } });
    });
    return this.vista(r);
  }

  // Dentro de la transacción de la venta: descuenta el saldo y deja el rastro de la redención.
  async redimir(tx: any, empresaId: number, pedido: { id: number; sucursalId: number; cajaId: number | null; numero?: string }, codigo: unknown, monto: number, usuarioId: number) {
    if (monto <= 0) return;
    const c = normalizarCodigo(codigo);
    let t: any;
    try {
      t = await this.tarjeta(empresaId, c, tx);
    } catch (e) {
      if (e instanceof NotFoundException) throw new BadRequestException('No existe una tarjeta de regalo con ese código');
      throw e;
    }
    if (t.estado !== 'ACTIVA') throw new BadRequestException('Esa tarjeta de regalo no está activa');
    if (t.sucursalId !== pedido.sucursalId) throw new BadRequestException('Esa tarjeta de regalo es de otra sede');
    if (vencida(t.datos)) throw new BadRequestException('Esa tarjeta de regalo está vencida');
    const n = await tx.tarjetaRegaloRegistro.updateMany({ where: { id: t.id, estado: 'ACTIVA', monto: { gte: monto } }, data: { monto: { decrement: monto } } });
    if (!n.count) throw new BadRequestException(`Saldo insuficiente en la tarjeta: tiene $${Number(t.monto).toLocaleString('es-CO')}`);
    await tx.tarjetaRegaloRegistro.create({
      data: { id: randomUUID(), empresaId, sucursalId: pedido.sucursalId, tipo: 'REDENCION', clave: `pedido:${pedido.id}`, cajaId: pedido.cajaId, pedidoId: pedido.id, usuarioId, metodoPago: MEDIO_TARJETA, monto, estado: 'ACTIVA', datos: { codigo: c, numero: pedido.numero || '' } },
    });
  }

  // Al anular una venta pagada con tarjeta, el saldo vuelve a la tarjeta.
  async reintegrar(tx: any, empresaId: number, pedido: { id: number; sucursalId: number; cajaId: number | null }, usuarioId: number) {
    const red = await tx.tarjetaRegaloRegistro.findUnique({ where: { empresaId_tipo_clave: { empresaId, tipo: 'REDENCION', clave: `pedido:${pedido.id}` } } });
    if (!red || red.estado !== 'ACTIVA') throw new BadRequestException('No se encontró el uso de la tarjeta de regalo de esta venta. Requiere conciliación.');
    const t = await this.tarjeta(empresaId, red.datos.codigo, tx);
    await tx.tarjetaRegaloRegistro.update({ where: { id: t.id }, data: { monto: { increment: Number(red.monto) } } });
    await tx.tarjetaRegaloRegistro.update({ where: { id: red.id }, data: { estado: 'ANULADA' } });
    await tx.tarjetaRegaloRegistro.create({
      data: { id: randomUUID(), empresaId, sucursalId: pedido.sucursalId, tipo: 'REINTEGRO', clave: `pedido:${pedido.id}`, cajaId: pedido.cajaId, pedidoId: pedido.id, usuarioId, metodoPago: MEDIO_TARJETA, monto: red.monto, estado: 'ACTIVA', datos: { codigo: red.datos.codigo } },
    });
  }

  // Tarjetas vendidas en una caja; lo cobrado en efectivo debe estar en el cajón.
  async deCaja(empresaId: number, cajaId: number, tx?: any): Promise<ResumenTarjetasCaja> {
    const filas: any[] = await this.leer(() => this.db(tx).tarjetaRegaloRegistro.findMany({ where: { empresaId, cajaId, tipo: 'VENTA' } }), []);
    return filas.length ? resumirVentasCaja(filas) : { ...SIN_TARJETAS, porMetodo: [] };
  }

  // Antes de una transacción de cierre: en PostgreSQL una tabla inexistente anularía toda la transacción.
  async lista() {
    try {
      await this.prepararTabla();
    } catch (e) {
      this.logger.warn(`No se pudo preparar el registro de tarjetas de regalo: ${e}`);
      throw new BadRequestException('No se pudo consultar el registro de tarjetas de regalo. Reintenta el cierre para conservar el efectivo correcto.');
    }
  }
}
