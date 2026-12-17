// Anular una venta a crédito = devolución total con reposición, usando el flujo de devoluciones existente.
type VentaCredito = {
  total: string;
  metodoPago: string;
  devueltoTotal: boolean;
  cuentaCredito?: { saldo: string } | null;
  detalles: { id: number; cantidad: number }[];
  operacionesCaja: { detalle?: { lineas?: unknown[] } | null }[];
};
export type Anulacion = { saldo: number; abonado: number; productos: number; items: { detalleId: number; cantidad: number }[] };

export function anulacionCredito(venta: VentaCredito): Anulacion | null {
  if (venta.metodoPago !== 'CREDITO' || venta.devueltoTotal || !venta.cuentaCredito) return null;
  if (venta.operacionesCaja.some((o) => (o.detalle?.lineas || []).length > 0)) return null;
  const saldo = Number(venta.cuentaCredito.saldo);
  const abonado = Math.max(0, Math.round((Number(venta.total) - saldo) * 100) / 100);
  const items = venta.detalles.filter((d) => d.cantidad > 0).map((d) => ({ detalleId: d.id, cantidad: d.cantidad }));
  if (!items.length) return null;
  return { saldo, abonado, productos: items.reduce((s, i) => s + i.cantidad, 0), items };
}

export function solicitudAnulacion(a: Anulacion, motivo: string, metodoPago: string) {
  return { metodoPago, motivo: `Anulación de venta a crédito: ${motivo.trim()}`.slice(0, 250), reponer: true, items: a.items };
}
