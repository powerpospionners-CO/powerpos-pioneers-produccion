import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CategoriaMovimiento, Prisma } from '@prisma/client';
import { fechaDia, texto } from '../administracion/administracion.service';
import { distribuirEnvio } from './distribuir-envio';

export type EdicionCompraInput = {
  categoria?: CategoriaMovimiento;
  descripcion?: string;
  fecha?: string;
  proveedorId?: number | null;
  monto?: number;
  vencimiento?: string;
  costoEnvio?: number;
  items?: { productoId: number; presentacionId?: number | null; cantidad: number; costoUnitario: number }[];
};

const redondear = (valor: number) => Math.round((valor + Number.EPSILON) * 100) / 100;
const CATEGORIAS = new Set<string>(['COMPRA_MERCANCIA', 'COMPRA_INSUMOS', 'NOMINA', 'ARRIENDO', 'SERVICIOS', 'MANTENIMIENTO', 'IMPUESTOS', 'COMISION_DISTRIBUIDOR', 'OTROS']);

/**
 * Corrige una compra o gasto ya registrado.
 * - Compras de mercancía con productos: se recalculan las líneas y solo la diferencia
 *   mueve las existencias y el costo promedio (como si la compra se hubiera registrado bien).
 * - De contado se corrige el egreso; a crédito, la cuenta por pagar conservando lo abonado.
 * No cambia la condición de pago ni convierte una compra con productos en otra categoría.
 */
