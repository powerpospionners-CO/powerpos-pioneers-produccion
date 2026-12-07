import { sumarDias, fechaBogota, rangoSemana } from './calendario-caja';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Logger,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { ImpresionService } from '../impresion/impresion.service';
import { bloquearCajaSucursal } from './caja-lock';
import { PropinasService, ResumenPropinas } from '../propinas/propinas.service';
import { TarjetasRegaloService } from '../tarjetas-regalo/tarjetas-regalo.service';
import { SIN_TARJETAS } from '../tarjetas-regalo/tarjetas-regalo.reglas';
import { AjustesService } from '../ajustes/ajustes.service';
import { desgloseCobros } from '../pedidos/operaciones-venta.reglas';
import { impresionEnEscritorio } from '../impresion/transporte-escritorio';
import { disponibleRecaudo, idsGastosRecaudo, SNAPSHOT_RECAUDO } from './gastos-recaudo';

@Injectable()
export class CajaService {
  private readonly logger = new Logger(CajaService.name);
  constructor(
    private prisma: PrismaService,
    private notificaciones: NotificacionesService,
    private impresion: ImpresionService,
    @Optional() private readonly propinas?: PropinasService,
    @Optional() private readonly ajustes?: AjustesService,
    @Optional() private readonly tarjetas?: TarjetasRegaloService,
  ) {}

  // Tarjetas de regalo vendidas en la caja: no son ventas, pero su efectivo queda en el cajón.
  private async tarjetasCaja(empresaId: number, cajaId: number, tx?: any) {
    return this.tarjetas ? this.tarjetas.deCaja(empresaId, cajaId, tx) : { ...SIN_TARJETAS, porMetodo: [] };
  }

  // Arqueo ciego: el cajero cuenta sin ver lo esperado. No aplica con recaudo semanal, que necesita las ventas en efectivo.
  async arqueoCiego(empresaId: number, sucursalId: number) {
    if (!this.ajustes) return { activo: false };
    return this.ajustes.leer(empresaId, sucursalId, 'arqueo-ciego', { activo: false });
  }

  async configurarArqueoCiego(empresaId: number, sucursalId: number, activo: unknown, usuarioId: number) {
    if (typeof activo !== 'boolean') throw new BadRequestException('Indica si se usa el arqueo ciego');
    if (!this.ajustes) throw new BadRequestException('No disponible');
    return this.ajustes.guardar(empresaId, sucursalId, 'arqueo-ciego', { activo }, usuarioId);
  }

  private sinPropinas(): ResumenPropinas {
    return { total: 0, efectivo: 0, cantidad: 0, porMetodo: [], reparto: null };
  }

  // Propinas de la caja, sin las de ventas anuladas. Las de efectivo quedan en el cajón.
  private async propinasCaja(empresaId: number, cajaId: number, pedidos: { id: number; estado: string }[], tx?: any) {
    if (!this.propinas) return this.sinPropinas();
    return this.propinas.deCaja(empresaId, cajaId, new Set(pedidos.filter((p) => p.estado !== 'ANULADO').map((p) => p.id)), tx);
  }

  // Antes de abrir una transacción: en PostgreSQL una tabla inexistente anularía toda la transacción.
  private async propinasListas() {
    if (!this.propinas) return false;
    try {
      await this.propinas.preparar();
      return true;
    } catch (e) {
      this.logger.warn(`No se pudo preparar el registro de propinas: ${e}`);
      throw new BadRequestException('No se pudo consultar el registro de propinas. Reintenta el cierre para conservar el efectivo correcto.');
    }
  }

  // Reparte el total de cada venta entre sus medios de pago reales (tabla
  // `pagos`); las ventas anteriores a los pagos mixtos no tienen filas ahí,
  // así que usan `metodoPago` de respaldo para no perder ese histórico.
  private desglosePorMetodo(pedidos: { total: any; metodoPago: string; pagos?: { metodoPago: string; monto: any }[] }[], operaciones: { tipo: string; metodoPago: string; monto: unknown }[] = []) {
    return desgloseCobros(pedidos, operaciones);
  }

  private sumarEfectivo(pedidos: { total: any; metodoPago: string; pagos?: { metodoPago: string; monto: any }[] }[], operaciones: { tipo: string; metodoPago: string; monto: unknown }[] = []) {
    return this.desglosePorMetodo(pedidos, operaciones).find((d) => d.metodo === 'EFECTIVO')?.total || 0;
  }

  // Agrupa por nombre y presentación para que las ventas por unidad no se
  // mezclen con las de caja/tarro, incluso si ocurrieron antes de editar el
  // producto y comparten el nombre actual.
  private productosVendidos(pedidos: { detalles?: { cantidad: number; subtotal: any; presentacionNombre?: string | null; producto?: { nombre: string } | null }[] }[]) {
    const mapa = new Map<string, { nombre: string; presentacionNombre: string | null; cantidad: number; total: number }>();
    for (const p of pedidos) {
      for (const d of p.detalles || []) {
        const nombre = d.producto?.nombre || 'Producto';
        const presentacionNombre = d.presentacionNombre ?? null;
        const clave = JSON.stringify([nombre, presentacionNombre]);
        const actual = mapa.get(clave) || { nombre, presentacionNombre, cantidad: 0, total: 0 };
        actual.cantidad += d.cantidad;
        actual.total += Number(d.subtotal);
        mapa.set(clave, actual);
      }
    }
    return Array.from(mapa.entries())
      .map(([, v]) => v)
      .sort((a, b) => b.total - a.total);
  }

