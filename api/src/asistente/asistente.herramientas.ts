import type Anthropic from '@anthropic-ai/sdk';
import { BadRequestException } from '@nestjs/common';

// Consultas que el asistente puede hacer sobre el negocio. Todas son de solo lectura y
// reciben únicamente fechas o números: la empresa y la sede salen de la sesión, nunca del modelo.

export type Actor = { id: number; rol: string; empresaId: number; sucursalId: number };

export interface FuentesAsistente {
  resumenDia(a: Actor, fecha?: string): Promise<any>;
  ventasPeriodo(empresaId: number, desde: string, hasta: string, sucursalId?: string): Promise<any>;
  margenProductos(empresaId: number, desde: string, hasta: string, sucursalId?: string): Promise<any>;
  controlPersonal(a: Actor, desde: string, hasta: string): Promise<any>;
  compraSugerida(empresaId: number, dias: number, cobertura: number): Promise<any>;
  finanzas(empresaId: number, desde: string, hasta: string): Promise<any>;
  porVencer(empresaId: number, dias: number): Promise<any>;
}

const FECHA = { type: 'string', description: 'Fecha AAAA-MM-DD (calendario de Colombia)' } as const;
const SEDE = { type: 'string', description: 'Id de una sede para ver solo esa; omítelo para toda la empresa' } as const;
const objeto = (properties: Record<string, unknown>, required: string[] = []) =>
  ({ type: 'object' as const, properties, required, additionalProperties: false });

export const HERRAMIENTAS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'resumen_dia',
    description: 'Ventas, ticket promedio, cajas abiertas y cerradas, diferencias de caja, anulaciones y alertas de inventario de un día, por cada sede, comparado con el mismo día de la semana anterior.',
    input_schema: objeto({ fecha: FECHA }),
  },
  {
    name: 'ventas_periodo',
    description: 'Ventas netas y brutas, devoluciones, ventas a crédito, cantidad de pedidos, ticket promedio, descuentos, anulaciones, medios de pago, ventas por sede, por día/semana/mes y por hora, los 10 productos más vendidos y la comparación con el periodo anterior de igual duración. Máximo 366 días.',
    input_schema: objeto({ desde: FECHA, hasta: FECHA, sucursalId: SEDE }, ['desde', 'hasta']),
  },
  {
    name: 'margen_productos',
    description: 'Ventas, costo y margen bruto por producto en un periodo (máximo 93 días), de mayor a menor margen. Indica cuántas ventas no tienen costo registrado.',
    input_schema: objeto({ desde: FECHA, hasta: FECHA, sucursalId: SEDE }, ['desde', 'hasta']),
  },
  {
    name: 'control_personal',
    description: 'Por cada empleado: ventas, total vendido, descuentos, anulaciones, devoluciones, correcciones de pago, aperturas irregulares de caja y faltantes, con alertas. Máximo 92 días.',
    input_schema: objeto({ desde: FECHA, hasta: FECHA }, ['desde', 'hasta']),
  },
  {
    name: 'compra_sugerida',
    description: 'Qué productos e insumos comprar y cuánto, según el consumo promedio reciente, las existencias y el mínimo, con días de cobertura y costo estimado.',
    input_schema: objeto({
      dias: { type: 'integer', enum: [7, 14, 28, 56], description: 'Días de historia para calcular el consumo promedio (por defecto 28)' },
      cobertura: { type: 'integer', description: 'Para cuántos días se quiere tener inventario (1 a 60, por defecto 7)' },
    }),
  },
  {
    name: 'finanzas_periodo',
    description: 'Ingresos y egresos del periodo, utilidad, y totales por categoría (ventas, compras, nómina, arriendo, servicios, etc.).',
    input_schema: objeto({ desde: FECHA, hasta: FECHA }, ['desde', 'hasta']),
  },
  {
    name: 'productos_por_vencer',
    description: 'Lotes con existencias que vencen en los próximos días (o ya vencidos), con cantidad restante.',
    input_schema: objeto({ dias: { type: 'integer', description: 'Ventana en días (1 a 120, por defecto 30)' } }),
  },
];

const fecha = (v: unknown, campo: string) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException(`${campo} debe ser una fecha AAAA-MM-DD`);
  return v;
};
const opcional = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : String(v).replace(/\D/g, '') || undefined);
const entero = (v: unknown, min: number, max: number, defecto: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : defecto;
};
const primeros = <T>(lista: T[] | undefined, n: number) => (Array.isArray(lista) ? lista.slice(0, n) : []);

// Recorta lo que no aporta a una respuesta para no gastar tokens en listas largas.
function compactarVentas(d: any) {
  const { diarias, semanales, mensuales, horas, sucursalesDisponibles, ...resto } = d;
  const dias = Number(d?.filtro?.dias || 0);
  return {
    ...resto,
    ...(dias <= 45 ? { diarias } : dias <= 120 ? { semanales } : { mensuales }),
    horas: (horas || []).map((h: any, i: number) => ({ hora: i, ...h })).filter((h: any) => Number(h.total) > 0),
    sedes: (sucursalesDisponibles || []).map((s: any) => ({ id: s.id, nombre: s.nombre })),
  };
}

export async function ejecutarHerramienta(nombre: string, entrada: any, actor: Actor, fuentes: FuentesAsistente) {
  const e = entrada && typeof entrada === 'object' ? { ...entrada } : {};
  // El gerente solo ve su sede, pida lo que pida.
  if (actor.rol === 'GERENTE') e.sucursalId = String(actor.sucursalId);
  switch (nombre) {
    case 'resumen_dia':
      return fuentes.resumenDia(actor, e.fecha ? fecha(e.fecha, 'fecha') : undefined);
    case 'ventas_periodo':
      return compactarVentas(await fuentes.ventasPeriodo(actor.empresaId, fecha(e.desde, 'desde'), fecha(e.hasta, 'hasta'), opcional(e.sucursalId)));
    case 'margen_productos': {
      const d = await fuentes.margenProductos(actor.empresaId, fecha(e.desde, 'desde'), fecha(e.hasta, 'hasta'), opcional(e.sucursalId));
      const productos = d.productos || [];
      return { ...d, productos: primeros(productos, 25), menorMargen: productos.length > 25 ? productos.slice(-10) : [], totalProductos: productos.length };
    }
    case 'control_personal':
      return fuentes.controlPersonal(actor, fecha(e.desde, 'desde'), fecha(e.hasta, 'hasta'));
    case 'compra_sugerida': {
      const d = await fuentes.compraSugerida(actor.empresaId, entero(e.dias, 7, 56, 28), entero(e.cobertura, 1, 60, 7));
      return { ...d, items: primeros(d.items, 40), totalItems: d.items?.length ?? 0 };
    }
    case 'finanzas_periodo':
      return fuentes.finanzas(actor.empresaId, fecha(e.desde, 'desde'), fecha(e.hasta, 'hasta'));
    case 'productos_por_vencer':
      return fuentes.porVencer(actor.empresaId, entero(e.dias, 1, 120, 30));
    default:
      throw new BadRequestException('Consulta desconocida');
  }
}
