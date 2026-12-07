import { BadRequestException } from '@nestjs/common';

// Motivos de merma: salidas que no son ventas. Los cuatro primeros ya existían para productos.
export const MOTIVOS_MERMA = ['DANADO', 'DONADO', 'CONSUMO_PROPIO', 'OTRO', 'VENCIDO', 'ERROR_PREPARACION'] as const;
export const ETIQUETA_MERMA: Record<string, string> = { DANADO: 'Dañado', DONADO: 'Donado', CONSUMO_PROPIO: 'Consumo propio', OTRO: 'Otro', VENCIDO: 'Vencido', ERROR_PREPARACION: 'Error de preparación' };

// Valida el motivo de una salida: vacío = movimiento normal.
export function motivoMerma(tipo: unknown, motivo: unknown): string | null {
  if (motivo === undefined || motivo === null || motivo === '') return null;
  if (tipo !== 'SALIDA') throw new BadRequestException('El motivo de merma solo aplica a salidas');
  if (!MOTIVOS_MERMA.includes(motivo as any)) throw new BadRequestException('Motivo de merma inválido');
  return motivo as string;
}

export type MovimientoMerma = { tipo: 'PRODUCTO' | 'INSUMO'; id: number; nombre: string; unidad: string; cantidad: number; costoUnitario: number | null; motivo: string };

// Costo perdido por motivo y por elemento; lo que no tiene costo se cuenta aparte.
export function resumirMermas(movs: MovimientoMerma[]) {
  const porMotivo = new Map<string, { motivo: string; etiqueta: string; costo: number; registros: number }>();
  const porItem = new Map<string, { tipo: string; id: number; nombre: string; unidad: string; cantidad: number; costo: number; sinCosto: boolean; motivos: Record<string, number> }>();
  let total = 0;
  for (const m of movs) {
    const costo = m.costoUnitario === null ? 0 : Math.round(m.cantidad * m.costoUnitario * 100) / 100;
    total += costo;
    const pm = porMotivo.get(m.motivo) || { motivo: m.motivo, etiqueta: ETIQUETA_MERMA[m.motivo] || m.motivo, costo: 0, registros: 0 };
    pm.costo += costo; pm.registros += 1;
    porMotivo.set(m.motivo, pm);
    const k = `${m.tipo}:${m.id}`;
    const it = porItem.get(k) || { tipo: m.tipo, id: m.id, nombre: m.nombre, unidad: m.unidad, cantidad: 0, costo: 0, sinCosto: false, motivos: {} };
    it.cantidad += m.cantidad; it.costo += costo; it.sinCosto ||= m.costoUnitario === null;
    it.motivos[m.motivo] = (it.motivos[m.motivo] || 0) + m.cantidad;
    porItem.set(k, it);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    total: r2(total),
    porMotivo: [...porMotivo.values()].map((x) => ({ ...x, costo: r2(x.costo) })).sort((a, b) => b.costo - a.costo),
    items: [...porItem.values()].map((x) => ({ ...x, cantidad: r2(x.cantidad), costo: r2(x.costo) })).sort((a, b) => b.costo - a.costo || b.cantidad - a.cantidad),
  };
}
