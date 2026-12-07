export const ENTIDAD_TIEMPO_COCINA = 'TIEMPO_COCINA';

/** Se registra al pasar a cocina o a listo, una sola vez por cambio real de estado. */
export function registraTiempoCocina(previo: string | null, nuevo: string) {
  return (nuevo === 'EN_COCINA' || nuevo === 'LISTO') && previo !== nuevo;
}

export type TiempoListo = { pedidoId: number; minutos: number; hora: number; cocinero: string; productos: string[] };
const min1 = (n: number) => Math.round(n * 10) / 10;

function mediana(v: number[]) {
  if (!v.length) return null;
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return min1(o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2);
}

/** Resumen de los pedidos que llegaron a «listo»: promedio, atrasos, horas pico, cocineros y platos lentos. */
export function resumirTiempos(lista: TiempoListo[], limiteMin: number) {
  const total = lista.length;
  const suma = lista.reduce((s, t) => s + t.minutos, 0);
  const atrasados = lista.filter((t) => t.minutos > limiteMin).length;
  const agrupar = (clave: (t: TiempoListo) => string[]) => {
    const m = new Map<string, { cantidad: number; suma: number; atrasados: number }>();
    for (const t of lista) for (const k of new Set(clave(t))) {
      const g = m.get(k) || { cantidad: 0, suma: 0, atrasados: 0 };
      g.cantidad++; g.suma += t.minutos; if (t.minutos > limiteMin) g.atrasados++;
      m.set(k, g);
    }
    return [...m.entries()].map(([nombre, g]) => ({ nombre, cantidad: g.cantidad, promedio: min1(g.suma / g.cantidad), atrasados: g.atrasados }));
  };
  const porHora = agrupar((t) => [String(t.hora)]).map((h) => ({ ...h, hora: Number(h.nombre) })).sort((a, b) => a.hora - b.hora);
  return {
    total,
    limiteMin,
    promedio: total ? min1(suma / total) : null,
    mediana: mediana(lista.map((t) => t.minutos)),
    atrasados,
    porcentajeAtrasados: total ? Math.round((atrasados / total) * 100) : 0,
    porHora: porHora.map(({ nombre, ...h }) => h),
    porCocinero: agrupar((t) => [t.cocinero]).sort((a, b) => b.cantidad - a.cantidad),
    // Solo platos con al menos 3 pedidos: con menos el promedio engaña.
    platosLentos: agrupar((t) => t.productos).filter((p) => p.cantidad >= 3).sort((a, b) => b.promedio - a.promedio).slice(0, 8),
  };
}
