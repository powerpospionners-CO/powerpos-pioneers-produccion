import { BadRequestException, Body, Controller, Get, Header, Injectable, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PersonalStore, ActorPersonal } from './personal.store';
import { fecha, texto } from './personal.reglas';
import { calcularAportes, ConfigSeguridadSocial, ibcDelMes, mesValido, normalizarConfig, validarConfig } from './seguridad-social.reglas';

const pesos = (c: number) => `$${Math.round(c / 100).toLocaleString('es-CO')}`;

@Injectable()
export class SeguridadSocialService {
  constructor(private readonly store: PersonalStore) {}

  async config(a: ActorPersonal, tx?: any): Promise<ConfigSeguridadSocial & { version: number }> {
    const r = (await this.store.listar(a, 'CONFIG_SS', undefined, tx))[0];
    return { ...normalizarConfig(r?.datos), version: r?.version || 0 };
  }

  async guardarConfig(a: ActorPersonal, d: any) {
    await this.store.preparar();
    const datos = validarConfig(d);
    return this.store.prisma.$transaction(async (tx: any) => {
      const r = (await this.store.listar(a, 'CONFIG_SS', undefined, tx))[0];
      if (r) await this.store.bloquear(a, r.id, tx);
      const nuevo = r ? await this.store.actualizar(a, r, datos, 'ACTIVA', tx) : await this.store.crear(a, 'CONFIG_SS', datos, { llave: 'actual', estado: 'ACTIVA' }, tx);
      await this.store.evento(a, nuevo.id, 'CONFIGURAR_SEGURIDAD_SOCIAL', {}, tx);
      return { ...datos, version: nuevo.version };
    });
  }

  // IBC ajustado a mano (en pesos) por empleado: novedades, ingresos o retiros a mitad de mes.
  private ajustes(d: any) {
    const r = new Map<string, number>();
    for (const [id, v] of Object.entries(d || {})) {
      if (v === '' || v === null || v === undefined) continue;
      const n = Number(v);
      if (typeof id !== 'string' || id.length > 36 || !Number.isFinite(n) || n <= 0 || n > 1_000_000_000) throw new BadRequestException('Revisa el IBC ajustado');
      r.set(id, Math.round(n * 100));
    }
    return r;
  }

