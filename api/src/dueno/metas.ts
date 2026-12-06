import { BadRequestException } from '@nestjs/common';

// Metas de ventas del mes: por sede (id de sucursal) y por persona (correo o id:N, igual que el control).
export type MetasMes = { sedes: Record<string, number>; personas: Record<string, number> };

export function mesMeta(valor: unknown, hoy: string) {
  if (valor === undefined || valor === null || valor === '') return hoy.slice(0, 7);
  const texto = String(valor);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(texto)) throw new BadRequestException('El mes debe tener el formato AAAA-MM');
  return texto;
}

const MAXIMO = 100_000_000_000;

function montos(valor: unknown, clave: RegExp) {
  const salida: Record<string, number> = {};
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return salida;
  for (const [k, v] of Object.entries(valor as Record<string, unknown>).slice(0, 500)) {
    const n = Math.round(Number(v));
    if (!clave.test(k) || !Number.isFinite(n) || n <= 0) continue;
    if (n > MAXIMO) throw new BadRequestException('La meta es demasiado alta');
    salida[k] = n;
  }
  return salida;
}

export function limpiarMetas(valor: any): MetasMes {
  return {
    sedes: montos(valor?.sedes, /^\d{1,9}$/),
    personas: montos(valor?.personas, /^(id:\d{1,9}|[^\s@]{1,120}@[^\s@]{1,120})$/),
  };
}

// Inicio y fin del mes en hora de Colombia (UTC-5) y cuántos días van.
export function diasDelMes(mes: string, hoy: string) {
  const [anio, m] = mes.split('-').map(Number);
  const diasMes = new Date(Date.UTC(anio, m, 0)).getUTCDate();
  const inicio = new Date(Date.UTC(anio, m - 1, 1, 5));
  const fin = new Date(Date.UTC(anio, m, 1, 5) - 1);
  const diasTranscurridos = hoy.slice(0, 7) < mes ? 0 : hoy.slice(0, 7) > mes ? diasMes : Number(hoy.slice(8, 10));
  return { inicio, fin, diasMes, diasTranscurridos };
}

// Avance y proyección al cierre al ritmo actual.
export function avanceMeta(vendido: number, meta: number | undefined, transcurridos: number, diasMes: number) {
  const proyeccion = transcurridos > 0 ? Math.round((vendido / transcurridos) * diasMes) : 0;
  if (!meta) return { meta: null, avance: null, proyeccion, faltaPorDia: null, estado: 'SIN_META' as const };
  const restantes = diasMes - transcurridos;
  const falta = Math.max(0, meta - vendido);
  const estado = vendido >= meta ? 'CUMPLIDA' as const : proyeccion >= meta ? 'EN_CAMINO' as const : proyeccion >= meta * 0.9 ? 'CERCA' as const : 'EN_RIESGO' as const;
  return {
    meta, avance: Math.round((vendido / meta) * 1000) / 10, proyeccion,
    faltaPorDia: falta > 0 && restantes > 0 ? Math.round(falta / (restantes + 1)) : null,
    estado,
  };
}