  async abrirCaja(
    datos: any,
    usuarioId: number,
    sucursalId: number,
    empresaId?: number,
  ) {
    const sucursal = await this.prisma.sucursal.findFirst({
      where: {
        id: sucursalId,
        empresaId: empresaId ?? undefined,
        activo: true,
      },
      include: { empresa: { select: { recaudoEfectivoHabilitado: true } } },
    });
    if (!sucursal || !empresaId)
      throw new BadRequestException('Sucursal no válida para esta empresa');
    const montoInicial = Number(datos?.montoInicial ?? 0);
    const cajeroId = Number(datos?.cajeroId ?? usuarioId);

    if (!Number.isFinite(montoInicial) || montoInicial < 0) {
      throw new BadRequestException('El monto base de la caja es inválido');
    }
    if (
      sucursal.empresa.recaudoEfectivoHabilitado &&
      sucursal.baseEfectivoCaja !== null &&
      Math.round(montoInicial * 100) !==
        Math.round(Number(sucursal.baseEfectivoCaja) * 100)
    ) {
      throw new BadRequestException(
        'El monto inicial debe coincidir con la base fija configurada para esta sucursal',
      );
    }

    const cajero = await this.prisma.usuario.findFirst({
      where: { id: cajeroId, empresaId: empresaId ?? undefined, activo: true },
    });

    if (!cajero) {
      throw new BadRequestException(
        'El cajero seleccionado no existe o no está activo',
      );
    }

    const caja = await this.prisma.$transaction(async (tx) => {
      await bloquearCajaSucursal(tx, sucursalId);
      const cajaAbierta = await tx.caja.findFirst({
        where: { sucursalId, estado: 'ABIERTA' },
      });

      if (cajaAbierta) {
        throw new BadRequestException(
          'Ya existe una caja abierta en esta sucursal',
        );
      }

      const caja = await tx.caja.create({
        data: {
          sucursalId,
          usuarioId: cajeroId,
          montoInicial,
          estado: 'ABIERTA',
        },
        include: {
          usuario: { select: { nombre: true } },
          sucursal: {
            select: {
              nombre: true,
              empresaId: true,
              baseEfectivoCaja: true,
              empresa: { select: { recaudoEfectivoHabilitado: true } },
            },
          },
        },
      });

      await tx.eventoCaja.create({
        data: {
          cajaId: caja.id,
          tipo: 'APERTURA',
          descripcion: `Caja abierta por ${caja.usuario.nombre} con monto inicial $${Number(montoInicial).toLocaleString()}`,
          usuarioId: cajeroId,
          esAlerta: false,
        },
      });
      return caja;
    });

    void this.notificaciones
      .enviarAlerta({
        tipo: 'APERTURA DE CAJA',
        mensaje: `✅ Caja abierta por ${caja.usuario.nombre} con base diaria de $${montoInicial.toLocaleString()} en ${caja.sucursal.nombre}. Esa base no se contabiliza como venta.`,
        empresa: caja.sucursal?.nombre ? caja.sucursal.nombre : 'PowerPOS',
        sucursal: caja.sucursal.nombre,
        empresaId: caja.sucursal?.empresaId ?? empresaId,
      })
      .catch(() =>
        this.logger.warn('No se pudo notificar la apertura de caja'),
      );

    return caja;
  }

  @Cron('*/5 * * * *')
  async cerrarCajaAutomaticaPorHorario() {
    if (this.prisma.enCadaSede) return this.prisma.enCadaSede(()=>this.cerrarCajaAutomaticaSede(), 'CIERRE_CAJA');
    return this.cerrarCajaAutomaticaSede();
  }

  private async cerrarCajaAutomaticaSede() {
    // Sin una configuración explícita por empresa no se cierran cajas.
    // JSON: { "empresaId": { "hora": "22:00", "zonaHoraria": "America/Bogota" } }
    let horarios: Record<string, { hora: string; zonaHoraria: string }>;
    try {
      horarios = JSON.parse(process.env.CIERRES_CAJA_POR_EMPRESA || '{}');
    } catch {
      this.logger.error('CIERRES_CAJA_POR_EMPRESA no es JSON válido');
      return;
    }
    if (!horarios || typeof horarios !== 'object') return;
    if (!Object.keys(horarios).length) return;
    const cajasAbiertas = await this.prisma.caja.findMany({
      where: { estado: 'ABIERTA' },
      include: {
        sucursal: {
          select: {
            nombre: true,
            empresaId: true,
            empresa: { select: { tipoNegocio: true } },
          },
        },
        usuario: { select: { nombre: true } },
        pedidos: { where: { estado: { not: 'ANULADO' } }, include: { pagos: true } },
      },
    });

    const ahora = new Date();

    for (const caja of cajasAbiertas) {
      if (caja.sucursal.empresa.tipoNegocio !== 'RESTAURANTE') continue;
      const config = horarios[String(caja.sucursal.empresaId)];
      if (!config || !/^([01]\d|2[0-3]):[0-5]\d$/.test(config.hora)) continue;
      try {
        const reloj = new Intl.DateTimeFormat('en-CA', {
          timeZone: config.zonaHoraria || 'America/Bogota',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        });
        const local = (fecha: Date) => {
          const partes = Object.fromEntries(
            reloj.formatToParts(fecha).map((p) => [p.type, p.value]),
          );
          return `${partes.year}-${partes.month}-${partes.day} ${partes.hour}:${partes.minute}`;
        };
        const cierre = `${local(ahora).slice(0, 10)} ${config.hora}`;
        if (local(ahora) >= cierre && local(caja.abiertaEn) < cierre) {
          await this.cerrarCaja(
            caja.id,
            {},
            caja.usuarioId,
            true,
            caja.sucursal.empresaId,
          );
        }
      } catch {
        this.logger.warn(
          `No se pudo cerrar automáticamente la caja ${caja.id}`,
        );
      }
    }
  }

