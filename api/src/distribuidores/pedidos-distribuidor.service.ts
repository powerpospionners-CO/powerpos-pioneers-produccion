import { CreditoCorreoService } from './credito-correo.service';
import { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { bloquearCajaSucursal } from '../caja/caja-lock';
import { PedidosService } from '../pedidos/pedidos.service';
import { CONTROL_DISTRIBUIDOR, controlesDistribuidor, gestionPedidos } from './gestion-pedidos';
import { createHash } from 'node:crypto';
import { monto } from '../tienda/reglas';

@Injectable()
export class PedidosDistribuidorService {
  constructor(private prisma: PrismaService, private readonly pedidos: PedidosService, @Optional() private readonly creditoCorreo?: CreditoCorreoService) {}

  async crearPedido(datos: any, distribuidorId: number, sucursalId: number, empresaId: number, usuarioId: number) {
    return this.guardarPedido(datos, distribuidorId, sucursalId, empresaId, usuarioId);
  }

  async editarPedido(id: number, datos: any, distribuidorId: number, sucursalId: number, empresaId: number, usuarioId: number) {
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(datos.revision) || datos.revision < 0) throw new BadRequestException('Actualiza el pedido antes de editarlo');
    return this.guardarPedido(datos, distribuidorId, sucursalId, empresaId, usuarioId, id);
  }

  private async guardarPedido(datos: any, distribuidorId: number, sucursalId: number, empresaId: number, usuarioId: number, editarId?: number) {
    const { items, clienteReferencia } = datos;
    if (!['PAGO_ANTES','COBRO_POSTERIOR'].includes(datos.modalidad) || typeof datos.clave !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(datos.clave)) throw new BadRequestException('Actualiza la aplicación y selecciona la modalidad de retiro.');
    if (!Array.isArray(items) || items.length < 1 || items.length > 100 || items.some((i: any) => !i || !Number.isInteger(i.cantidad) || i.cantidad < 1 || i.cantidad > 999999 || !Number.isInteger(i.productoId) || (i.presentacionId != null && (!Number.isInteger(i.presentacionId) || i.presentacionId < 1)) || (i.codigoVarianteId != null && (!Number.isInteger(i.codigoVarianteId) || i.codigoVarianteId < 1 || i.presentacionId != null)))) {
      throw new BadRequestException('Productos o cantidades no válidos');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73111, ${empresaId}::integer)`;
      await bloquearCajaSucursal(tx, sucursalId);

      const distribuidor = await tx.distribuidor.findFirst({ where: { id: distribuidorId, empresaId, activo: true } });
      if (!distribuidor) throw new BadRequestException('Distribuidor no disponible');
      if (distribuidor.sucursalId !== sucursalId) throw new BadRequestException('El distribuidor pertenece a otra sede.');
      if (clienteReferencia !== undefined && (typeof clienteReferencia !== 'string' || clienteReferencia.length > 180)) throw new BadRequestException('La referencia del cliente admite máximo 180 caracteres.');

      const clienteIdPedido = datos.clienteId == null ? null : datos.clienteId;
      if (clienteIdPedido !== null && (!Number.isSafeInteger(clienteIdPedido) || clienteIdPedido < 1 || !await tx.cliente.findFirst({ where: { id: clienteIdPedido, empresaId, activo: true } }))) throw new BadRequestException('Selecciona un cliente activo de esta empresa');
      const solicitud = JSON.stringify({ items, clienteReferencia: clienteReferencia || null, modalidad: datos.modalidad, sucursalId, ...(clienteIdPedido ? { clienteId: clienteIdPedido } : {}) });
      const original = editarId ? await tx.pedidoDistribuidor.findFirst({ where: { id: editarId, empresaId, distribuidorId, sucursalId }, include: { detalles: true } }) : null;
      if (editarId && !original) throw new NotFoundException('Pedido no encontrado');
      const control = editarId ? (await controlesDistribuidor(tx, empresaId, [editarId])).get(editarId) : null;
      if (original) {
        if (control?.claveEdicion === datos.clave) {
          if (control.solicitudEdicion !== solicitud) throw new BadRequestException('Esta clave ya corresponde a otra corrección del pedido');
          return (await gestionPedidos(tx, empresaId, [original]))[0];
        }
        if (original.estado === 'ANULADO' || original.liquidacionId || !control || control.pedidoCajaId) throw new BadRequestException('Solo puedes editar pedidos pendientes de retiro. Las entregas se corrigen desde caja');
        if ((control.revision ?? 0) !== datos.revision) throw new BadRequestException('El pedido cambió. Ábrelo de nuevo antes de editarlo');
      }
      const anteriores = await tx.auditoria.findMany({ where: { empresaId, entidad: 'SOLICITUD_DISTRIBUIDOR', entidadId: distribuidorId }, orderBy: { id: 'desc' } });
      const repetida = !editarId && anteriores.find(a=>(a.detalle as any)?.clave === datos.clave);
      if (repetida) {
        if ((repetida.detalle as any).solicitud !== solicitud) throw new BadRequestException('Esta clave pertenece a otro pedido.');
        const anterior = await tx.pedidoDistribuidor.findFirst({ where: { id: (repetida.detalle as any).pedidoId, empresaId, distribuidorId }, include: { detalles: { include: { producto: true } } } });
        if (!anterior) throw new BadRequestException('El pedido anterior requiere revisión administrativa.');
        return (await gestionPedidos(tx,empresaId,[anterior]))[0];
      }
      let subtotal = 0;
      const itemsValidados: { producto: any; cantidad: number; presentacionId: number | null; presentacionNombre: string | null; factorUnidades: number; precioUnitario: number; subtotal: number }[] = [];

      for (const item of items) {
        const producto = await tx.producto.findFirst({ where: { id: item.productoId, empresaId, activo: true } });
        if (!producto) throw new NotFoundException(`Producto ${item.productoId} no encontrado`);
        if (!producto.disponible) throw new BadRequestException(`${producto.nombre} no está disponible`);

        let presentacion: { id: number; nombre: string; factorUnidades: number; precio: Prisma.Decimal } | null = null;
        if (item.presentacionId) {
          presentacion = await tx.productoPresentacion.findFirst({ where: { id: Number(item.presentacionId), productoId: producto.id, activo: true } });
          if (!presentacion) throw new NotFoundException('La presentación seleccionada no está disponible');
        }
        // Referencia (sabor, color, talla…) del producto: se guarda su nombre en la línea, sin presentación.
        let referencia: string | null = null;
        if (item.codigoVarianteId != null) {
          const variante = await tx.productoCodigoBarras.findFirst({ where: { id: item.codigoVarianteId, empresaId, productoId: producto.id }, select: { sabor: true } });
          if (!variante) throw new NotFoundException(`La referencia elegida de ${producto.nombre} ya no está disponible`);
          referencia = variante.sabor;
        }
        const detalleAnterior = original?.detalles.find(d => d.productoId === producto.id && d.presentacionId === (presentacion?.id ?? null) && (d.presentacionId != null || (d.presentacionNombre ?? null) === referencia));
        const precioUnitario = detalleAnterior ? Number(detalleAnterior.precioUnitario) : presentacion ? Number(presentacion.precio) : Number(producto.precio);
        const factorUnidades = detalleAnterior?.factorUnidades ?? (presentacion ? presentacion.factorUnidades : 1);
        const itemSubtotal = precioUnitario * item.cantidad;
        subtotal += itemSubtotal;

        itemsValidados.push({
          producto, cantidad: item.cantidad,
          presentacionId: presentacion?.id ?? null, presentacionNombre: presentacion?.nombre ?? referencia,
          factorUnidades, precioUnitario, subtotal: itemSubtotal,
        });
      }

      const unidadesPorProducto = new Map<number, number>();
      for (const item of itemsValidados) {
        const unidades = (unidadesPorProducto.get(item.producto.id) ?? 0) + item.cantidad * item.factorUnidades;
        unidadesPorProducto.set(item.producto.id, unidades);
        const stock = Number(item.producto.stockActual);
        if (!Number.isFinite(stock) || stock < unidades) throw new BadRequestException(`Existencias insuficientes de ${item.producto.nombre}`);
      }

      const total = Math.round(subtotal * 100) / 100;
      if (!Number.isFinite(total) || total <= 0 || total > 99999999.99) throw new BadRequestException('El total del pedido no es válido.');
      const comisionPorcentaje = Number(original?.comisionPorcentaje ?? distribuidor.porcentajeComision);
      const comisionMonto = Math.round(total * comisionPorcentaje) / 100;
      const detalles = itemsValidados.map(item => ({
        productoId: item.producto.id, cantidad: item.cantidad, precioUnitario: item.precioUnitario, subtotal: item.subtotal,
        presentacionId: item.presentacionId, presentacionNombre: item.presentacionNombre, factorUnidades: item.factorUnidades,
      }));
      if (original) {
        const actualizado = await tx.pedidoDistribuidor.update({
          where: { id: original.id },
          data: { clienteReferencia: clienteReferencia || null, total, comisionMonto, detalles: { deleteMany: {}, create: detalles } },
          include: { detalles: { include: { producto: true } } },
        });
        await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: 'PEDIDO_DISTRIBUIDOR', entidadId: original.id, accion: 'EDITAR', detalle: { anterior: { clienteReferencia: original.clienteReferencia, total: Number(original.total), items: original.detalles.map(d => ({ productoId: d.productoId, presentacionId: d.presentacionId, cantidad: d.cantidad })) }, nuevo: { items, clienteReferencia: clienteReferencia || null, total } } } });
        await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: CONTROL_DISTRIBUIDOR, entidadId: original.id, accion: 'EDITAR', detalle: { ...control, clienteId: clienteIdPedido, modalidad: datos.modalidad, revision: datos.revision + 1, claveEdicion: datos.clave, solicitudEdicion: solicitud } } });
        return { ...actualizado, clienteId: clienteIdPedido, modalidad: datos.modalidad, revision: datos.revision + 1, estadoGestion: 'PENDIENTE_RETIRO', entregado: false, saldoPendiente: total, comisionDisponible: false };
      }
      const numero = await this.generarNumero(sucursalId, tx);

      const pedido = await tx.pedidoDistribuidor.create({
        data: {
          numero, empresaId, sucursalId, distribuidorId,
          clienteReferencia: clienteReferencia || null,
          total, comisionPorcentaje, comisionMonto,
          detalles: {
            create: itemsValidados.map((item) => ({
              productoId: item.producto.id, cantidad: item.cantidad,
              precioUnitario: item.precioUnitario, subtotal: item.subtotal,
              presentacionId: item.presentacionId, presentacionNombre: item.presentacionNombre,
              factorUnidades: item.factorUnidades,
            })),
          },
        },
        include: { detalles: { include: { producto: true } } },
      });

      await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: 'SOLICITUD_DISTRIBUIDOR', entidadId: distribuidorId, accion: 'CREAR', detalle: { clave: datos.clave, solicitud, pedidoId: pedido.id } } });
      await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: CONTROL_DISTRIBUIDOR, entidadId: pedido.id, accion: 'CREAR', detalle: { modalidad: datos.modalidad, clienteId: clienteIdPedido, pedidoCajaId: null } } });

      return {...pedido,clienteId:clienteIdPedido,modalidad:datos.modalidad,revision:0,estadoGestion:'PENDIENTE_RETIRO',entregado:false,saldoPendiente:total,comisionDisponible:false};
    }, { timeout: 15000 });
  }

  // "DIST-{sucursal}-{fecha Bogotá}-{consecutivo del día}" — igual patrón que
  // los pedidos normales del POS, pero con su propia secuencia para no mezclar
  // los dos conteos.
  private async generarNumero(sucursalId: number, db: Prisma.TransactionClient): Promise<string> {
    const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date())
      .replace(/-/g, '');
    const prefijo = `DIST-${sucursalId}-${fecha}-`;
    const delDia = await db.pedidoDistribuidor.count({ where: { sucursalId, numero: { startsWith: prefijo } } });
    return `${prefijo}${String(delDia + 1).padStart(4, '0')}`;
  }

  // El distribuidor solo ve sus propios pedidos; el admin puede filtrar por
  // cualquier distribuidor de su empresa (o verlos todos).
  async listar(empresaId: number, distribuidorId?: number, sucursalId?: number) {
    const pedidos = await this.prisma.pedidoDistribuidor.findMany({
      where: { empresaId, ...(distribuidorId ? { distribuidorId } : {}), ...(sucursalId ? { sucursalId } : {}) },
      include: { distribuidor: { select: { codigo: true, nombre: true } }, detalles: { include: { producto: { select: { nombre: true } } } } },
      orderBy: { creadoEn: 'desc' },
      take: 200,
    });
    return gestionPedidos(this.prisma, empresaId, pedidos);
  }

  // `distribuidorId` solo llega cuando el que pregunta es un distribuidor
  // (no un admin): además de la empresa, el pedido tiene que ser suyo.
  async obtener(id: number, empresaId: number, distribuidorId?: number, sucursalId?: number) {
    const pedido = await this.prisma.pedidoDistribuidor.findFirst({
      where: { id, empresaId, ...(distribuidorId ? { distribuidorId } : {}), ...(sucursalId ? { sucursalId } : {}) },
      include: { detalles: { include: { producto: { select: { nombre: true } } } }, distribuidor: { select: { codigo: true, nombre: true } } },
    });
    if (!pedido) throw new NotFoundException('Pedido no encontrado');
    const [gestion] = await gestionPedidos(this.prisma, empresaId, [pedido]);
    return { ...gestion, detalles: await conReferencias(this.prisma, empresaId, gestion.detalles) };
  }

  async entregar(id: number, datos: any, actor: { id: number; empresaId: number; sucursalId?: number; rol: string }) {
    if (typeof datos.clave !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(datos.clave)) throw new BadRequestException('Se requiere una clave válida de entrega.');
    return this.prisma.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73111, ${actor.empresaId}::integer)`;
      const p = await tx.pedidoDistribuidor.findFirst({ where: { id, empresaId: actor.empresaId, ...(actor.rol==='CAJERO'?{sucursalId:actor.sucursalId || -1}:{}) }, include: { detalles:true, distribuidor:true } });
      if (!p || p.estado==='ANULADO') throw new BadRequestException('El pedido no está disponible en esta sede.');
      await bloquearCajaSucursal(tx,p.sucursalId);
      const control = (await controlesDistribuidor(tx,actor.empresaId,[id])).get(id);
      if (!control) throw new BadRequestException('Pedido histórico: requiere conciliación administrativa, no un nuevo cobro.');
      const descuento = monto(datos.descuento ?? 0, 'Descuento', 0, 99999999.99);
      const clienteElegido = datos.clienteId ?? control.clienteId;
      const creditoCliente = datos.condicionPago === 'CREDITO' && (datos.responsableCredito === 'CLIENTE' || clienteElegido != null);
      const solicitud = JSON.stringify({ ...(datos.clienteId != null ? { clienteId: datos.clienteId } : {}), ...(datos.responsableCredito ? { responsableCredito: datos.responsableCredito } : {}), pagos:datos.pagos || [], condicionPago:datos.condicionPago || 'CONTADO', vencimientoCredito:datos.vencimientoCredito || null, cambio:datos.cambio || 0, ...(descuento > 0 ? { descuento } : {}) });
      if (control.pedidoCajaId) {
        if (control.claveEntrega!==datos.clave || control.solicitudEntrega!==solicitud) throw new BadRequestException('Este pedido ya fue entregado.');
        const venta = await tx.pedido.findFirst({ where:{id:control.pedidoCajaId,sucursal:{empresaId:actor.empresaId}},include:{cuentaCredito:true} });
        return {pedidoCajaId:venta!.id,numero:venta!.numero,saldoPendiente:Number(venta!.cuentaCredito?.saldo || 0)};
      }
      if ((datos.revision ?? 0) !== (control.revision ?? 0)) throw new BadRequestException('El distribuidor modificó este pedido. Cierra el cobro y revisa el pedido actualizado');
      if (descuento >= Number(p.total)) throw new BadRequestException('El descuento debe ser menor que el total del pedido.');
      const totalAntesDescuento = Number(p.total);
      const totalFinal = Math.round((totalAntesDescuento - descuento) * 100) / 100;
      if (!p.distribuidor.activo || p.distribuidor.sucursalId!==p.sucursalId) throw new BadRequestException('El distribuidor no está activo en esta sede.');
      if (control.modalidad==='PAGO_ANTES' && datos.condicionPago==='CREDITO' && !creditoCliente) throw new BadRequestException('Esta modalidad exige el pago completo antes de retirar.');
      const aCredito = datos.condicionPago==='CREDITO';
      if (!aCredito && (!Array.isArray(datos.pagos) || !datos.pagos.length)) throw new BadRequestException('Registra el medio de pago y el monto recibido antes de entregar.');
      let clienteId: number | undefined;
      if (clienteElegido != null || creditoCliente) {
        if (!Number.isSafeInteger(clienteElegido) || clienteElegido < 1) throw new BadRequestException('Selecciona el cliente que recibe el crédito');
        const cliente = await tx.cliente.findFirst({ where: { id: clienteElegido, empresaId: actor.empresaId, activo: true } });
        if (!cliente) throw new BadRequestException('El cliente no está activo en esta empresa');
        clienteId = cliente.id;
      } else if (aCredito) {
        const documento = `DISTRIBUIDOR-${p.distribuidorId}`;
        const cliente = await tx.cliente.upsert({ where:{empresaId_documento:{empresaId:actor.empresaId,documento}},create:{empresaId:actor.empresaId,documento,nombre:`Distribuidor ${p.distribuidor.codigo} · ${p.distribuidor.nombre}`},update:{} });
        if (!cliente.activo) throw new BadRequestException('La cuenta del distribuidor está inactiva.');
        clienteId=cliente.id;
      }
      const precios = Object.fromEntries(p.detalles.map(d=>[`${d.productoId}:${d.presentacionId || 0}`,Number(d.precioUnitario)]));
      const factores = Object.fromEntries(p.detalles.map(d=>[`${d.productoId}:${d.presentacionId || 0}`,d.factorUnidades]));
      const claveIdempotencia = createHash('sha256').update(`entrega-distribuidor:${actor.empresaId}:${id}`).digest('hex');
      const venta = await this.pedidos.crearEnTransaccion({ sucursalId:p.sucursalId,claveIdempotencia,clienteId,descuento,metodoPago:datos.metodoPago,pagos:datos.pagos,condicionPago:datos.condicionPago,vencimientoCredito:datos.vencimientoCredito,cambio:datos.cambio,observacion:`Pedido distribuidor ${p.numero} · ${p.distribuidor.nombre}${p.clienteReferencia?` · Referencia: ${p.clienteReferencia}`:''}`,items:(await conReferencias(tx,actor.empresaId,p.detalles)).map(d=>({productoId:d.productoId,presentacionId:d.presentacionId,cantidad:d.cantidad,...(d.codigoVarianteId?{codigoVarianteId:d.codigoVarianteId}:{})})) },actor.id,actor.empresaId,tx,0,{precios,factores});
      if (Math.round(Number(venta.total)*100)!==Math.round(totalFinal*100)) throw new BadRequestException('El total del pedido cambió; revisa sus presentaciones antes de entregar.');
      if (descuento > 0) await tx.pedidoDistribuidor.update({ where: { id }, data: { total: totalFinal, comisionMonto: Math.round(totalFinal * Number(p.comisionPorcentaje)) / 100 } });
      await tx.auditoria.create({data:{empresaId:actor.empresaId,usuarioId:actor.id,entidad:CONTROL_DISTRIBUIDOR,entidadId:id,accion:'ENTREGAR',detalle:{...control,clienteId:clienteId ?? null,responsableCredito:creditoCliente?'CLIENTE':aCredito?'DISTRIBUIDOR':null,totalAntesDescuento,descuento,pedidoCajaId:venta.id,claveEntrega:datos.clave,solicitudEntrega:solicitud,entregadoEn:new Date().toISOString()}}});
      if (creditoCliente && clienteId && this.creditoCorreo) await this.creditoCorreo.encolar(tx,actor,venta,clienteId,datos.vencimientoCredito);
      return {pedidoCajaId:venta.id,numero:venta.numero,saldoPendiente:Number((venta as any).cuentaCredito?.saldo || 0)};
    },{timeout:20000});
  }

  async conciliarCreditoHistorico(id: number, datos: any, actor: { id: number; empresaId: number; rol: string }) {
    if (!['ADMIN_EMPRESA','GERENTE'].includes(actor.rol)) throw new BadRequestException('La conciliación requiere administración.');
    if (datos.confirmarSalidaSinPago !== true || typeof datos.clave !== 'string' || !/^[a-zA-Z0-9-]{8,100}$/.test(datos.clave)) throw new BadRequestException('Confirma que la mercancía salió y no se recibió ningún pago.');
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73111, ${actor.empresaId}::integer)`;
      const p = await tx.pedidoDistribuidor.findFirst({ where: { id, empresaId: actor.empresaId }, include: { detalles: true, distribuidor: true } });
      if (!p || p.estado !== 'ENTREGADO' || p.liquidacionId) throw new BadRequestException('El pedido no admite conciliación de saldo completo.');
      if (Number(datos.totalEsperado) !== Number(p.total) || Number(p.total) <= 0) throw new BadRequestException('El total no coincide con el pedido revisado.');
      await bloquearCajaSucursal(tx, p.sucursalId);
      const control = (await controlesDistribuidor(tx,actor.empresaId,[id])).get(id);
      if (control) {
        if (control.origen !== 'HISTORICO_SIN_PAGO' || control.claveConciliacion !== datos.clave) throw new BadRequestException('Este pedido ya tiene control de caja.');
        return (await gestionPedidos(tx,actor.empresaId,[p]))[0];
      }
      // Require the exact legacy records: never infer a cash receipt from the order status.
      const movimientos = await tx.movimientoFinanciero.findMany({ where: { empresaId: actor.empresaId, sucursalId: p.sucursalId, descripcion: { in: [`Venta distribuidor ${p.distribuidor.codigo} — ${p.numero}`,`Costo de venta distribuidor ${p.numero}`] } } });
      const ingresos = movimientos.filter(m=>m.tipo==='INGRESO' && m.categoria==='VENTA');
      const costos = movimientos.filter(m=>m.tipo==='EGRESO' && m.categoria==='COSTO_VENTA');
      if (ingresos.length!==1 || Number(ingresos[0].monto)!==Number(p.total) || movimientos.some(m=>m.pedidoId!==null) || costos.length>1) throw new BadRequestException('Los movimientos anteriores requieren revisión individual.');
      if (!p.detalles.length || Math.round(p.detalles.reduce((s,d)=>s+Number(d.subtotal),0)*100)!==Math.round(Number(p.total)*100)) throw new BadRequestException('El detalle histórico no coincide con el total.');
      const cliente = await tx.cliente.upsert({ where: { empresaId_documento: { empresaId: actor.empresaId, documento: `DISTRIBUIDOR-${p.distribuidorId}` } }, create: { empresaId: actor.empresaId, documento: `DISTRIBUIDOR-${p.distribuidorId}`, nombre: `Distribuidor ${p.distribuidor.codigo} · ${p.distribuidor.nombre}` }, update: {} });
      if (!cliente.activo) throw new BadRequestException('La cuenta del distribuidor está inactiva.');
      // Import snapshots directly, without calling the stock/cash registration of a new sale.
      const venta = await tx.pedido.create({ data: {
        numero: `HIST-${p.numero}`, sucursalId: p.sucursalId, usuarioId: actor.id, clienteId: cliente.id,
        estado: 'ENTREGADO', metodoPago: 'CREDITO', subtotal: p.total, total: p.total, creadoEn: p.creadoEn,
        claveIdempotencia: createHash('sha256').update(`historico-distribuidor:${actor.empresaId}:${id}`).digest('hex'),
        observacion: `Conciliación ${p.numero}: mercancía retirada, sin pagos recibidos. No genera otra salida de almacén.`,
        detalles: { create: p.detalles.map(d=>({ productoId:d.productoId,cantidad:d.cantidad,precioUnitario:d.precioUnitario,subtotal:d.subtotal,presentacionId:d.presentacionId,presentacionNombre:d.presentacionNombre,factorUnidades:d.factorUnidades,exclusiones:[] })) },
      } });
      await tx.cuentaAdministrativa.create({ data: { empresaId:actor.empresaId,sucursalId:p.sucursalId,usuarioId:actor.id,pedidoId:venta.id,tipo:'COBRAR',categoria:'VENTA',documento:`POS-${venta.numero}`,tercero:cliente.nombre,descripcion:`Saldo completo ${p.numero}, retirado sin pagar; sin plazo pactado, exigible al conciliar.`,monto:p.total,saldo:p.total,vencimiento:new Date() } });
      // Neutralize the old assumed receipt on its original date; preserve it and its audit trail.
      const ajuste = await tx.movimientoFinanciero.create({ data: { empresaId:actor.empresaId,sucursalId:p.sucursalId,usuarioId:actor.id,pedidoId:venta.id,tipo:'EGRESO',categoria:'VENTA',monto:p.total,fecha:ingresos[0].fecha,descripcion:`Reclasificación a cuenta por cobrar ${p.numero}: ingreso anterior no recibido; sin salida de efectivo.` } });
      for (const m of movimientos) await tx.movimientoFinanciero.update({ where: { id:m.id },data:{pedidoId:venta.id} });
      await tx.auditoria.create({data:{empresaId:actor.empresaId,usuarioId:actor.id,entidad:CONTROL_DISTRIBUIDOR,entidadId:id,accion:'CONCILIAR',detalle:{modalidad:'COBRO_POSTERIOR',pedidoCajaId:venta.id,origen:'HISTORICO_SIN_PAGO',claveConciliacion:datos.clave,entregadoEn:p.creadoEn.toISOString(),movimientosOriginales:movimientos.map(m=>({id:m.id,tipo:m.tipo,categoria:m.categoria,monto:String(m.monto)})),ajusteMovimientoId:ajuste.id,confirmacion:'Mercancía retirada; ningún pago recibido',conciliadoEn:new Date().toISOString()}}});
      return (await gestionPedidos(tx,actor.empresaId,[p]))[0];
    },{timeout:20000});
  }

  async anular(id: number, empresaId: number, usuarioId: number, distribuidorId?: number) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73111, ${empresaId}::integer)`;
      const pedido = await tx.pedidoDistribuidor.findFirst({
        where: { id, empresaId, ...(distribuidorId ? { distribuidorId } : {}) },
        include: { detalles: { include: { producto: true } }, distribuidor: { select: { codigo: true } } },
      });
      if (!pedido) throw new NotFoundException('Pedido no encontrado');
      if (pedido.estado === 'ANULADO') throw new BadRequestException('Este pedido ya está anulado');
      if (pedido.liquidacionId) throw new BadRequestException('Este pedido ya fue liquidado y no se puede anular — requiere conciliación manual');

      await bloquearCajaSucursal(tx, pedido.sucursalId);
      const control = (await controlesDistribuidor(tx, empresaId, [id])).get(id);
      if (control) {
        if (control.pedidoCajaId) throw new BadRequestException('La mercancía ya fue entregada. La devolución debe gestionarse por la venta de caja vinculada.');
        await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: 'PEDIDO_DISTRIBUIDOR', entidadId: id, accion: 'ANULAR', detalle: { numero: pedido.numero, total: Number(pedido.total), motivo: 'Cancelado antes de retirar la mercancía' } } });
        return tx.pedidoDistribuidor.update({ where: { id }, data: { estado: 'ANULADO' } });
      }
      if (distribuidorId) throw new BadRequestException('Los pedidos históricos requieren revisión administrativa antes de anular.');

      for (const detalle of pedido.detalles) {
        if (!detalle.producto.controlaStock) continue;
        const unidadesBase = detalle.cantidad * (detalle.factorUnidades || 1);
        await tx.producto.update({ where: { id: detalle.productoId }, data: { stockActual: { increment: unidadesBase } } });
      }

      await tx.movimientoFinanciero.create({
        data: {
          empresaId, sucursalId: pedido.sucursalId, usuarioId,
          tipo: 'EGRESO', categoria: 'VENTA',
          descripcion: `Anulación venta distribuidor ${pedido.distribuidor.codigo} — ${pedido.numero}`,
          monto: pedido.total,
        },
      });

      return tx.pedidoDistribuidor.update({ where: { id }, data: { estado: 'ANULADO' } });
    });
  }

  private validarAdministrador(
    actor: { rol: string; empresaId: number; sucursalId?: number },
    id: number,
  ) {
    if (actor.rol !== 'ADMIN_EMPRESA')
      throw new ForbiddenException(
        'Solo el administrador de la empresa puede cerrar esta revisión',
      );
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      !Number.isSafeInteger(actor.sucursalId) ||
      !actor.sucursalId ||
      actor.sucursalId < 1
    )
      throw new BadRequestException('Selecciona una sede y un pedido válidos');
  }

  private async cargarRevision(
    db: any,
    id: number,
    actor: { empresaId: number; sucursalId?: number },
  ) {
    const p = await db.pedidoDistribuidor.findFirst({
      where: { id, empresaId: actor.empresaId, sucursalId: actor.sucursalId },
      include: {
        distribuidor: { select: { codigo: true, nombre: true } },
        detalles: { include: { producto: { select: { nombre: true } } } },
      },
    });
    if (!p)
      throw new NotFoundException(
        'Pedido no encontrado en esta empresa y sede',
      );
    const control = (
      await controlesDistribuidor(db, actor.empresaId, [id])
    ).get(id);
    const venta = control?.pedidoCajaId
      ? await db.pedido.findFirst({
          where: {
            id: control.pedidoCajaId,
            sucursalId: p.sucursalId,
            sucursal: { empresaId: actor.empresaId },
          },
          include: {
            cuentaCredito: true,
            pagos: true,
            operacionesCaja: {
              where: { tipo: 'DEVOLUCION' },
              orderBy: { id: 'asc' },
              select: { id: true, monto: true, motivo: true, creadoEn: true },
            },
          },
        })
      : null;
    let bloqueo: string | null = null;
    if (p.estado === 'ANULADO')
      bloqueo = 'El pedido ya está cancelado y se conserva en el historial.';
    else if (p.liquidacionId)
      bloqueo =
        'La comisión ya fue liquidada. Primero debe conciliarse esa liquidación; no se modificará un pago de comisión automáticamente.';
    else if (!control)
      bloqueo =
        'Pedido histórico sin control de caja. Requiere conciliación del inventario y dinero antes de cancelarlo.';
    else if (control.pedidoCajaId && !venta)
      bloqueo =
        'No se encontró la venta en esta sede. Se requiere conciliación; no se presumirá que fue cancelada.';
    else if (venta && venta.estado !== 'ANULADO' && !venta.devueltoTotal)
      bloqueo =
        'La venta vinculada sigue activa o tiene una devolución parcial. Completa su anulación o devolución total desde la gestión de ventas antes de cerrar el pedido del distribuidor.';
    else if (venta?.cuentaCredito && Number(venta.cuentaCredito.saldo) !== 0)
      bloqueo =
        'La cuenta de crédito aún tiene saldo. Concilia el crédito antes de cancelar el pedido.';
    const revision = createHash('sha256')
      .update(
        JSON.stringify([
          p.id,
          p.estado,
          p.liquidacionId,
          String(p.total),
          String(p.comisionMonto),
          control || null,
          venta
            ? [
                venta.id,
                venta.estado,
                venta.devueltoTotal,
                String(venta.cuentaCredito?.saldo || 0),
                venta.operacionesCaja.map((o: any) => o.id),
              ]
            : null,
        ]),
      )
      .digest('hex');
    return {
      pedido: p,
      venta: venta
        ? {
            id: venta.id,
            numero: venta.numero,
            estado: venta.estado,
            devueltoTotal: venta.devueltoTotal,
            total: String(venta.total),
            metodoPago: venta.metodoPago,
            saldoCredito: venta.cuentaCredito
              ? Number(venta.cuentaCredito.saldo)
              : null,
            pagos: venta.pagos.map((x: any) => ({
              metodoPago: x.metodoPago,
              monto: String(x.monto),
            })),
            devoluciones: venta.operacionesCaja,
          }
        : null,
      puedeCancelar: !bloqueo,
      bloqueo,
      revision,
      controlRegistrado: !!control,
      efecto:
        'Solo se cierra el pedido del distribuidor. No se repone inventario ni se registra un nuevo cobro o reembolso. La comisión pendiente queda excluida de liquidación.',
    };
  }

  async revisarAdministrador(
    id: number,
    actor: { id: number; rol: string; empresaId: number; sucursalId?: number },
  ) {
    this.validarAdministrador(actor, id);
    return this.prisma.$transaction((tx) => this.cargarRevision(tx, id, actor));
  }

  async cancelarRevisado(
    id: number,
    datos: any,
    actor: { id: number; rol: string; empresaId: number; sucursalId?: number },
  ) {
    this.validarAdministrador(actor, id);
    const motivo = typeof datos.motivo === 'string' ? datos.motivo.trim() : '';
    if (motivo.length < 10 || motivo.length > 1000)
      throw new BadRequestException(
        'Escribe el motivo de cancelación, entre 10 y 1000 caracteres',
      );
    if (
      typeof datos.revision !== 'string' ||
      !/^[a-f0-9]{64}$/.test(datos.revision) ||
      datos.confirmado !== true
    )
      throw new BadRequestException(
        'Revisa el pedido y confirma su cancelación',
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73111, ${actor.empresaId}::integer)`;
      await bloquearCajaSucursal(tx, actor.sucursalId!);
      const actual = await this.cargarRevision(tx, id, actor);
      // Una respuesta perdida no debe repetir efectos ni escribir otra cancelación.
      if (actual.pedido.estado === 'ANULADO')
        return { id, estado: 'ANULADO', yaCancelado: true };
      if (actual.revision !== datos.revision)
        throw new ConflictException(
          'El pedido o su venta cambió. Revisa la información actualizada antes de cancelar',
        );
      if (!actual.puedeCancelar) throw new BadRequestException(actual.bloqueo!);
      await tx.pedidoDistribuidor.update({
        where: { id },
        data: { estado: 'ANULADO' },
      });
      await tx.auditoria.create({
        data: {
          empresaId: actor.empresaId,
          usuarioId: actor.id,
          entidad: 'PEDIDO_DISTRIBUIDOR',
          entidadId: id,
          accion: 'ANULAR',
          detalle: {
            numero: actual.pedido.numero,
            motivo,
            origen: 'REVISION_ADMINISTRATIVA',
            pedidoCajaId: actual.venta?.id || null,
            estadoVenta: actual.venta?.estado || null,
            devueltoTotal: actual.venta?.devueltoTotal || false,
            total: Number(actual.pedido.total),
            comisionExcluida: Number(actual.pedido.comisionMonto),
            inventarioModificado: false,
            movimientoFinancieroCreado: false,
          },
        },
      });
      return { id, estado: 'ANULADO', yaCancelado: false };
    });
  }
}

// Las líneas con referencia guardan su nombre en presentacionNombre y no tienen presentación.
// Se busca la referencia del producto con ese nombre (la más antigua si hubiera dos iguales).
export async function conReferencias<T extends { productoId: number; presentacionId: number | null; presentacionNombre?: string | null }>(db: any, empresaId: number, detalles: T[]): Promise<(T & { codigoVarianteId: number | null })[]> {
  const conNombre = detalles.filter(d => d.presentacionId == null && d.presentacionNombre);
  const variantes = conNombre.length ? await db.productoCodigoBarras.findMany({ where: { empresaId, productoId: { in: [...new Set(conNombre.map(d => d.productoId))] } }, select: { id: true, productoId: true, sabor: true }, orderBy: { id: 'asc' } }) : [];
  return detalles.map(d => ({ ...d, codigoVarianteId: d.presentacionId == null && d.presentacionNombre ? (variantes.find((v: any) => v.productoId === d.productoId && v.sabor === d.presentacionNombre)?.id ?? null) : null }));
}
