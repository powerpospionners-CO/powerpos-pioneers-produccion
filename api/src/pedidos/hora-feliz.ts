import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

// Hora feliz: precios rebajados por franja horaria, por sede. El servidor la aplica al vender
// en caja y en mesas; el POS solo la muestra. Hora de Bogotá (UTC-5, sin horario de verano).
export const CLAVE_HORA_FELIZ = 'hora-feliz';
export type ReglaHoraFeliz = { id: string; nombre: string; activa: boolean; dias: number[]; desde: string; hasta: string; porcentaje: number; categorias: number[] };
export type ConfigHoraFeliz = { reglas: ReglaHoraFeliz[] };
export const SIN_HORA_FELIZ: ConfigHoraFeliz = { reglas: [] };

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

export function validarHoraFeliz(body: unknown): ConfigHoraFeliz {
  const lista = (body as { reglas?: unknown })?.reglas;
  if (!Array.isArray(lista) || lista.length > 10) throw new BadRequestException('Indica hasta 10 reglas de hora feliz');
  return {
    reglas: lista.map((r: any, i) => {
      const nombre = typeof r?.nombre === 'string' ? r.nombre.trim().slice(0, 40) : '';
      if (!nombre) throw new BadRequestException(`Ponle nombre a la regla ${i + 1}`);
      const dias = Array.isArray(r?.dias) ? [...new Set<number>(r.dias.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort((x, y) => x - y) : [];
      if (!dias.length) throw new BadRequestException(`Elige al menos un día en "${nombre}"`);
      if (!HORA.test(r?.desde) || !HORA.test(r?.hasta)) throw new BadRequestException(`Revisa las horas de "${nombre}" (formato 17:00)`);
      if (r.desde === r.hasta) throw new BadRequestException(`La hora de inicio y fin de "${nombre}" no pueden ser iguales`);
      const porcentaje = Number(r?.porcentaje);
      if (!Number.isInteger(porcentaje) || porcentaje < 1 || porcentaje > 90) throw new BadRequestException(`El descuento de "${nombre}" debe ser un entero entre 1 y 90 %`);
      const categorias = Array.isArray(r?.categorias) ? [...new Set<number>(r.categorias.map(Number))].filter((c) => Number.isSafeInteger(c) && c > 0).slice(0, 50) : [];
      const id = typeof r?.id === 'string' && /^[\w-]{1,36}$/.test(r.id) ? r.id : randomUUID();
      return { id, nombre, activa: r?.activa !== false, dias: dias as number[], desde: r.desde, hasta: r.hasta, porcentaje, categorias: categorias as number[] };
    }),
  };
}

// Lectura tolerante de lo guardado: una regla dañada se ignora en vez de bloquear las ventas.
export function leerHoraFeliz(datos: unknown): ConfigHoraFeliz {
  try {
    return validarHoraFeliz(datos);
  } catch {
    return SIN_HORA_FELIZ;
  }
}

export function momentoBogota(f: Date) {
  const b = new Date(f.getTime() - 5 * 3600000);
  return { dia: b.getUTCDay(), minuto: b.getUTCHours() * 60 + b.getUTCMinutes() };
}

// Si la franja cruza la medianoche (22:00–02:00), empieza el día marcado y termina al siguiente.
export function reglaEnCurso(r: ReglaHoraFeliz, f: Date) {
  if (!r.activa) return false;
  const { dia, minuto } = momentoBogota(f);
  const d = minutos(r.desde), h = minutos(r.hasta);
  if (d < h) return r.dias.includes(dia) && minuto >= d && minuto < h;
  return (r.dias.includes(dia) && minuto >= d) || (r.dias.includes((dia + 6) % 7) && minuto < h);
}

// La regla vigente que más rebaja el producto. Sin categorías, la regla aplica a todo el menú;
// una categoría padre cubre sus subcategorías.
export function reglaParaProducto(config: ConfigHoraFeliz, f: Date, categorias: (number | null | undefined)[]) {
  let mejor: ReglaHoraFeliz | null = null;
  for (const r of config.reglas) {
    if (!reglaEnCurso(r, f)) continue;
    if (r.categorias.length && !categorias.some((c) => c && r.categorias.includes(c))) continue;
    if (!mejor || r.porcentaje > mejor.porcentaje) mejor = r;
  }
  return mejor;
}

// Precio rebajado al peso entero.
export const precioHoraFeliz = (precio: number, porcentaje: number) => Math.round((precio * (100 - porcentaje)) / 100);