  async cerrarCaja(
    cajaId: number,
    datos: any,
    usuarioId: number,
    automatico = false,
    empresaId?: number,
  ) {
    const referencia = await this.prisma.caja.findUnique({
      where: { id: cajaId },
      select: { sucursalId: true, sucursal: { select: { empresaId: true } } },
    });
    if (
      !referencia ||
      !empresaId ||
      referencia.sucursal.empresaId !== empresaId
    )
      throw new NotFoundException('Caja no encontrada');
    const conPropinas = await this.propinasListas();
    if (this.tarjetas) await this.tarjetas.lista();
    const resultado = await this.prisma.$transaction(async (tx) => {
      await bloquearCajaSucursal(tx, referencia.sucursalId);
      const caja = await tx.caja.findUnique({
        where: { id: cajaId },
        include: {
          pedidos: { include: { pagos: true, detalles: { include: { producto: { select: { nombre: true } } } } } },
          sucursal: {
            select: {
              nombre: true,
              empresaId: true,
              baseEfectivoCaja: true,
              empresa: { select: { recaudoEfectivoHabilitado: true } },
            },
          },
          usuario: { select: { nombre: true } },
        },
      });

      if (!caja || (empresaId && caja.sucursal.empresaId !== empresaId))
        throw new NotFoundException('Caja no encontrada');
      if (caja.estado === 'CERRADA')
        throw new BadRequestException('La caja ya está cerrada');

      const pedidosValidos = caja.pedidos.filter((p) => p.estado !== 'ANULADO');
      const totalVentas = pedidosValidos.reduce((acc, p) => acc + Number(p.total), 0);
      const operaciones = await tx.operacionVentaCaja.findMany({ where: { cajaId: caja.id } });
      const ventasPorMetodoPago = this.desglosePorMetodo(pedidosValidos, operaciones);
      const totalEfectivo = ventasPorMetodoPago.find((d) => d.metodo === 'EFECTIVO')?.total || 0;
      const productosVendidos = this.productosVendidos(pedidosValidos);
      const propinas = conPropinas ? await this.propinasCaja(caja.sucursal.empresaId, caja.id, caja.pedidos, tx) : this.sinPropinas();
      if (conPropinas && propinas.total > 0 && !propinas.reparto)
        propinas.reparto = await this.propinas!.repartir(tx, caja, caja.sucursal.empresaId, usuarioId, propinas, datos?.propinaParticipantes);

      const recaudoHabilitado =
        caja.sucursal.empresa.recaudoEfectivoHabilitado &&
        caja.sucursal.baseEfectivoCaja !== null;
      const montoRetirado = recaudoHabilitado
        ? Number(datos?.montoRetirado)
        : 0;
      if (
        recaudoHabilitado &&
        (datos?.montoRetirado === undefined ||
          datos?.montoRetirado === null ||
          datos?.montoRetirado === '' ||
          !Number.isFinite(montoRetirado) ||
          Math.round(montoRetirado * 100) !== montoRetirado * 100 ||
          montoRetirado < 0 ||
          montoRetirado > Math.max(0, totalEfectivo))
      ) {
        throw new BadRequestException(
          'El retiro debe ser un valor válido y no puede superar las ventas en efectivo del turno',
        );
      }
      const tarjetas = await this.tarjetasCaja(caja.sucursal.empresaId, caja.id, tx);
      const montoEsperado =
        Number(caja.montoInicial) + totalEfectivo + propinas.efectivo + tarjetas.efectivo - montoRetirado;
      const montoFinal =
        datos?.montoFinal !== undefined &&
        datos.montoFinal !== null &&
        datos.montoFinal !== ''
          ? Number(datos.montoFinal)
          : montoEsperado;
      const diferencia = montoFinal - montoEsperado;
      if (!Number.isFinite(montoFinal) || montoFinal < 0)
        throw new BadRequestException('El monto contado es inválido');

      const cajaActualizada = await tx.caja.update({
        where: { id: cajaId },
        data: {
          estado: 'CERRADA',
          montoFinal,
          diferencia,
          cerradaEn: new Date(),
        },
      });

      if (recaudoHabilitado) {
        await tx.retiroEfectivoCaja.create({
          data: {
            empresaId: caja.sucursal.empresaId,
            sucursalId: caja.sucursalId,
            cajaId,
            usuarioId,
            montoEsperado: totalEfectivo,
            montoRetirado,
          },
        });
      }

      await tx.eventoCaja.create({
        data: {
          cajaId,
          tipo: automatico ? 'CIERRE' : 'CIERRE',
          descripcion: `${automatico ? 'Cierre automático' : 'Caja cerrada'}. Total ventas: $${totalVentas.toLocaleString()} (efectivo: $${totalEfectivo.toLocaleString()}${recaudoHabilitado ? `, retiro registrado: $${montoRetirado.toLocaleString()}` : ''}). Diferencia: $${diferencia.toLocaleString()}`,
          usuarioId,
          esAlerta: automatico ? false : false,
        },
      });

      if (Math.abs(diferencia) > 1000) {
        await tx.eventoCaja.create({
          data: {
            cajaId,
            tipo: 'DIFERENCIA',
            descripcion: `⚠️ Diferencia en cierre de caja: $${diferencia.toLocaleString()}. Esperado: $${montoEsperado.toLocaleString()}, Contado: $${datos.montoFinal}`,
            usuarioId,
            esAlerta: true,
          },
        });
      }
      return {
        caja,
        cajaActualizada,
        totalVentas,
        totalEfectivo,
        montoEsperado,
        montoRetirado,
        recaudoHabilitado,
        montoFinal,
        diferencia,
        ventasPorMetodoPago,
        productosVendidos,
        cantidadVentas: pedidosValidos.length,
        propinas,
        tarjetas,
      };
    }, { timeout: 15000, maxWait: 5000 });
    const {
      caja,
      cajaActualizada,
      totalVentas,
      totalEfectivo,
      montoEsperado,
      montoRetirado,
      recaudoHabilitado,
      montoFinal,
      diferencia,
      ventasPorMetodoPago,
      productosVendidos,
      cantidadVentas,
      propinas,
      tarjetas,
    } = resultado;
    if (Math.abs(diferencia) > 1000) {
      void this.notificaciones
        .enviarAlerta({
          tipo: 'DIFERENCIA EN CAJA',
          mensaje: `⚠️ Diferencia de $${diferencia.toLocaleString()} detectada al cerrar caja. Esperado: $${montoEsperado.toLocaleString()}, Contado: $${Number(datos.montoFinal).toLocaleString()}`,
          empresa: caja.sucursal?.nombre || 'PowerPOS',
          sucursal: caja.sucursal.nombre,
          empresaId: caja.sucursal?.empresaId,
        })
        .catch(() =>
          this.logger.warn('No se pudo notificar la diferencia de caja'),
        );
    }

    void this.notificaciones
      .enviarAlerta({
        tipo: automatico ? 'CIERRE AUTOMÁTICO DE CAJA' : 'CIERRE DE CAJA',
        mensaje: `${automatico ? 'Cierre automático' : 'Caja cerrada por ' + caja.usuario.nombre}. Total ventas: $${totalVentas.toLocaleString()}. Monto final: $${montoFinal.toLocaleString()}`,
        empresa: caja.sucursal?.nombre || 'PowerPOS',
        sucursal: caja.sucursal.nombre,
        empresaId: caja.sucursal?.empresaId,
      })
      .catch(() => this.logger.warn('No se pudo notificar el cierre de caja'));

    // Tirilla de cierre: efecto secundario, no debe bloquear ni hacer
    // fallar el cierre si no hay agente/impresora disponible en este momento.
    if (datos?.imprimir !== false) {
      const colilla = this.impresion
        .imprimirCierreCaja(
          {
            cajeroNombre: caja.usuario.nombre,
            sucursalNombre: caja.sucursal.nombre,
            abiertaEn: caja.abiertaEn,
            cerradaEn: cajaActualizada.cerradaEn,
            montoInicial: caja.montoInicial,
            montoFinal,
            montoEsperado,
            retiroEfectivo: recaudoHabilitado
              ? { montoEsperado: totalEfectivo, montoRetirado }
              : null,
            diferencia,
            totalVentas,
            cantidadVentas,
            ventasPorMetodoPago,
            productosVendidos,
            propinas,
            tarjetasRegalo: tarjetas,
          },
          empresaId!,
        )
        .catch(() => this.logger.warn('No se pudo imprimir el cierre de caja'));
      if (impresionEnEscritorio()) await colilla;
    }

    return {
      ...cajaActualizada,
      totalVentas,
      totalEfectivo,
      montoEsperado,
      diferencia,
      ventasPorMetodoPago,
      productosVendidos,
      cantidadVentas,
      propinas,
      tarjetasRegalo: tarjetas,
      automatico,
    };
  }

