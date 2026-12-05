export type PedidoComision = {
  estado: string;
  estadoGestion?: string;
  modalidad?: string;
  comisionMonto: string | number;
  comisionDisponible?: boolean;
  liquidacionId: number | null;
  saldoPendiente?: number | null;
};
export function estadoPedidoDistribuidor(p: PedidoComision): {
  texto: string;
  tono: "rojo" | "ambar" | "verde" | "azul" | "neutro";
} {
  if (p.estado === "ANULADO" || p.estadoGestion === "ANULADO")
    return { texto: "Cancelado", tono: "rojo" };
  if (p.estadoGestion === "EN_REVISION")
    return { texto: "En revisión", tono: "ambar" };
  if (p.liquidacionId) return { texto: "Comisión liquidada", tono: "verde" };
  if (p.estadoGestion === "PENDIENTE_RETIRO")
    return { texto: "Pendiente de caja y retiro", tono: "azul" };
  if (p.estadoGestion === "PENDIENTE_PAGO")
    return { texto: "Pendiente de pago", tono: "ambar" };
  if (p.comisionDisponible)
    return { texto: "Disponible para liquidar", tono: "verde" };
  return { texto: "Histórico · revisar", tono: "neutro" };
}
export function resumenComisiones(pedidos: PedidoComision[]) {
  return pedidos.reduce(
    (r, p) => {
      const monto = Number(p.comisionMonto) || 0;
      if (p.liquidacionId) {
        r.liquidada += monto;
        return r;
      }
      if (p.estado === "ANULADO" || p.estadoGestion === "ANULADO") return r;
      if (p.estadoGestion === "EN_REVISION" || p.estadoGestion === "HISTORICO")
        r.revision += monto;
      else if (p.comisionDisponible) r.disponible += monto;
      else r.pendiente += monto;
      return r;
    },
    { disponible: 0, pendiente: 0, liquidada: 0, revision: 0 },
  );
}
