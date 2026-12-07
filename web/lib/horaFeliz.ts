// Misma regla que el API (api/src/pedidos/hora-feliz.ts): el POS muestra y cobra el precio que el servidor aplicará.
export type ReglaHoraFeliz = { id: string; nombre: string; activa: boolean; dias: number[]; desde: string; hasta: string; porcentaje: number; categorias: number[] };
export type ConfigHoraFeliz = { reglas: ReglaHoraFeliz[] };

export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));

export function reglaEnCurso(r: ReglaHoraFeliz, f: Date) {
  if (!r.activa) return false;
  const b = new Date(f.getTime() - 5 * 3600000);
  const dia = b.getUTCDay(), minuto = b.getUTCHours() * 60 + b.getUTCMinutes();
  const d = minutos(r.desde), h = minutos(r.hasta);
  if (d < h) return r.dias.includes(dia) && minuto >= d && minuto < h;
  return (r.dias.includes(dia) && minuto >= d) || (r.dias.includes((dia + 6) % 7) && minuto < h);
}

export function reglaParaProducto(config: ConfigHoraFeliz | null, f: Date, categorias: (number | null | undefined)[]) {
  let mejor: ReglaHoraFeliz | null = null;
  for (const r of config?.reglas || []) {
    if (!reglaEnCurso(r, f)) continue;
    if (r.categorias.length && !categorias.some((c) => c && r.categorias.includes(c))) continue;
    if (!mejor || r.porcentaje > mejor.porcentaje) mejor = r;
  }
  return mejor;
}

export const precioHoraFeliz = (precio: number, porcentaje: number) => Math.round((precio * (100 - porcentaje)) / 100);

export const reglasEnCurso = (config: ConfigHoraFeliz | null, f: Date) => (config?.reglas || []).filter((r) => reglaEnCurso(r, f));