  async obtenerCajaAbierta(sucursalId: number, empresaId: number, rol?: string) {
    if (!sucursalId || !empresaId)
      throw new BadRequestException('Sucursal no válida');
    const caja = await this.prisma.caja.findFirst({
      where: { sucursalId, sucursal: { empresaId }, estado: 'ABIERTA' },
      include: {
        usuario: { select: { nombre: true } },
        sucursal: {
          select: {
            nombre: true,
            baseEfectivoCaja: true,
            empresa: { select: { recaudoEfectivoHabilitado: true } },
          },
        },
        pedidos: {
          where: { estado: { not: 'ANULADO' } },
          select: { id: true, usuarioId: true, total: true, metodoPago: true, estado: true, pagos: { select: { metodoPago: true, monto: true } } },
        },
      },
    });

    if (!caja) return null;

    // El `where` de arriba ya excluye anuladas; se vuelve a filtrar aquí
    // por seguridad (defensivo, igual que en cerrarCaja).
    const pedidosValidos = caja.pedidos.filter((p) => p.estado !== 'ANULADO');
    const totalVentas = pedidosValidos.reduce(
      (acc, p) => acc + Number(p.total),
      0,
    );
    const operaciones = await this.prisma.operacionVentaCaja.findMany({ where: { cajaId: caja.id } });
    const totalEfectivo = this.sumarEfectivo(pedidosValidos, operaciones);
    const propinas = await this.propinasCaja(empresaId, caja.id, pedidosValidos);
    const tarjetas = await this.tarjetasCaja(empresaId, caja.id);
    const totalEsperado = Number(caja.montoInicial) + totalEfectivo + propinas.efectivo + tarjetas.efectivo;

    const recaudoActivo = caja.sucursal.empresa.recaudoEfectivoHabilitado && caja.sucursal.baseEfectivoCaja !== null;
    if (rol === 'CAJERO' && !recaudoActivo && (await this.arqueoCiego(empresaId, sucursalId)).activo) {
      const { pedidos: _pedidos, ...sinVentas } = caja;
      return { ...sinVentas, arqueoCiego: true, recaudoEfectivoHabilitado: false, baseEfectivoCaja: null, propinas: { oculto: true, hayPropinas: propinas.total > 0, sugeridos: [...new Set([caja.usuarioId, ...pedidosValidos.map((p) => p.usuarioId)])] } };
    }
    return {
      ...caja,
      totalVentas,
      totalEfectivo,
      totalEsperado,
      // Para el reparto: quienes registraron ventas en el turno y el cajero.
      propinas: { ...propinas, sugeridos: [...new Set([caja.usuarioId, ...pedidosValidos.map((p) => p.usuarioId)])] },
      tarjetasRegalo: tarjetas,
      recaudoEfectivoHabilitado:
        caja.sucursal.empresa.recaudoEfectivoHabilitado &&
        caja.sucursal.baseEfectivoCaja !== null,
      baseEfectivoCaja:
        caja.sucursal.baseEfectivoCaja !== null
          ? Number(caja.sucursal.baseEfectivoCaja)
          : null,
    };
  }

  // Lista de cajas ya cerradas, para que el admin elija cuál revisar en
  // detalle (ver obtenerResumenCaja). Más reciente primero.
  async cambiarArchivoHistorial(id: number, empresaId: number, usuarioId: number, archivar: boolean) {
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('Caja no válida');
    const caja = await this.prisma.caja.findFirst({ where: { id, sucursal: { empresaId }, estado: 'CERRADA' } });
    if (!caja) throw new NotFoundException('Cierre de caja no encontrado');
    await this.prisma.auditoria.create({ data: {
      empresaId, usuarioId, entidad: 'CajaHistorial', entidadId: id,
      accion: archivar ? 'ARCHIVAR' : 'RESTAURAR',
      detalle: { motivo: 'Cambio de visibilidad en el historial; conserva ventas y movimientos.' },
    } });
    return { id, archivada: archivar };
  }

  async listarCajasCerradas(empresaId: number, sucursalId?: number, soloArchivadas = false) {
    const cambios = await this.prisma.auditoria.findMany({
      where: { empresaId, entidad: 'CajaHistorial', accion: { in: ['ARCHIVAR', 'RESTAURAR'] } },
      select: { entidadId: true, accion: true }, orderBy: { id: 'asc' },
    });
    const archivadas = new Set<number>();
    for (const cambio of cambios) {
      if (cambio.entidadId === null) continue;
      if (cambio.accion === 'ARCHIVAR') archivadas.add(cambio.entidadId);
      else archivadas.delete(cambio.entidadId);
    }
    return this.prisma.caja.findMany({
      where: {
        sucursal: { empresaId, ...(sucursalId ? { id: sucursalId } : {}) },
        estado: 'CERRADA',
        ...(soloArchivadas ? { id: { in: [...archivadas] } } : archivadas.size ? { id: { notIn: [...archivadas] } } : {}),
      },
      include: {
        usuario: { select: { nombre: true } },
        sucursal: { select: { nombre: true } },
      },
      orderBy: { cerradaEn: 'desc' },
      take: 90,
    });
  }

