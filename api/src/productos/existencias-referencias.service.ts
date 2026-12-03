import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { motorBase } from '../prisma/mysql-adapter';
type Saldo = {
  referenciaId: number;
  productoId: number;
  cantidad: number;
  reservada: number;
};
@Injectable()
export class ExistenciasReferenciasService {
  constructor(private readonly prisma: PrismaService) {}
  async preparar() {
    await this.prisma.$executeRawUnsafe(
      motorBase() === 'mysql'
        ? 'CREATE TABLE IF NOT EXISTS referencias_existencias (id VARCHAR(64) NOT NULL PRIMARY KEY, empresaId INT NOT NULL, referenciaId INT NOT NULL, productoId INT NOT NULL, cantidad INT NOT NULL DEFAULT 0, reservada INT NOT NULL DEFAULT 0, UNIQUE KEY referencia_empresa (empresaId, referenciaId), INDEX referencia_producto (empresaId, productoId)) ENGINE=InnoDB'
        : 'CREATE TABLE IF NOT EXISTS referencias_existencias (id VARCHAR(64) PRIMARY KEY, "empresaId" INTEGER NOT NULL, "referenciaId" INTEGER NOT NULL, "productoId" INTEGER NOT NULL, cantidad INTEGER NOT NULL DEFAULT 0, reservada INTEGER NOT NULL DEFAULT 0, UNIQUE ("empresaId", "referenciaId"))',
    );
  }
  async leer(
    empresaId: number,
    db: any = this.prisma,
    productos?: number[],
  ): Promise<Saldo[]> {
    // Recuperar la ausencia de la tabla sin invalidar una transacción PostgreSQL anterior a esta función.
    const transaccion = db !== this.prisma;
    if (transaccion) await db.$executeRaw`SAVEPOINT referencia_stock_lectura`;
    try {
      const filtro = productos?.length
        ? Prisma.sql`AND "productoId" IN (${Prisma.join(productos)})`
        : Prisma.empty;
      const bloqueo = transaccion ? Prisma.sql`FOR UPDATE` : Prisma.empty;
      const rows = await db.$queryRaw(
        Prisma.sql`SELECT "referenciaId", "productoId", cantidad, reservada FROM referencias_existencias WHERE "empresaId" = ${empresaId} ${filtro} ${bloqueo}`,
      );
      return rows.map((r: any) => ({
        referenciaId: Number(r.referenciaId),
        productoId: Number(r.productoId),
        cantidad: Number(r.cantidad),
        reservada: Number(r.reservada),
      }));
    } catch (e) {
      if (transaccion)
        await db.$executeRaw`ROLLBACK TO SAVEPOINT referencia_stock_lectura`;
      if (
        e?.code === 'P2010' &&
        ['42P01', '1146'].includes(String(e.meta?.code))
      )
        return [];
      throw e;
    } finally {
      if (transaccion)
        await db.$executeRaw`RELEASE SAVEPOINT referencia_stock_lectura`;
    }
  }
  async configurar(
    empresaId: number,
    productoId: number,
    referenciaId: number,
    cantidad: unknown,
    usuarioId: number,
    anterior?: unknown,
  ) {
    if (
      ![productoId, referenciaId].every(
        (n) => Number.isSafeInteger(n) && n > 0,
      ) ||
      !Number.isSafeInteger(cantidad) ||
      Number(cantidad) < 0 ||
      Number(cantidad) > 9999999
    )
      throw new BadRequestException(
        'La cantidad debe ser un entero entre 0 y 9.999.999',
      );
    await this.preparar();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM productos WHERE id = ${productoId} AND "empresaId" = ${empresaId} FOR UPDATE`;
      const producto = await tx.producto.findFirst({
        where: { id: productoId, empresaId, activo: true },
        select: {
          stockActual: true,
          ventaGranel: true,
          esCombo: true,
          controlaStock: true,
        },
      });
      const referencia = await tx.productoCodigoBarras.findFirst({
        where: { id: referenciaId, productoId, empresaId },
        select: { id: true },
      });
      if (!producto || !referencia)
        throw new BadRequestException(
          'La referencia no pertenece a este producto',
        );
      if (producto.esCombo || producto.ventaGranel || !producto.controlaStock)
        throw new BadRequestException(
          'Las cantidades por referencia requieren un producto por unidades con control de inventario',
        );
      const saldos = (await this.leer(empresaId, tx, [productoId])).filter(
        (r) => r.productoId === productoId,
      );
      const actual = saldos.find((r) => r.referenciaId === referenciaId);
      if (anterior !== undefined && anterior !== (actual?.cantidad ?? null))
        throw new ConflictException(
          'La cantidad cambió mientras editabas. Actualiza el producto antes de guardar.',
        );
      if (Number(cantidad) < (actual?.reservada || 0))
        throw new BadRequestException(
          'No puedes dejar menos unidades que las reservadas en pedidos web. Revisa esos pedidos primero.',
        );
      if (
        saldos
          .filter((r) => r.referenciaId !== referenciaId)
          .reduce((s, r) => s + r.cantidad, 0) +
          Number(cantidad) >
        Number(producto.stockActual)
      )
        throw new BadRequestException(
          'Las cantidades de las referencias superan las existencias del producto. Registra primero la entrada de inventario.',
        );
      if (!actual)
        await tx.$executeRaw`INSERT INTO referencias_existencias (id, "empresaId", "referenciaId", "productoId", cantidad, reservada) VALUES (${`${empresaId}:${referenciaId}`}, ${empresaId}, ${referenciaId}, ${productoId}, 0, 0)`;
      await tx.$executeRaw`UPDATE referencias_existencias SET cantidad = ${Number(cantidad)} WHERE "empresaId" = ${empresaId} AND "referenciaId" = ${referenciaId}`;
      await tx.auditoria.create({
        data: {
          empresaId,
          usuarioId,
          entidad: 'EXISTENCIAS_REFERENCIA',
          entidadId: referenciaId,
          accion: 'AJUSTAR',
          detalle: {
            productoId,
            anterior: actual?.cantidad ?? null,
            cantidad: Number(cantidad),
            reservada: actual?.reservada || 0,
          },
        },
      });
      return {
        cantidad: Number(cantidad),
        reservada: actual?.reservada || 0,
        stockActual: Number(cantidad) - (actual?.reservada || 0),
      };
    });
  }
  async validarTotal(
    db: any,
    empresaId: number,
    productoId: number,
    total: number | undefined,
    datos: any = {},
  ) {
    const saldos = (await this.leer(empresaId, db, [productoId])).filter(
      (r) => r.productoId === productoId,
    );
    if (!saldos.length) return;
    if (
      datos.controlaStock === false ||
      datos.esCombo === true ||
      datos.ventaGranel === true
    )
      throw new BadRequestException(
        'Este producto ya controla existencias por referencia; conserva su inventario por unidades.',
      );
    if (
      total !== undefined &&
      saldos.reduce((s, r) => s + r.cantidad, 0) > total
    )
      throw new BadRequestException(
        'Ajusta primero el conteo de los sabores: sus cantidades superan el nuevo total del producto.',
      );
  }
  async consumir(
    db: any,
    empresaId: number,
    referenciaId: number,
    cantidad: number,
    reservar = false,
  ) {
    const n = reservar
      ? await db.$executeRaw`UPDATE referencias_existencias SET reservada = reservada + ${cantidad} WHERE "empresaId" = ${empresaId} AND "referenciaId" = ${referenciaId} AND cantidad - reservada >= ${cantidad}`
      : await db.$executeRaw`UPDATE referencias_existencias SET cantidad = cantidad - ${cantidad} WHERE "empresaId" = ${empresaId} AND "referenciaId" = ${referenciaId} AND cantidad - reservada >= ${cantidad}`;
    if (Number(n) !== 1)
      throw new BadRequestException(
        'La referencia o sabor no tiene suficientes unidades disponibles. Actualiza el catálogo.',
      );
  }
  async reservar(db: any, empresaId: number, items: any[]) {
    for (const id of [
      ...new Set(
        items.filter((i) => i.reservaReferencia).map((i) => i.productoId),
      ),
    ].sort((a, b) => a - b))
      await db.$queryRaw`SELECT id FROM productos WHERE id = ${id} AND "empresaId" = ${empresaId} FOR UPDATE`;
    for (const i of items)
      if (i.reservaReferencia)
        await this.consumir(
          db,
          empresaId,
          i.codigoVarianteId,
          i.cantidad,
          true,
        );
  }
  async liberar(db: any, empresaId: number, items: any[]) {
    for (const id of [
      ...new Set(
        items.filter((i) => i.reservaReferencia).map((i) => i.productoId),
      ),
    ].sort((a, b) => a - b))
      await db.$queryRaw`SELECT id FROM productos WHERE id = ${id} AND "empresaId" = ${empresaId} FOR UPDATE`;
    for (const i of items)
      if (i.reservaReferencia) {
        const n =
          await db.$executeRaw`UPDATE referencias_existencias SET reservada = reservada - ${i.cantidad} WHERE "empresaId" = ${empresaId} AND "referenciaId" = ${i.codigoVarianteId} AND reservada >= ${i.cantidad}`;
        if (Number(n) !== 1)
          throw new BadRequestException(
            'No se pudo conciliar la reserva de esta referencia',
          );
      }
  }
  async reponer(
    db: any,
    empresaId: number,
    referenciaId: number,
    cantidad: number,
  ) {
    const n =
      await db.$executeRaw`UPDATE referencias_existencias SET cantidad = cantidad + ${cantidad} WHERE "empresaId" = ${empresaId} AND "referenciaId" = ${referenciaId} AND cantidad <= ${9999999 - cantidad}`;
    if (Number(n) !== 1)
      throw new BadRequestException(
        'No se pudo reponer la referencia de la venta',
      );
  }
}
