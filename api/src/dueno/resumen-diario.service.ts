import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { correoResumenDiario } from '../notificaciones/correo-powerpos';
import { DuenoService } from './dueno.service';

// Destino del resumen: 0 = toda la empresa (administrador); otro número = solo esa sede (gerente).
type Destinos = Map<number, Map<string, number>>;

export function ayerBogota(ahora = new Date()) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora);
  return new Date(new Date(`${hoy}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
}

// Une lo leído en cada sede: un correo recibe un solo resumen por empresa, y si en alguna
// sede es administrador, recibe el de toda la empresa.
export function unirDestinos(lecturas: Array<Array<{ empresaId: number; email: string; sucursalId: number }>>): Destinos {
  const destinos: Destinos = new Map();
  for (const d of lecturas.flat()) {
    const porCorreo = destinos.get(d.empresaId) || new Map<string, number>();
    const actual = porCorreo.get(d.email);
    porCorreo.set(d.email, actual === 0 || d.sucursalId === 0 ? 0 : actual ?? d.sucursalId);
    destinos.set(d.empresaId, porCorreo);
  }
  return destinos;
}

@Injectable()
export class ResumenDiarioService {
  private readonly logger = new Logger(ResumenDiarioService.name);
  private enviando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificaciones: NotificacionesService,
    private readonly dueno: DuenoService,
  ) {}

  // A las 7 a. m.; las horas siguientes solo reintentan lo que no salió.
  @Cron('0 0 7-10 * * *', { timeZone: 'America/Bogota', waitForCompletion: true })
  async revisar() {
    if (this.enviando || !this.notificaciones.correoDisponible()) return;
    this.enviando = true;
    try {
      await this.enviar();
    } catch (e) {
      this.logger.warn(`No se completó el resumen diario: ${e}`);
    } finally {
      this.enviando = false;
    }
  }

  // Quién lo recibe en la sede actual: administradores y gerentes con correo y el resumen activo.
  async destinatariosSede() {
    const empresas = await this.prisma.empresa.findMany({ where: { activo: true }, select: { id: true } });
    const salida: Array<{ empresaId: number; email: string; sucursalId: number }> = [];
    for (const { id } of empresas) {
      const config = await this.notificaciones.configuracion(id);
      const elegidos = config.administradores.filter((u) => u.email && u.resumenDiario);
      if (!elegidos.length) continue;
      const usuarios = await this.prisma.usuario.findMany({
        where: { id: { in: elegidos.map((u) => u.id) } },
        select: { id: true, sucursalId: true },
      });
      const sede = new Map(usuarios.map((u) => [u.id, u.sucursalId]));
      for (const u of elegidos) {
        const sucursalId = u.rol === 'ADMIN_EMPRESA' ? 0 : sede.get(u.id);
        // Un gerente sin sede asignada no recibe datos de toda la empresa.
        if (sucursalId === undefined || sucursalId === null) continue;
        salida.push({ empresaId: id, email: u.email, sucursalId });
      }
    }
    return salida;
  }

  async enviar(ahora = new Date()) {
    const fecha = ayerBogota(ahora);
    const destinos = unirDestinos(await this.prisma.enCadaSede(() => this.destinatariosSede(), 'RESUMEN_DIARIO'));
    const control: any = this.prisma.control || this.prisma;
    let enviados = 0;
    for (const [empresaId, porCorreo] of destinos) {
      const empresa = await control.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true, activo: true } });
      if (!empresa?.activo) continue;
      // Se agrupan los correos por alcance para calcular cada resumen una sola vez.
      const porAlcance = new Map<number, string[]>();
      for (const [email, alcance] of porCorreo) porAlcance.set(alcance, [...(porAlcance.get(alcance) || []), email]);
      for (const [alcance, correos] of porAlcance) {
        const pendientes: Array<{ email: string; clave: string }> = [];
        for (const email of correos) {
          const clave = createHash('sha256').update(`${email}:${fecha}:${alcance}`).digest('hex');
          const ya = await control.auditoria.findFirst({ where: { empresaId, entidad: 'ResumenDiario', accion: clave }, select: { id: true } });
          if (!ya) pendientes.push({ email, clave });
        }
        if (!pendientes.length) continue;
        let resumen: Awaited<ReturnType<DuenoService['resumen']>>;
        try {
          resumen = await this.dueno.resumen({ id: 0, rol: alcance ? 'GERENTE' : 'ADMIN_EMPRESA', empresaId, sucursalId: alcance }, fecha);
        } catch (e) {
          this.logger.warn(`No se pudo armar el resumen de la empresa ${empresaId}: ${e}`);
          continue;
        }
        if (!resumen.sedes.length || resumen.sedes.every((s) => !s.ok)) continue;
        const cuerpo = correoResumenDiario({
          empresa: empresa.nombre,
          fecha,
          alcance: alcance ? resumen.sedes[0]?.nombre : resumen.sedes.length > 1 ? `${resumen.sedes.length} sedes` : undefined,
          totales: resumen.totales,
          sedes: resumen.sedes as any,
          alertas: resumen.alertas,
        });
        for (const { email, clave } of pendientes) {
          const ok = await this.notificaciones.enviarResumen(email, `Resumen de ayer · ${empresa.nombre}`, cuerpo);
          if (!ok) continue;
          enviados++;
          // Registro central: no se repite aunque el mismo correo aparezca en varias sedes.
          await this.prisma.conEscritura('RESUMEN_DIARIO', () =>
            control.auditoria.create({ data: { empresaId, entidad: 'ResumenDiario', accion: clave, detalle: { fecha, alcance } } }));
        }
      }
    }
    if (enviados) this.logger.log(`Resumen diario enviado a ${enviados} destinatario(s)`);
    return enviados;
  }
}