  // Detalle completo de una caja (abierta o cerrada): lo que vendió, en qué
  // medios de pago, y los productos — la misma información que trae la
  // tirilla de cierre, pero para verla en pantalla en cualquier momento.
  async obtenerResumenCaja(cajaId: number, empresaId: number) {
    const caja = await this.prisma.caja.findFirst({
      where: { id: cajaId, sucursal: { empresaId } },
      include: {
        usuario: { select: { nombre: true } },
        sucursal: {
          select: {
            nombre: true,
            baseEfectivoCaja: true,
            empresa: { select: { recaudoEfectivoHabilitado: true } },
          },
        },
        pedidos: {
          where: { estado: { not: 'ANULADO' } },
          include: { pagos: true, detalles: { include: { producto: { select: { nombre: true } } } } },
        },
        retiroEfectivo: true,
      },
    });
    if (!caja) throw new NotFoundException('Caja no encontrada');

    const totalVentas = caja.pedidos.reduce((acc, p) => acc + Number(p.total), 0);
    const operaciones = await this.prisma.operacionVentaCaja.findMany({ where: { cajaId: caja.id } });
    const ventasPorMetodoPago = this.desglosePorMetodo(caja.pedidos, operaciones);
    const totalEfectivo = ventasPorMetodoPago.find((d) => d.metodo === 'EFECTIVO')?.total || 0;
    const retiro = caja.retiroEfectivo;
    const propinas = await this.propinasCaja(empresaId, caja.id, caja.pedidos);
    const tarjetas = await this.tarjetasCaja(empresaId, caja.id);
    const montoEsperado =
      Number(caja.montoInicial) +
      totalEfectivo +
      propinas.efectivo +
      tarjetas.efectivo -
      (retiro ? Number(retiro.montoRetirado) : 0);

    return {
      id: caja.id,
      estado: caja.estado,
      cajeroNombre: caja.usuario.nombre,
      sucursalNombre: caja.sucursal.nombre,
      abiertaEn: caja.abiertaEn,
      cerradaEn: caja.cerradaEn,
      montoInicial: Number(caja.montoInicial),
      montoFinal: caja.montoFinal !== null ? Number(caja.montoFinal) : null,
      diferencia: caja.diferencia !== null ? Number(caja.diferencia) : null,
      montoEsperado,
      totalVentas,
      cantidadVentas: caja.pedidos.length,
      ventasPorMetodoPago,
      productosVendidos: this.productosVendidos(caja.pedidos),
      propinas,
      tarjetasRegalo: tarjetas,
      retiroEfectivo: retiro
        ? {
            montoEsperado: Number(retiro.montoEsperado),
            montoRetirado: Number(retiro.montoRetirado),
            diferencia:
              Number(retiro.montoRetirado) - Number(retiro.montoEsperado),
            creadoEn: retiro.creadoEn,
          }
        : null,
      recaudoEfectivoHabilitado:
        caja.sucursal.empresa.recaudoEfectivoHabilitado &&
        caja.sucursal.baseEfectivoCaja !== null,
      baseEfectivoCaja:
        caja.sucursal.baseEfectivoCaja !== null
          ? Number(caja.sucursal.baseEfectivoCaja)
          : null,
    };
  }

  // Reintenta mandar la tirilla de cierre a la impresora (ej. porque falló
  // en el momento del cierre). Usa el mismo resumen que ya se calcula para
  // la pantalla de detalle, así que siempre coincide con lo que se ve ahí.
  async reimprimirCierre(cajaId: number, empresaId: number) {
    const resumen = await this.obtenerResumenCaja(cajaId, empresaId);
    if (resumen.estado !== 'CERRADA') {
      throw new BadRequestException('Esta caja todavía no se ha cerrado');
    }
    return this.impresion.imprimirCierreCaja(resumen, empresaId);
  }

  // Autoservicio para el cajero: reimprime su propio último cierre, sin
  // necesitar al admin ni acceso al historial completo (que sí muestra los
  // cierres de todos los cajeros). Solo busca entre sus propias cajas.
  async reimprimirMiUltimoCierre(usuarioId: number, empresaId: number) {
    const caja = await this.prisma.caja.findFirst({
      where: { usuarioId, estado: 'CERRADA', sucursal: { empresaId } },
      orderBy: { cerradaEn: 'desc' },
      select: { id: true },
    });
    if (!caja) throw new NotFoundException('No se encontró ningún cierre tuyo para reimprimir');
    return this.reimprimirCierre(caja.id, empresaId);
  }

  // Corrige el conteo de una caja YA cerrada (ej. el cajero contó mal o
  // marcó $0 sin contar). Solo admin/gerente, y siempre queda un evento en
  // el historial con el motivo y el valor anterior para no perder el rastro.
  async corregirCierre(
    cajaId: number,
    montoFinalNuevo: any,
    motivo: string,
    usuarioId: number,
    empresaId: number,
  ) {
    const monto = Number(montoFinalNuevo);
    if (!Number.isFinite(monto) || monto < 0)
      throw new BadRequestException('El monto contado es inválido');
    if (!motivo || !motivo.trim())
      throw new BadRequestException('Escribe el motivo de la corrección');

    const caja = await this.prisma.caja.findFirst({
      where: { id: cajaId, sucursal: { empresaId } },
      include: {
        pedidos: { where: { estado: { not: 'ANULADO' } }, include: { pagos: true } },
        retiroEfectivo: true,
        sucursal: { select: { nombre: true, empresaId: true } },
      },
    });
    if (!caja) throw new NotFoundException('Caja no encontrada');
    if (caja.estado !== 'CERRADA')
      throw new BadRequestException('Solo se puede corregir una caja ya cerrada');

    // El `where` de arriba ya excluye anuladas; se vuelve a filtrar aquí por
    // seguridad (defensivo, igual que en cerrarCaja/obtenerCajaAbierta).
    const pedidosValidos = caja.pedidos.filter((p) => p.estado !== 'ANULADO');
    const operaciones = await this.prisma.operacionVentaCaja.findMany({ where: { cajaId: caja.id } });
    const totalEfectivo = this.sumarEfectivo(pedidosValidos, operaciones);
    const propinas = await this.propinasCaja(empresaId, caja.id, pedidosValidos);
    const tarjetas = await this.tarjetasCaja(empresaId, caja.id);
    const montoEsperado =
      Number(caja.montoInicial) +
      totalEfectivo +
      propinas.efectivo +
      tarjetas.efectivo -
      (caja.retiroEfectivo ? Number(caja.retiroEfectivo.montoRetirado) : 0);
    const montoAnterior = caja.montoFinal !== null ? Number(caja.montoFinal) : null;
    const diferencia = monto - montoEsperado;

    const actualizada = await this.prisma.caja.update({
      where: { id: cajaId },
      data: { montoFinal: monto, diferencia },
    });

    await this.registrarEvento({
      cajaId,
      tipo: 'CORRECCION',
      descripcion: `Corrección de cierre: contado pasó de ${montoAnterior !== null ? `$${montoAnterior.toLocaleString()}` : 'sin dato'} a $${monto.toLocaleString()}. Motivo: ${motivo.trim()}`,
      usuarioId,
      esAlerta: Math.abs(diferencia) > 1000,
    });

    return { ...actualizada, montoEsperado, diferencia };
  }

