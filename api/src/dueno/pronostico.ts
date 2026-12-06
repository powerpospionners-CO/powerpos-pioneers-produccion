// Pronóstico de ventas por día con el calendario de festivos de Colombia. Sin IA ni costos:
// usa el promedio del mismo día de la semana en las últimas 8 semanas (las recientes pesan
// más) y, para los festivos, cuánto cambian las ventas en los festivos del último año.

const DIA = 86400000;

// Fecha AAAA-MM-DD de un instante, en la hora de Colombia.
export const fechaBogota = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(d);
const sumar = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T12:00:00Z`) + dias * DIA).toISOString().slice(0, 10);
const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();

function pascua(anio: number) {
  // Algoritmo de Meeus/Jones/Butcher (calendario gregoriano).
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Ley 51 de 1983 (Ley Emiliani): varios festivos se trasladan al lunes siguiente.
const alLunes = (fecha: string) => sumar(fecha, (8 - diaSemana(fecha)) % 7);

export function festivosColombia(anio: number) {
  const f = new Map<string, string>();
  const fijo = (mes: number, dia: number) => `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  f.set(fijo(1, 1), 'Año Nuevo');
  f.set(alLunes(fijo(1, 6)), 'Reyes Magos');
  f.set(alLunes(fijo(3, 19)), 'San José');
  const p = pascua(anio);
  f.set(sumar(p, -3), 'Jueves Santo');
  f.set(sumar(p, -2), 'Viernes Santo');
  f.set(fijo(5, 1), 'Día del Trabajo');
  f.set(sumar(p, 43), 'Ascensión del Señor');
  f.set(sumar(p, 64), 'Corpus Christi');
  f.set(sumar(p, 71), 'Sagrado Corazón');
  f.set(alLunes(fijo(6, 29)), 'San Pedro y San Pablo');
  f.set(fijo(7, 20), 'Independencia');
  f.set(fijo(8, 7), 'Batalla de Boyacá');
  f.set(alLunes(fijo(8, 15)), 'Asunción de la Virgen');
  f.set(alLunes(fijo(10, 12)), 'Día de la Raza');
  f.set(alLunes(fijo(11, 1)), 'Todos los Santos');
  f.set(alLunes(fijo(11, 11)), 'Independencia de Cartagena');
  f.set(fijo(12, 8), 'Inmaculada Concepción');
  f.set(fijo(12, 25), 'Navidad');
  return f;
}

export function nombreFestivo(fecha: string) {
  return festivosColombia(Number(fecha.slice(0, 4))).get(fecha) ?? null;
}

const SEMANAS = 8;
const redondear = (n: number) => Math.round(n);
const mediana = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// Ventas de un día; los días sin ventas después de la primera venta cuentan como cero.
type Historia = { ventas: Map<string, number>; primerDia: string | null };

export function historia(ventas: Array<{ fecha: string; total: number }>): Historia {
  const mapa = new Map<string, number>();
  let primerDia: string | null = null;
  for (const v of ventas) {
    mapa.set(v.fecha, (mapa.get(v.fecha) || 0) + v.total);
    if (!primerDia || v.fecha < primerDia) primerDia = v.fecha;
  }
  return { ventas: mapa, primerDia };
}

// Promedio ponderado del mismo día de la semana antes de `fecha`, sin contar festivos.
function base(h: Historia, fecha: string, hasta: string) {
  if (!h.primerDia) return null;
  const muestras: Array<{ valor: number; peso: number }> = [];
  for (let s = 1; s <= SEMANAS + 4 && muestras.length < SEMANAS; s++) {
    const dia = sumar(fecha, -7 * s);
    if (dia < h.primerDia) break;
    if (dia >= hasta || nombreFestivo(dia)) continue;
    muestras.push({ valor: h.ventas.get(dia) || 0, peso: SEMANAS + 1 - muestras.length });
  }
  if (!muestras.length) return null;
  const peso = muestras.reduce((s, m) => s + m.peso, 0);
  const promedio = muestras.reduce((s, m) => s + m.valor * m.peso, 0) / peso;
  const desviacion = Math.sqrt(muestras.reduce((s, m) => s + (m.valor - promedio) ** 2, 0) / muestras.length);
  return { promedio, desviacion, semanas: muestras.length };
}

// Cuánto se vende en un festivo frente a un día normal igual, según el último año.
export function factorFestivos(h: Historia, hoy: string) {
  const razones: number[] = [];
  for (let d = sumar(hoy, -365); d < hoy; d = sumar(d, 1)) {
    if (!nombreFestivo(d) || !h.primerDia || d < h.primerDia) continue;
    const b = base(h, d, d);
    if (b && b.promedio > 0) razones.push((h.ventas.get(d) || 0) / b.promedio);
  }
  return razones.length ? { factor: Math.round(mediana(razones) * 100) / 100, festivos: razones.length } : null;
}

export type DiaPronostico = {
  fecha: string; diaSemana: number; festivo: string | null;
  esperado: number; minimo: number; maximo: number; normal: number;
  semanaPasada: number | null; semanas: number;
};

export function pronosticar(h: Historia, hoy: string, dias: number): { dias: DiaPronostico[]; festivos: ReturnType<typeof factorFestivos> } {
  const festivos = factorFestivos(h, hoy);
  const salida: DiaPronostico[] = [];
  for (let i = 0; i < dias; i++) {
    const fecha = sumar(hoy, i);
    const festivo = nombreFestivo(fecha);
    const b = base(h, fecha, hoy);
    const factor = festivo && festivos ? festivos.factor : 1;
    const esperado = b ? b.promedio * factor : 0;
    const margen = b ? b.desviacion * factor : 0;
    const anterior = sumar(fecha, -7);
    salida.push({
      fecha, diaSemana: diaSemana(fecha), festivo,
      esperado: redondear(esperado), normal: redondear(b?.promedio ?? 0), minimo: redondear(Math.max(0, esperado - margen)), maximo: redondear(esperado + margen),
      semanaPasada: anterior < hoy && h.primerDia && anterior >= h.primerDia ? redondear(h.ventas.get(anterior) || 0) : null,
      semanas: b?.semanas ?? 0,
    });
  }
  return { dias: salida, festivos };
}

// Cantidades por producto esperadas para un día: promedio del mismo día de la semana.
export function productosEsperados(lineas: Array<{ fecha: string; producto: string; cantidad: number }>, fecha: string, hoy: string, factor = 1, limite = 8) {
  const semanas = new Set<string>();
  const suma = new Map<string, number>();
  const dia = diaSemana(fecha);
  for (const l of lineas) {
    if (l.fecha >= hoy || diaSemana(l.fecha) !== dia || nombreFestivo(l.fecha)) continue;
    semanas.add(l.fecha);
    suma.set(l.producto, (suma.get(l.producto) || 0) + l.cantidad);
  }
  if (!semanas.size) return [];
  return [...suma].map(([producto, total]) => ({ producto, cantidad: Math.max(1, Math.round((total / semanas.size) * factor)) }))
    .sort((a, b) => b.cantidad - a.cantidad).slice(0, limite);
}

export { sumar as sumarDias };
