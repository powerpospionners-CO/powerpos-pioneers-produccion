import { resumir, type Marca, type Turno } from '../asistencia/asistencia.reglas';

// Datos adicionales del resumen diario por sede: lo más vendido, mermas y asistencia.
// Cada lectura es tolerante: si una tabla aditiva aún no existe en la sede, se omite.
const dinero = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const sinTabla = (e: any) => e?.code === 'P2021';

export type ExtraSede = {
  masVendidos: { nombre: string; cantidad: number; total: number }[];
  mermas: { cantidad: number; valor: number };
  asistencia: { tardanzas: number; ausencias: number; sinSalida: number; nombresTarde: string[]; nombresAusentes: string[] } | null;
};

export async function extraSede(db: any, empresaId: number, sucursalId: number, dia: { fecha: string; inicio: Date; fin: Date }): Promise<ExtraSede> {
  const pedidoDia = { sucursalId, sucursal: { empresaId }, estado: { not: 'ANULADO' }, creadoEn: { gte: dia.inicio, lte: dia.fin } };
  const [grupos, movimientos, asistencia] = await Promise.all([
    db.detallePedido.groupBy({ by: ['productoId'], where: { pedido: pedidoDia }, _sum: { cantidad: true, subtotal: true }, orderBy: { _sum: { subtotal: 'desc' } }, take: 3 }).catch(() => []),
    db.movimientoInventario.findMany({
      where: { tipo: 'SALIDA', motivoMerma: { not: null }, creadoEn: { gte: dia.inicio, lte: dia.fin }, OR: [{ producto: { empresaId } }, { ingrediente: { empresaId } }] },
      select: { cantidadMovida: true, producto: { select: { costo: true } }, ingrediente: { select: { costoUnitario: true } } },
      take: 5000,
    }).catch(() => []),
    leerAsistencia(db, empresaId, sucursalId, dia.fecha),
  ]);
  const nombres = grupos.length ? await db.producto.findMany({ where: { id: { in: grupos.map((g: any) => g.productoId) } }, select: { id: true, nombre: true } }) : [];
  const porId = new Map(nombres.map((p: any) => [p.id, p.nombre]));
  return {
    masVendidos: grupos.map((g: any) => ({ nombre: String(porId.get(g.productoId) ?? 'Producto'), cantidad: Number(g._sum.cantidad || 0), total: dinero(g._sum.subtotal) })),
    mermas: {
      cantidad: movimientos.length,
      valor: dinero(movimientos.reduce((s: number, m: any) => s + Number(m.cantidadMovida) * Number(m.producto?.costo ?? m.ingrediente?.costoUnitario ?? 0), 0)),
    },
    asistencia,
  };
}

async function leerAsistencia(db: any, empresaId: number, sucursalId: number, fecha: string): Promise<ExtraSede['asistencia']> {
  let filas: any[];
  try {
    filas = await db.asistenciaRegistro.findMany({ where: { empresaId, sucursalId, tipo: { in: ['TURNO', 'MARCA'] }, fecha, estado: { notIn: ['ELIMINADO', 'ANULADA'] } } });
  } catch (e) {
    if (sinTabla(e)) return null;
    throw e;
  }
  if (!filas.some((f) => f.tipo === 'TURNO')) return null;
  const ids = [...new Set(filas.map((f) => f.empleadoId))];
  const salida = { tardanzas: 0, ausencias: 0, sinSalida: 0, nombresTarde: [] as string[], nombresAusentes: [] as string[] };
  const nombrePersona = new Map<string, string>();
  for (const f of filas) if (f.datos?.nombre) nombrePersona.set(f.empleadoId, f.datos.nombre);
  for (const id of ids) {
    const turnos: Turno[] = filas.filter((f) => f.tipo === 'TURNO' && f.empleadoId === id).map((t) => ({ id: t.id, empleadoId: id, fecha: t.fecha, inicio: new Date(t.inicio), fin: new Date(t.fin) }));
    const marcas: Marca[] = filas.filter((f) => f.tipo === 'MARCA' && f.empleadoId === id).map((m) => ({ id: m.id, empleadoId: id, fecha: m.fecha, inicio: new Date(m.inicio), fin: m.fin ? new Date(m.fin) : null, estado: m.estado }));
    const r = resumir(turnos, marcas, fecha, fecha, new Date(Date.parse(`${fecha}T12:00:00Z`) + 86400000));
    const nombre = nombrePersona.get(id) || 'Alguien';
    if (r.tardanzas) { salida.tardanzas++; salida.nombresTarde.push(`${nombre} (${r.minutosTarde} min)`); }
    if (r.ausencias) { salida.ausencias++; salida.nombresAusentes.push(nombre); }
    salida.sinSalida += r.sinSalida;
  }
  return salida;
}

export function alertasExtra(sede: string, x: ExtraSede) {
  const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
  return [
    ...(x.mermas.valor > 0 ? [{ tipo: 'MERMAS', sede, texto: `Mermas por ${pesos(x.mermas.valor)} (${x.mermas.cantidad} registros)` }] : []),
    ...(x.asistencia?.ausencias ? [{ tipo: 'AUSENCIAS', sede, texto: `No vinieron a su turno: ${x.asistencia.nombresAusentes.slice(0, 5).join(', ')}` }] : []),
    ...(x.asistencia?.tardanzas ? [{ tipo: 'TARDANZAS', sede, texto: `Llegaron tarde: ${x.asistencia.nombresTarde.slice(0, 5).join(', ')}` }] : []),
    ...(x.asistencia?.sinSalida ? [{ tipo: 'SIN_SALIDA', sede, texto: `${x.asistencia.sinSalida} entradas sin marcar la salida` }] : []),
  ];
}