  async obtenerConfiguracionRecaudo(sucursalId: number, empresaId: number) {
    const sucursal = await this.prisma.sucursal.findFirst({
      where: { id: sucursalId, empresaId },
      include: { empresa: { select: { recaudoEfectivoHabilitado: true } } },
    });
    if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
    return {
      habilitado: sucursal.empresa.recaudoEfectivoHabilitado,
      sucursalNombre: sucursal.nombre,
      baseEfectivoCaja:
        sucursal.baseEfectivoCaja !== null
          ? Number(sucursal.baseEfectivoCaja)
          : null,
    };
  }

  async configurarBaseEfectivo(
    montoBase: unknown,
    sucursalId: number,
    empresaId: number,
  ) {
    const monto = Number(montoBase);
    if (
      montoBase === undefined ||
      montoBase === null ||
      montoBase === '' ||
      !Number.isFinite(monto) ||
      monto < 0 ||
      monto > 99999999.99 ||
      Math.round(monto * 100) !== monto * 100
    ) {
      throw new BadRequestException('La base fija debe ser un monto válido con máximo dos decimales');
    }
    const sucursal = await this.prisma.sucursal.findFirst({
      where: { id: sucursalId, empresaId },
      include: { empresa: { select: { recaudoEfectivoHabilitado: true } } },
    });
    if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
    if (!sucursal.empresa.recaudoEfectivoHabilitado) {
      throw new BadRequestException('El recaudo de efectivo no está habilitado para esta empresa');
    }
    const actualizada = await this.prisma.$transaction(async (tx) => {
      await bloquearCajaSucursal(tx, sucursalId);
      const cajaAbierta = await tx.caja.findFirst({
        where: { sucursalId, estado: 'ABIERTA' },
        select: { id: true },
      });
      if (cajaAbierta) {
        throw new BadRequestException('Cierra la caja antes de cambiar la base fija');
      }
      return tx.sucursal.update({
        where: { id: sucursalId },
        data: { baseEfectivoCaja: monto },
      });
    });
    return {
      habilitado: true,
      sucursalNombre: sucursal.nombre,
      baseEfectivoCaja: Number(actualizada.baseEfectivoCaja),
    };
  }

  private async obtenerResumenRecaudoSemana(
    periodoInicio: string,
    sucursalId: number,
    empresaId: number,
  ) {
    const periodo = rangoSemana(periodoInicio);
    const sucursal = await this.prisma.sucursal.findFirst({
      where: { id: sucursalId, empresaId },
      include: { empresa: { select: { recaudoEfectivoHabilitado: true } } },
    });
    if (!sucursal) throw new NotFoundException('Sucursal no encontrada');
    if (!sucursal.empresa.recaudoEfectivoHabilitado) {
      throw new BadRequestException('El recaudo de efectivo no está habilitado para esta empresa');
    }
    if (sucursal.baseEfectivoCaja === null) {
      throw new BadRequestException('Configura la base fija de la caja antes de registrar recaudos');
    }

    const retiros = await this.prisma.retiroEfectivoCaja.findMany({
      where: {
        sucursalId,
        empresaId,
        creadoEn: { gte: periodo.desde, lt: periodo.hasta },
      },
      include: {
        usuario: { select: { nombre: true } },
        caja: {
          select: {
            cerradaEn: true,
            usuario: { select: { nombre: true } },
          },
        },
      },
      orderBy: { creadoEn: 'asc' },
    });
    const periodoInicioDb = new Date(`${periodoInicio}T00:00:00.000Z`);
    const consignacion = await this.prisma.consignacionEfectivo.findUnique({
      where: {
        sucursalId_periodoInicio: { sucursalId, periodoInicio: periodoInicioDb },
      },
      include: { usuario: { select: { nombre: true } } },
    });
    const ventasEfectivo = retiros.reduce(
      (total, retiro) => total + Number(retiro.montoEsperado),
      0,
    );
    const efectivoRecaudado = retiros.reduce(
      (total, retiro) => total + Number(retiro.montoRetirado),
      0,
    );
    const marcados = await idsGastosRecaudo(this.prisma, empresaId);
    const gastos = marcados.size ? await this.prisma.movimientoFinanciero.findMany({
      where: { empresaId, sucursalId, id: { in: [...marcados] }, tipo: 'EGRESO', categoria: { notIn: ['COSTO_VENTA', 'VENTA'] }, pedidoId: null, fecha: { gte: periodo.desde, lt: periodo.hasta } },
      select: { id: true, descripcion: true, categoria: true, monto: true, fecha: true, usuario: { select: { nombre: true } } },
      orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
    }) : [];
    const gastosDelRecaudo = gastos.reduce((total, gasto) => total.plus(gasto.monto), new Prisma.Decimal(0)).toDecimalPlaces(2).toNumber();
    const disponible = disponibleRecaudo(efectivoRecaudado, gastosDelRecaudo);
    const snapshot = consignacion ? await this.prisma.auditoria.findFirst({ where: { empresaId, entidad: SNAPSHOT_RECAUDO, entidadId: consignacion.id }, orderBy: { id: 'desc' } }) : null;
    const guardado = snapshot?.detalle as any;
    const esperadoConsignacion = guardado?.disponibleConsignar ?? (consignacion ? Number(consignacion.efectivoRecaudado) : disponible.disponibleConsignar);
    const hoyBogota = fechaBogota(new Date());
    return {
      periodoInicio,
      periodoFin: periodo.fin,
      sucursalNombre: sucursal.nombre,
      baseEfectivoCaja: Number(sucursal.baseEfectivoCaja),
      semanaCompleta: periodo.fin < hoyBogota,
      ventasEfectivo,
      efectivoRecaudado,
      gastosDelRecaudo,
      ...disponible,
      gastos: gastos.map(gasto => ({ ...gasto, monto: Number(gasto.monto), registradoPor: gasto.usuario.nombre })),
      diferenciaRecaudo: efectivoRecaudado - ventasEfectivo,
      retiros: retiros.map((retiro) => ({
        id: retiro.id,
        cajaId: retiro.cajaId,
        esperado: Number(retiro.montoEsperado),
        retirado: Number(retiro.montoRetirado),
        diferencia: Number(retiro.montoRetirado) - Number(retiro.montoEsperado),
        fecha: retiro.creadoEn,
        cajero: retiro.caja.usuario.nombre,
        registradoPor: retiro.usuario.nombre,
        cerradoEn: retiro.caja.cerradaEn,
      })),
      consignacion: consignacion
        ? {
            id: consignacion.id,
            montoConsignado: Number(consignacion.montoConsignado),
            diferencia:
              Number(consignacion.montoConsignado) -
              esperadoConsignacion,
            esperadoAlRegistrar: esperadoConsignacion,
            gastosAlRegistrar: guardado?.gastosDelRecaudo ?? null,
            fechaConsignacion: consignacion.fechaConsignacion,
            referencia: consignacion.referencia,
            usuario: consignacion.usuario.nombre,
          }
        : null,
    };
  }