  async liquidar(a: ActorPersonal, mes: unknown, ajustesIbc?: any, tx?: any) {
    const periodo = mesValido(mes);
    await this.store.preparar();
    const cfg = await this.config(a, tx);
    const ajustes = this.ajustes(ajustesIbc);
    const empleados: any[] = await this.store.listar(a, 'EMPLEADO', undefined, tx);
    const periodos: any[] = (await this.store.listar(a, 'PERIODO', undefined, tx)).filter((p: any) => String(p.datos?.hasta || '').startsWith(periodo));
    // Cuentas por pagar de las deducciones de salud y pensión de esos períodos.
    const documentos: string[] = [];
    for (const p of periodos) (p.datos?.conceptos || []).forEach((c: any, i: number) => { if (c.codigoLegal) documentos.push(`personal-deduccion:${p.id}:${i}`); });
    const cuentas: any[] = documentos.length ? await this.store.db(tx).cuentaAdministrativa.findMany({ where: { empresaId: a.empresaId, sucursalId: a.sucursalId, tipo: 'PAGAR', documento: { in: documentos } } }) : [];
    const porDocumento = new Map(cuentas.map((c) => [c.documento, c]));
    const pago = await this.store.db(tx).personalRegistro.findFirst({ where: { ...this.store.scope(a), tipo: 'PLANILLA_SS', llave: `ss:${periodo}` } });

    const filas = empleados
      .filter((e) => e.datos?.activo !== false || periodos.some((p) => p.referenciaId === e.id))
      .map((e) => {
        const suyos = periodos.filter((p) => p.referenciaId === e.id);
        const base = ibcDelMes(suyos, e.datos?.salarioCentavos || 0);
        const ibc = ajustes.get(e.id) ?? base.ibcCentavos;
        const riesgo = cfg.riesgos[e.id] || 1;
        const calculo = calcularAportes(ibc, riesgo, cfg);
        const deducciones = suyos.flatMap((p) => (p.datos?.conceptos || []).map((c: any, i: number) => ({ c, doc: `personal-deduccion:${p.id}:${i}` })))
          .filter(({ c }) => c.codigoLegal)
          .map(({ c, doc }) => { const cuenta = porDocumento.get(doc); return { tipo: c.codigoLegal, montoCentavos: c.montoCentavos, cuentaId: cuenta?.id ?? null, saldoCentavos: cuenta && !cuenta.anulada ? Math.round(Number(cuenta.saldo) * 100) : 0 }; });
        const retenido = deducciones.reduce((s, x) => s + x.montoCentavos, 0);
        // Lo que no se descontó al trabajador también se paga en la planilla, a cargo de la empresa.
        const noRetenido = Math.max(0, calculo.empleadoCentavos - retenido);
        const avisos = [...calculo.avisos];
        if (!retenido) avisos.push('No se descontó salud ni pensión en la nómina del mes: la empresa asume esa parte.');
        if (base.origen === 'SALARIO' && !ajustes.has(e.id)) avisos.push('Sin nómina registrada en el mes: se usa el salario mensual.');
        return {
          empleadoId: e.id, nombre: e.datos?.nombre || '', identificacion: e.datos?.identificacion || '', eps: e.datos?.eps || '', fondoPensiones: e.datos?.fondoPensiones || '',
          origenIbc: ajustes.has(e.id) ? 'AJUSTE' : base.origen, riesgo, ...calculo, retenidoCentavos: retenido, noRetenidoCentavos: noRetenido, deducciones, avisos,
        };
      })
      .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));

    const suma = (f: (x: (typeof filas)[number]) => number) => filas.reduce((s, x) => s + f(x), 0);
    const totales = {
      ibcCentavos: suma((x) => x.ibcCentavos),
      empresaCentavos: suma((x) => x.empresaCentavos),
      empleadoCentavos: suma((x) => x.empleadoCentavos),
      noRetenidoCentavos: suma((x) => x.noRetenidoCentavos),
      porPagarDeduccionesCentavos: suma((x) => x.deducciones.reduce((s, d) => s + d.saldoCentavos, 0)),
      salud: suma((x) => x.aportes.saludEmpresa + x.aportes.saludEmpleado),
      pension: suma((x) => x.aportes.pensionEmpresa + x.aportes.pensionEmpleado),
      arl: suma((x) => x.aportes.arl), caja: suma((x) => x.aportes.caja), icbf: suma((x) => x.aportes.icbf), sena: suma((x) => x.aportes.sena),
    };
    return {
      mes: periodo, config: cfg, filas, totales,
      totalPlanillaCentavos: totales.empresaCentavos + totales.empleadoCentavos,
      pago: pago ? this.store.abrir(pago).datos.resumen : null,
    };
  }

  // Registra la planilla ya pagada: abona las deducciones del trabajador y registra el aporte de la empresa como gasto.
  async pagar(a: ActorPersonal, d: any) {
    const mes = mesValido(d?.mes);
    const planilla = texto(d?.planilla, 'número de planilla', 40);
    const operador = d?.operador ? texto(d.operador, 'operador', 80) : '';
    const fechaPago = fecha(d?.fechaPago);
    if (fechaPago > new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())) throw new BadRequestException('La fecha de pago no puede ser futura');
    if (d?.revisado !== true) throw new BadRequestException('Confirma que la planilla ya se pagó en el operador');
    // Total que cobró el operador: puede diferir por intereses de mora, novedades o redondeos.
    const pagado = d?.totalPagado === undefined || d?.totalPagado === null || d?.totalPagado === '' ? null : Number(d.totalPagado);
    if (pagado !== null && (!Number.isFinite(pagado) || pagado <= 0 || pagado > 999_999_999 || !/^\d+(\.\d{1,2})?$/.test(String(d.totalPagado)))) throw new BadRequestException('Revisa el total pagado en el operador');
    await this.store.preparar();
    return this.store.prisma.$transaction(async (tx: any) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73103, ${a.empresaId}::integer)`;
      const previo = await tx.personalRegistro.findFirst({ where: { ...this.store.scope(a), tipo: 'PLANILLA_SS', llave: `ss:${mes}` } });
      if (previo) throw new BadRequestException(`La planilla de ${mes} ya se registró`);
      const inicio = await tx.saldoInicialCuenta.findUnique({ where: { empresaId: a.empresaId } });
      if (!inicio || inicio.desde > new Date()) throw new BadRequestException('Configura primero el saldo inicial de la cuenta desde Compras');
      const liq = await this.liquidar(a, mes, d?.ajustes, tx);
      if (!liq.filas.length) throw new BadRequestException('No hay empleados para esta planilla');
      const cuando = new Date(`${fechaPago}T12:00:00-05:00`);
      const comprobante = `seguridad-social:${mes}:${planilla}`;
      const abonos: number[] = [];
      for (const f of liq.filas) for (const x of f.deducciones) {
        if (!x.cuentaId || x.saldoCentavos <= 0) continue;
        const monto = x.saldoCentavos / 100;
        const n = await tx.cuentaAdministrativa.updateMany({ where: { id: x.cuentaId, empresaId: a.empresaId, anulada: false, saldo: monto }, data: { saldo: { decrement: monto } } });
        if (!n.count) throw new BadRequestException('Una deducción cambió mientras se registraba la planilla. Intenta de nuevo.');
        const mov = await tx.movimientoFinanciero.create({ data: { empresaId: a.empresaId, sucursalId: a.sucursalId, usuarioId: a.id, tipo: 'EGRESO', categoria: 'NOMINA', monto, fecha: cuando, descripcion: `Aporte del trabajador (${x.tipo === 'SALUD' ? 'salud' : 'pensión'}) · planilla ${planilla}`, comprobante } });
        await tx.abonoAdministrativo.create({ data: { cuentaId: x.cuentaId, usuarioId: a.id, monto, referencia: `Planilla ${planilla}`.slice(0, 100), clave: `ss:${a.sucursalId}:${mes}:${x.cuentaId}`, movimientoId: mov.id } });
        abonos.push(mov.id);
      }
      const diferencia = pagado === null ? 0 : Math.round(pagado * 100) - liq.totalPlanillaCentavos;
      const empresa = liq.totales.empresaCentavos + liq.totales.noRetenidoCentavos + diferencia;
      if (empresa < 0) throw new BadRequestException('El total pagado es menor que lo descontado a los empleados; revisa el IBC o el valor pagado');
      const gasto = empresa > 0 ? await tx.movimientoFinanciero.create({ data: {
        empresaId: a.empresaId, sucursalId: a.sucursalId, usuarioId: a.id, tipo: 'EGRESO', categoria: 'NOMINA', monto: empresa / 100, fecha: cuando, comprobante,
        descripcion: `Aportes de la empresa a seguridad social ${mes} · planilla ${planilla}${operador ? ` (${operador})` : ''}: salud ${pesos(liq.filas.reduce((s, f) => s + f.aportes.saludEmpresa, 0))}, pensión ${pesos(liq.filas.reduce((s, f) => s + f.aportes.pensionEmpresa, 0))}, ARL ${pesos(liq.totales.arl)}, caja ${pesos(liq.totales.caja)}, ICBF ${pesos(liq.totales.icbf)}, SENA ${pesos(liq.totales.sena)}${liq.totales.noRetenidoCentavos ? `, parte del trabajador no descontada ${pesos(liq.totales.noRetenidoCentavos)}` : ''}${diferencia ? `, diferencia con lo calculado ${diferencia > 0 ? '+' : '-'}${pesos(Math.abs(diferencia))}` : ''}`,
      } }) : null;
      const resumen = { mes, planilla, operador, fechaPago, registradoEn: new Date().toISOString(), totalPlanillaCentavos: liq.totalPlanillaCentavos + diferencia, calculadoCentavos: liq.totalPlanillaCentavos, diferenciaCentavos: diferencia, empresaCentavos: empresa, deduccionesAbonadasCentavos: liq.totales.porPagarDeduccionesCentavos, movimientos: [...abonos, ...(gasto ? [gasto.id] : [])] };
      const r = await this.store.crear(a, 'PLANILLA_SS', { resumen, filas: liq.filas, totales: liq.totales, config: liq.config }, { llave: `ss:${mes}`, estado: 'PAGADA' }, tx);
      await this.store.evento(a, r.id, 'PLANILLA_SEGURIDAD_SOCIAL', { mes, planilla }, tx);
      return resumen;
    });
  }
}

@Controller('personal/seguridad-social')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_EMPRESA')
export class SeguridadSocialController {
  constructor(private readonly service: SeguridadSocialService) {}
  @Get() @Header('Cache-Control', 'no-store, private') liquidar(@Request() r: any, @Query('mes') mes: string) { return this.service.liquidar(r.user, mes); }
  @Post('calcular') @Header('Cache-Control', 'no-store, private') calcular(@Request() r: any, @Body() d: any) { return this.service.liquidar(r.user, d?.mes, d?.ajustes); }
  @Post('config') guardarConfig(@Request() r: any, @Body() d: any) { return this.service.guardarConfig(r.user, d); }
  @Post('pago') pagar(@Request() r: any, @Body() d: any) { return this.service.pagar(r.user, d); }
}
