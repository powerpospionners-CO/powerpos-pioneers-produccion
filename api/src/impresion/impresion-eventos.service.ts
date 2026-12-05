import { Injectable, Optional } from '@nestjs/common';
import { EventosService } from '../eventos/eventos.service';
import { randomUUID } from 'crypto';
import { Subject, filter, map, firstValueFrom, timeout, catchError, of } from 'rxjs';
import { contextoSede } from '../prisma/sede-context';

export interface TrabajoImpresion {
  id: string;
  tipo: 'TICKET' | 'COMANDA' | 'CAJON' | 'CIERRE';
  datosBase64: string;
}

interface Confirmacion {
  id: string;
  ok: boolean;
  motivo?: string;
}

@Injectable()
export class ImpresionEventosService {
  constructor(@Optional() private readonly compartidos?: EventosService) {}
  private readonly trabajos = new Subject<{ empresaId: number; sucursalId?: number; trabajo: TrabajoImpresion }>();
  private readonly confirmaciones = new Subject<Confirmacion>();
  private readonly pendientes = new Map<string,{empresaId:number;sucursalId?:number}>();
  private readonly historial: { empresaId: number; sucursalId?: number; id: string; fecha: Date; estado: string; motivo?: string }[] = [];
  async estado(empresaId: number) {
    if (this.compartidos?.activo) return { alcance: 'Últimos 200 trabajos del agente de esta sede en 24 horas. No incluye impresión directa de escritorio ni navegador.', registros: await this.compartidos.estadoImpresion(empresaId) };
    const scope = contextoSede.getStore();
    const sucursalId = scope && scope !== 'CONTROL' ? scope.sucursalId : undefined;
    return { alcance: 'Historial temporal de este proceso del servidor. Se reinicia al desplegar y no incluye impresión directa de escritorio ni navegador.', registros: this.historial.filter(h => h.empresaId === empresaId && h.sucursalId === sucursalId).slice(-200).reverse().map(({ empresaId: _e, sucursalId: _s, ...r }) => r) };
  }

  paraEmpresa(empresaId: number) {
    if (this.compartidos?.activo) return this.compartidos.escuchar<TrabajoImpresion>(empresaId, 'IMPRESION', true);
    const scope = contextoSede.getStore();
    const sucursalId = scope && scope!=='CONTROL' ? scope.sucursalId : undefined;
    return this.trabajos.asObservable().pipe(
      filter((item) => item.empresaId === empresaId && item.sucursalId===sucursalId),
      map((item) => item.trabajo),
    );
  }

  // Envía el trabajo al agente conectado y espera su confirmación. Si nadie
  // responde a tiempo (agente apagado o desconectado), se resuelve como
  // fallido para que el llamador pueda degradar a impresión por navegador.
  async enviarYEsperar(
    empresaId: number,
    tipo: TrabajoImpresion['tipo'],
    datos: Buffer,
    timeoutMs = 6000,
  ): Promise<{ ok: boolean; motivo?: string }> {
    const id = randomUUID();
    if (this.compartidos?.activo) {
      await this.compartidos.publicar(empresaId, 'IMPRESION', { id, tipo, datosBase64: datos.toString('base64') }, timeoutMs, id);
      return this.compartidos.esperar(empresaId, id, timeoutMs);
    }
    const scope = contextoSede.getStore();
    const sucursalId = scope && scope!=='CONTROL' ? scope.sucursalId : undefined;
    this.pendientes.set(id,{empresaId,sucursalId});
    const registro = { empresaId, sucursalId, id, fecha: new Date(), estado: 'PENDIENTE', motivo: undefined as string | undefined };
    this.historial.push(registro);
    if (this.historial.length > 500) this.historial.splice(0, this.historial.length - 500);

    const esperaConfirmacion = firstValueFrom(
      this.confirmaciones.asObservable().pipe(
        filter((c) => c.id === id),
        timeout(timeoutMs),
        catchError(() =>
          of<Confirmacion>({
            id,
            ok: false,
            motivo: 'El agente de impresión no respondió a tiempo (¿está encendido y conectado?)',
          }),
        ),
      ),
    );

    this.trabajos.next({
      empresaId,
      sucursalId,
      trabajo: { id, tipo, datosBase64: datos.toString('base64') },
    });

    const resultado = await esperaConfirmacion;
    registro.estado = resultado.ok ? 'CONFIRMADO' : 'SIN_CONFIRMAR';
    registro.motivo = resultado.motivo;
    this.pendientes.delete(id);
    return { ok: resultado.ok, motivo: resultado.motivo };
  }

  async confirmar(id: string, ok: boolean, motivo?: string, empresaId?: number) {
    if (typeof id !== 'string' || typeof ok !== 'boolean' || (motivo !== undefined && (typeof motivo !== 'string' || motivo.length > 500))) return;
    if (this.compartidos?.activo) {
      if (empresaId !== undefined) await this.compartidos.confirmar(empresaId, id, { ok, ...(motivo ? { motivo } : {}) });
      return;
    }
    const pendiente = this.pendientes.get(id), scope = contextoSede.getStore();
    if (!pendiente || (empresaId !== undefined && empresaId !== pendiente.empresaId)) return;
    if (pendiente.sucursalId !== undefined && (!scope || scope==='CONTROL' || scope.sucursalId!==pendiente.sucursalId || scope.empresaId!==pendiente.empresaId)) return;
    this.confirmaciones.next({ id, ok, motivo });
  }
}