export async function editarCompra(db: any, id: number, datos: EdicionCompraInput, usuarioId: number, empresaId: number) {
  const operar = async (tx: any) => {
    const compra = await tx.compraGasto.findFirst({
      where: { id, empresaId },
      include: { detalles: true, movimiento: true, recepcionOrden: { select: { id: true } }, cuentaAdministrativa: { include: { abonos: { select: { id: true } } } } },
    });
    if (!compra) throw new NotFoundException('Compra no encontrada');

    const conProductos = compra.detalles.length > 0;
    const categoria = (datos.categoria ?? compra.categoria) as CategoriaMovimiento;
    if (!CATEGORIAS.has(categoria)) throw new BadRequestException('Selecciona una categoría de egreso válida');
    if (conProductos && categoria !== 'COMPRA_MERCANCIA') throw new BadRequestException('Una compra con productos debe seguir siendo compra de mercancía');
    if (!conProductos && datos.items?.length) throw new BadRequestException('Esta compra se registró sin productos; no se le pueden agregar');
    if (compra.recepcionOrden && datos.items) throw new BadRequestException('Esta compra viene de una orden de compra recibida; sus productos no se editan aquí');

    const descripcion = datos.descripcion === undefined ? compra.descripcion : texto(datos.descripcion, 'Descripción', 500);
    let fecha: Date = compra.fecha;
    if (datos.fecha) {
      fecha = new Date(datos.fecha);
      if (Number.isNaN(fecha.getTime())) throw new BadRequestException('La fecha no es válida');
      if (fecha.getTime() > Date.now() + 60_000) throw new BadRequestException('La fecha no puede ser futura');
      const saldoInicial = await tx.saldoInicialCuenta.findUnique({ where: { empresaId } });
      if (saldoInicial && fecha < saldoInicial.desde) throw new BadRequestException('La fecha no puede ser anterior al inicio del control de saldo');
    }

    const credito = compra.condicionPago === 'CREDITO';
    let proveedor: { id: number; nombre: string; documento: string } | null = null;
    let proveedorId: number | null = compra.proveedorId;
    if (datos.proveedorId !== undefined) {
      proveedorId = datos.proveedorId === null ? null : Number(datos.proveedorId);
      if (proveedorId !== null) {
        if (!Number.isInteger(proveedorId) || proveedorId <= 0) throw new BadRequestException('Selecciona un proveedor');
        proveedor = await tx.proveedor.findFirst({ where: { id: proveedorId, empresaId } });
        if (!proveedor) throw new BadRequestException('Proveedor no disponible para esta empresa');
      }
      if (credito && proveedorId === null) throw new BadRequestException('Una compra a crédito necesita proveedor');
    }

    // Líneas de producto: se calculan igual que al registrar.
    let detallesNuevos: any[] | null = null;
    if (conProductos && datos.items) {
      const items = datos.items;
      if (!Array.isArray(items) || !items.length) throw new BadRequestException('Deja al menos un producto en la compra');
      const envios = distribuirEnvio(items, datos.costoEnvio ?? 0);
      const ids = [...new Set([...items.map(i => Number(i.productoId)), ...compra.detalles.map((d: any) => d.productoId)])];
      if (items.some(i => !Number.isInteger(Number(i.productoId)) || Number(i.productoId) <= 0)) throw new BadRequestException('Uno de los productos seleccionados no es válido');
      await tx.$queryRaw`SELECT id FROM productos WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
      const productos = await tx.producto.findMany({ where: { id: { in: ids }, empresaId }, include: { presentaciones: { where: { activo: true } } } });
      const porId = new Map<number, any>(productos.map((p: any) => [p.id, p]));
      const anteriores = new Set(compra.detalles.map((d: any) => d.productoId));
      detallesNuevos = items.map((item, indice) => {
        const producto = porId.get(Number(item.productoId));
        if (!producto) throw new BadRequestException('Producto no encontrado para esta empresa');
        if (!anteriores.has(producto.id) && (!producto.activo || !producto.controlaStock || producto.esCombo)) throw new BadRequestException(`${producto.nombre} está inactivo o no controla inventario`);
        const cantidad = Number(item.cantidad);
        const costoUnitario = redondear(Number(item.costoUnitario));
        if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > 999_999.999 || Math.abs(cantidad * 1000 - Math.round(cantidad * 1000)) > 1e-7) throw new BadRequestException(`La cantidad de ${producto.nombre} no es válida`);
        if (!Number.isFinite(costoUnitario) || costoUnitario <= 0) throw new BadRequestException(`El costo de ${producto.nombre} debe ser mayor a cero`);
        const presentacion = item.presentacionId ? producto.presentaciones.find((p: any) => p.id === Number(item.presentacionId)) : undefined;
        if (item.presentacionId && !presentacion) throw new BadRequestException(`La presentación de ${producto.nombre} no es válida`);
        const granelMayor = producto.ventaGranel && ['kg', 'l'].includes((producto.unidadGranel || '').toLowerCase());
        const factorAplicado = presentacion?.factorUnidades ?? (granelMayor ? 1000 : 1);
        const cantidadInventario = cantidad * factorAplicado;
        if (!Number.isInteger(cantidadInventario) || cantidadInventario <= 0 || cantidadInventario > 2_000_000_000) throw new BadRequestException(`La cantidad de ${producto.nombre} no equivale a una cantidad válida de inventario`);
        const subtotal = redondear(cantidad * costoUnitario + envios[indice]);
        return {
          productoId: producto.id, productoNombre: producto.nombre, cantidad,
          unidadCompra: presentacion?.nombre ?? (granelMayor ? producto.unidadGranel : producto.unidadGranel || 'Unidad'),
          factorAplicado, cantidadInventario, costoUnitario: redondear(subtotal / cantidad), subtotal,
        };
      });

      // Diferencia por producto entre lo registrado y lo corregido.
      const suma = (lista: any[], productoId: number) => lista.filter(d => d.productoId === productoId).reduce((t, d) => ({ cantidad: t.cantidad + Number(d.cantidadInventario), valor: t.valor + Number(d.subtotal) }), { cantidad: 0, valor: 0 });
      for (const productoId of ids) {
        const antes = suma(compra.detalles, productoId);
        const ahora = suma(detallesNuevos, productoId);
        if (antes.cantidad === ahora.cantidad && Math.abs(antes.valor - ahora.valor) < 0.005) continue;
        const producto = porId.get(productoId);
        const stockAnterior = Number(producto.stockActual);
        const stockNuevo = stockAnterior - antes.cantidad + ahora.cantidad;
        if (stockNuevo < 0) throw new BadRequestException(`No se puede quitar tanto de ${producto.nombre}: ya se vendió parte de esa compra y solo quedan ${stockAnterior} en existencias`);
        if (stockNuevo > 2_147_483_647) throw new BadRequestException(`La cantidad resultante de ${producto.nombre} supera el máximo de inventario`);
        // Costo promedio sin esta compra y luego con la compra corregida.
        const costoActual = producto.costo === null ? null : Number(producto.costo);
        const baseCantidad = stockAnterior - antes.cantidad;
        const baseValor = costoActual === null ? 0 : stockAnterior * costoActual - antes.valor;
        let costo = costoActual;
        if (stockNuevo > 0) {
          costo = baseCantidad > 0 && baseValor > 0 ? (baseValor + ahora.valor) / stockNuevo : ahora.cantidad > 0 ? ahora.valor / ahora.cantidad : costoActual;
        }
        await tx.producto.update({ where: { id: productoId }, data: { stockActual: stockNuevo, ...(costo !== null ? { costo: redondear(costo) } : {}) } });
        const diferencia = ahora.cantidad - antes.cantidad;
        if (diferencia !== 0) await tx.movimientoInventario.create({ data: {
          productoId, usuarioId, tipo: diferencia > 0 ? 'ENTRADA' : 'SALIDA', cantidadMovida: Math.abs(diferencia),
          stockAnterior, stockNuevo, descripcion: `Corrección de compra #${compra.id}: ${descripcion}`.slice(0, 250),
        } });
      }
      await tx.detalleCompra.deleteMany({ where: { compraGastoId: compra.id } });
      await tx.detalleCompra.createMany({ data: detallesNuevos.map(d => ({ ...d, compraGastoId: compra.id })) });
    }

    let monto = Number(compra.monto);
    if (detallesNuevos) monto = redondear(detallesNuevos.reduce((t, d) => t + d.subtotal, 0));
    else if (datos.monto !== undefined) {
      if (conProductos) throw new BadRequestException('El valor de una compra con productos sale de sus líneas');
      monto = redondear(Number(datos.monto));
    }
    if (!Number.isFinite(monto) || monto <= 0 || monto > 99_999_999.99) throw new BadRequestException('El valor debe ser mayor a cero y no superar $99.999.999,99');

    if (credito) {
      const cuenta = compra.cuentaAdministrativa;
      if (!cuenta) throw new BadRequestException('No se encontró la cuenta por pagar de esta compra');
      if (cuenta.anulada) throw new BadRequestException('La cuenta por pagar de esta compra está anulada');
      const abonado = redondear(Number(cuenta.monto) - Number(cuenta.saldo));
      if (monto < abonado) throw new BadRequestException(`Ya se abonaron ${abonado.toLocaleString('es-CO')} a esta compra; el valor no puede ser menor`);
      await tx.cuentaAdministrativa.update({ where: { id: cuenta.id }, data: {
        monto, saldo: redondear(monto - abonado), categoria, descripcion,
        ...(proveedor ? { tercero: `${proveedor.nombre} (${proveedor.documento})` } : {}),
        ...(datos.vencimiento ? { vencimiento: fechaDia(datos.vencimiento) } : {}),
      } });
    } else if (compra.movimiento) {
      await tx.movimientoFinanciero.update({ where: { id: compra.movimiento.id }, data: { monto, fecha, categoria, descripcion } });
    }

    const actualizada = await tx.compraGasto.update({ where: { id: compra.id }, data: { categoria, descripcion, fecha, monto, proveedorId }, include: { detalles: true } });
    await tx.auditoria.create({ data: {
      empresaId, usuarioId, accion: 'EDITAR', entidad: 'COMPRA_GASTO', entidadId: compra.id,
      detalle: {
        anterior: { categoria: compra.categoria, descripcion: compra.descripcion, fecha: compra.fecha.toISOString(), monto: Number(compra.monto), proveedorId: compra.proveedorId, productos: compra.detalles.map((d: any) => ({ productoId: d.productoId, cantidad: Number(d.cantidad), unidad: d.unidadCompra, subtotal: Number(d.subtotal) })) },
        nuevo: { categoria, descripcion, fecha: fecha.toISOString(), monto, proveedorId, productos: (detallesNuevos ?? compra.detalles).map((d: any) => ({ productoId: d.productoId, cantidad: Number(d.cantidad), unidad: d.unidadCompra, subtotal: Number(d.subtotal) })) },
      },
    } });
    return actualizada;
  };
  return db.$transaction(operar, { timeout: 15000 });
}
