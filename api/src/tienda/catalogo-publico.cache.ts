// El catálogo público se arma con varias consultas sobre cientos de productos y cada visita
// (persona, buscador o vista previa de WhatsApp) lo pedía de nuevo. Se guarda unos segundos:
// los pedidos siempre recalculan precios y existencias desde la base, así que una copia breve
// solo afecta lo que se ve, nunca lo que se cobra.
export const FRESCO_MS = 15_000;
export const VIGENTE_MS = 120_000;
type Entrada = { valor: unknown; fecha: number; cargando?: Promise<unknown> };
const copias = new Map<string, Entrada>();
const enCurso = new Map<string, Promise<unknown>>();
let generacion = 0;

function cargarYGuardar<T>(slug: string, cargar: () => Promise<T>): Promise<T> {
  const previa = enCurso.get(slug);
  if (previa) return previa as Promise<T>;
  const gen = generacion;
  const p = cargar()
    .then((valor) => {
      // Si alguien guardó cambios mientras se consultaba, esta respuesta ya es vieja.
      if (gen === generacion) {
        if (copias.size >= 256 && !copias.has(slug)) copias.delete(copias.keys().next().value!);
        copias.set(slug, { valor, fecha: Date.now() });
      }
      return valor;
    })
    .finally(() => { if (enCurso.get(slug) === p) enCurso.delete(slug); });
  enCurso.set(slug, p);
  return p;
}

export function catalogoEnCache<T>(slug: string, cargar: () => Promise<T>, ahora = Date.now()): Promise<T> {
  const copia = copias.get(slug);
  if (copia && ahora - copia.fecha < FRESCO_MS) return Promise.resolve(copia.valor as T);
  if (copia && ahora - copia.fecha < VIGENTE_MS) {
    // Responde de inmediato con la copia y la renueva por detrás para la siguiente visita.
    cargarYGuardar(slug, cargar).catch(() => copias.delete(slug));
    return Promise.resolve(copia.valor as T);
  }
  return cargarYGuardar(slug, cargar);
}

/** Lo llama cualquier escritura del sistema (ventas, productos, configuración, pedidos). */
export function olvidarCatalogos() {
  generacion++;
  copias.clear();
  enCurso.clear();
}