  async corregirRetiroRecaudo(id: number, datos: { montoRetirado?: unknown; montoAnterior?: unknown; motivo?: unknown } | undefined, sucursalId: number, empresaId: number, usuarioId: number) {
    const monto = Number(datos?.montoRetirado);
    const motivo = typeof datos?.motivo === 'string' ? datos.motivo.trim() : '';
    if (!Number.isSafeInteger(id) || id < 1 || !['string', 'number'].includes(typeof datos?.montoRetirado) || datos?.montoRetirado === '' || datos?.montoRetirado == null || !Number.isFinite(monto) || monto < 0 || monto > 99999999.99 || Math.abs(monto * 100 - Math.round(monto * 100)) > 0.000001 || motivo.length < 5 || motivo.length > 250)
      throw new BadRequestException('Indica el retiro real y un motivo de 5 a 250 caracteres');
    // Las propinas en efectivo también quedan en el cajón; se leen fuera de la transacción.
    const previo = !this.propinas && !this.tarjetas ? null : await this.prisma.retiroEfectivoCaja.findFirst({ where: { id, sucursalId, empresaId }, select: { cajaId: true } });
    const pedidosCaja = previo ? await this.prisma.pedido.findMany({ where: { cajaId: previo.cajaId }, select: { id: true, estado: true } }) : [];
    // También el efectivo de tarjetas de regalo vendidas en ese turno.
    const propinasEfectivo = previo ? (await this.propinasCaja(empresaId, previo.cajaId, pedidosCaja)).efectivo + (await this.tarjetasCaja(empresaId, previo.cajaId)).efectivo : 0;
    return this.prisma.$transaction(async tx => {
      await bloquearCajaSucursal(tx, sucursalId);
      const retiro = await tx.retiroEfectivoCaja.findFirst({ where: { id, sucursalId, empresaId }, include: { caja: true } });
      if (!retiro || retiro.caja.estado !== 'CERRADA') throw new NotFoundException('No se encontró un retiro de caja cerrada en esta sede');
      if (datos?.montoAnterior == null || Number(datos.montoAnterior) !== Number(retiro.montoRetirado))
        throw new ConflictException('El retiro cambió. Actualiza el resumen antes de corregirlo');
      const esperado = new Prisma.Decimal(retiro.caja.montoInicial).plus(retiro.montoEsperado).plus(retiro.cajaId === previo?.cajaId ? propinasEfectivo : 0).minus(monto);
      const diferencia = retiro.caja.montoFinal === null ? null : new Prisma.Decimal(retiro.caja.montoFinal).minus(esperado).toDecimalPlaces(2);
      await tx.retiroEfectivoCaja.update({ where: { id }, data: { montoRetirado: monto } });
      await tx.caja.update({ where: { id: retiro.cajaId }, data: { diferencia } });
      await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: 'CORRECCION_RETIRO_RECAUDO', entidadId: id, accion: 'EDITAR', detalle: { cajaId: retiro.cajaId, motivo, anterior: { montoRetirado: Number(retiro.montoRetirado), diferencia: retiro.caja.diferencia === null ? null : Number(retiro.caja.diferencia) }, nuevo: { montoRetirado: monto, diferencia: diferencia?.toNumber() ?? null }, montoEsperado: Number(retiro.montoEsperado) } } });
      await tx.eventoCaja.create({ data: { cajaId: retiro.cajaId, usuarioId, tipo: 'CORRECCION', descripcion: `Retiro de recaudo corregido de $${Number(retiro.montoRetirado)} a $${monto}. Motivo: ${motivo}` } });
      return { ok: true };
    });
  }

  async obtenerRecaudoSemanal(
    periodoInicio: string | undefined,
    sucursalId: number,
    empresaId: number,
  ) {
    let inicio = periodoInicio;
    if (!inicio) {
      const hoy = fechaBogota(new Date());
      const lunesActual = sumarDias(
        hoy,
        -((new Date(`${hoy}T12:00:00.000Z`).getUTCDay() + 6) % 7),
      );
      inicio =
        new Date(`${hoy}T12:00:00.000Z`).getUTCDay() === 1
          ? sumarDias(lunesActual, -7)
          : lunesActual;
    }
    return this.obtenerResumenRecaudoSemana(inicio, sucursalId, empresaId);
  }

  async registrarConsignacionEfectivo(
    datos: {
      periodoInicio: string;
      montoConsignado: unknown;
      fechaConsignacion?: string;
      referencia?: string;
    } | undefined,
    sucursalId: number,
    empresaId: number,
    usuarioId: number,
  ) {
    if (!datos?.periodoInicio) {
      throw new BadRequestException('Indica el lunes de inicio del período');
    }
    const resumen = await this.obtenerResumenRecaudoSemana(
      datos.periodoInicio,
      sucursalId,
      empresaId,
    );
    if (!resumen.semanaCompleta) {
      throw new BadRequestException('Solo puedes consignar un período semanal ya terminado');
    }
    const montoConsignado = Number(datos.montoConsignado);
    if (
      datos.montoConsignado === undefined ||
      datos.montoConsignado === null ||
      datos.montoConsignado === '' ||
      !Number.isFinite(montoConsignado) ||
      montoConsignado < 0 ||
      montoConsignado > 99999999.99 ||
      Math.round(montoConsignado * 100) !== montoConsignado * 100
    ) {
      throw new BadRequestException('El valor consignado debe ser un monto válido con máximo dos decimales');
    }
    const fechaConsignacion = datos.fechaConsignacion
      ? new Date(`${datos.fechaConsignacion}T05:00:00.000Z`)
      : new Date();
    if (
      Number.isNaN(fechaConsignacion.getTime()) ||
      fechaBogota(fechaConsignacion) > fechaBogota(new Date())
    ) {
      throw new BadRequestException('La fecha de consignación no puede ser futura o inválida');
    }
    if (fechaBogota(fechaConsignacion) < sumarDias(resumen.periodoFin, 1)) {
      throw new BadRequestException('La consignación debe fecharse el lunes siguiente al período o después');
    }
    if (datos.referencia !== undefined && typeof datos.referencia !== 'string') {
      throw new BadRequestException('La referencia de consignación debe ser texto');
    }
    const referencia = datos.referencia?.trim() || null;
    if (referencia && referencia.length > 120) {
      throw new BadRequestException('La referencia no puede superar 120 caracteres');
    }
    try {
      const consignacion = await this.prisma.$transaction(async tx => {
        const registro = await tx.consignacionEfectivo.create({
        data: {
          empresaId,
          sucursalId,
          usuarioId,
          periodoInicio: new Date(`${resumen.periodoInicio}T00:00:00.000Z`),
          periodoFin: new Date(`${resumen.periodoFin}T00:00:00.000Z`),
          ventasEfectivo: resumen.ventasEfectivo,
          efectivoRecaudado: resumen.efectivoRecaudado,
          montoConsignado,
          fechaConsignacion,
          referencia,
        },
        });
        await tx.auditoria.create({ data: {
          empresaId, usuarioId, entidad: SNAPSHOT_RECAUDO, entidadId: registro.id, accion: 'REGISTRAR',
          detalle: { efectivoRecaudado: resumen.efectivoRecaudado, gastosDelRecaudo: resumen.gastosDelRecaudo, disponibleConsignar: resumen.disponibleConsignar, gastos: resumen.gastos.map(g => ({ id: g.id, monto: g.monto })) },
        } });
        return registro;
      });
      return {
        ...consignacion,
        ventasEfectivo: Number(consignacion.ventasEfectivo),
        efectivoRecaudado: Number(consignacion.efectivoRecaudado),
        montoConsignado: Number(consignacion.montoConsignado),
        diferencia: montoConsignado - resumen.disponibleConsignar,
        gastosDelRecaudo: resumen.gastosDelRecaudo,
        disponibleConsignar: resumen.disponibleConsignar,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Ya existe una consignación para ese período');
      }
      throw error;
    }
  }

  async registrarAperturaConLlave(cajaId: number, motivo: string, usuarioId: number, empresaId: number, sucursalId: number, rol: string) {
    if (!Number.isSafeInteger(cajaId) || cajaId < 1 || typeof motivo !== 'string' || motivo.trim().length < 5 || motivo.trim().length > 300)
      throw new BadRequestException('Selecciona la caja y escribe un motivo de 5 a 300 caracteres.');
    const caja = await this.prisma.caja.findFirst({ where: { id: cajaId, sucursalId, estado: 'ABIERTA', sucursal: { empresaId } }, include: { sucursal: { select: { nombre: true } } } });
    if (!caja || (rol === 'CAJERO' && caja.usuarioId !== usuarioId)) throw new NotFoundException('No hay una caja abierta asignada a este usuario en la sede.');
    const evento = await this.registrarEvento({ cajaId, usuarioId, tipo: 'APERTURA_IRREGULAR', esAlerta: true, descripcion: `APERTURA CON LLAVE (reporte manual). Motivo: ${motivo.trim()}` });
    void this.notificaciones.enviarAlerta({ tipo: 'APERTURA IRREGULAR DE CAJA', mensaje: `Se reportó manualmente una apertura con llave de la caja ${cajaId}. Motivo: ${motivo.trim()}. El responsable queda registrado en el historial. Este aviso no proviene de un sensor.`, empresa: 'PowerPOS', sucursal: caja.sucursal.nombre, empresaId, usuarioId }).catch(() => this.logger.warn('No se pudo notificar la apertura con llave'));
    return { registrado: true, eventoId: evento.id };
  }

  async registrarAperturaIrregular(
    cajaId: number,
    usuarioId: number,
    descripcion: string,
    empresaId: number,
  ) {
    const cajaPropia = await this.prisma.caja.findFirst({
      where: { id: cajaId, sucursal: { empresaId } },
    });
    if (!cajaPropia) throw new NotFoundException('Caja no encontrada');
    await this.registrarEvento({
      cajaId,
      tipo: 'APERTURA_IRREGULAR',
      descripcion: `🚨 ALERTA: ${descripcion}`,
      usuarioId,
      esAlerta: true,
    });

    const caja = await this.prisma.caja.findUnique({
      where: { id: cajaId },
      include: { sucursal: { select: { nombre: true } } },
    });

    void this.notificaciones.enviarAlerta({
      tipo: 'APERTURA IRREGULAR DE CAJA',
      mensaje: `🚨 ${descripcion}`,
      empresa: 'PowerPOS',
      sucursal: caja?.sucursal.nombre || 'Desconocida',
      empresaId,
    }).catch(() => this.logger.warn('No se pudo notificar la apertura irregular'));
  }

  async obtenerEventos(sucursalId: number, empresaId: number) {
    return this.prisma.eventoCaja.findMany({
      where: { caja: { sucursalId, sucursal: { empresaId } } },
      include: { usuario: { select: { nombre: true } } },
      orderBy: { creadoEn: 'desc' },
      take: 50,
    });
  }

  async obtenerAlertas(sucursalId: number, empresaId: number) {
    return this.prisma.eventoCaja.findMany({
      where: { caja: { sucursalId, sucursal: { empresaId } }, esAlerta: true },
      include: { usuario: { select: { nombre: true } } },
      orderBy: { creadoEn: 'desc' },
      take: 20,
    });
  }

  private async registrarEvento(datos: any) {
    return this.prisma.eventoCaja.create({
      data: {
        cajaId: datos.cajaId,
        tipo: datos.tipo,
        descripcion: datos.descripcion,
        usuarioId: datos.usuarioId,
        esAlerta: datos.esAlerta || false,
      },
    });
  }
}
