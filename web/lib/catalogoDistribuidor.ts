type ProductoCatalogo = {
  nombre: string;
  codigoBarras?: string | null;
  disponible: boolean;
  stockActual?: number;
  ventaGranel?: boolean;
  unidadGranel?: string | null;
  codigosBarras?: { codigoBarras: string; sabor: string }[];
};

type LineaExistencias = { key: string; productoId: number; presentacionId: number | null; cantidad: number };
type ProductoExistencias = { id: number; disponible: boolean; stockActual: number; presentaciones?: { id: number; factorUnidades: number }[] };

// Todas las presentaciones comparten las existencias en unidades base del producto.
export function maximoCantidadDistribuidor(producto: ProductoExistencias | undefined, linea: LineaExistencias, carrito: LineaExistencias[]): number {
  if (!producto?.disponible || !Number.isFinite(Number(producto.stockActual))) return 0;
  const factor = (l: LineaExistencias) => l.presentacionId == null ? 1 : Number(producto.presentaciones?.find(p => p.id === l.presentacionId)?.factorUnidades);
  const propio = factor(linea);
  if (!Number.isFinite(propio) || propio <= 0) return 0;
  let ocupado = 0;
  for (const otra of carrito) {
    if (otra.productoId !== linea.productoId || otra.key === linea.key) continue;
    const f = factor(otra);
    if (!Number.isFinite(f) || f <= 0) return 0;
    ocupado += otra.cantidad * f;
  }
  return Math.max(0, Math.floor((Number(producto.stockActual) - ocupado + 1e-9) / propio));
}

export function buscarProductosDistribuidor<T extends ProductoCatalogo>(productos: T[], busqueda: string): T[] {
  const q = busqueda.trim().toLocaleLowerCase('es-CO');
  if (!q) return [];
  return productos.filter(p => p.disponible && tieneExistenciasDistribuidor(p) && (
    p.nombre.toLocaleLowerCase('es-CO').includes(q) || (p.codigoBarras || '').includes(q) ||
    // También por el código o el nombre de una de sus referencias (sabor, color, talla…).
    (p.codigosBarras || []).some(r => r.codigoBarras.includes(q) || r.sabor.toLocaleLowerCase('es-CO').includes(q))
  )).slice(0, 15);
}

export function tieneExistenciasDistribuidor(producto: { stockActual?: number }, factorUnidades = 1): boolean {
  const stock = Number(producto.stockActual);
  return Number.isFinite(stock) && Number.isFinite(factorUnidades) && factorUnidades > 0 && stock >= factorUnidades;
}

// Precio y existencias del catálogo siempre vienen en gramos o mililitros,
// incluso si el administrador carga el producto en kilogramos o litros.
export function unidadVentaDistribuidor(producto?: Pick<ProductoCatalogo, 'ventaGranel' | 'unidadGranel'>, presentacionId?: number | null): 'g' | 'ml' | null {
  if (!producto?.ventaGranel || presentacionId != null) return null;
  return ['ml', 'l'].includes(producto.unidadGranel || '') ? 'ml' : 'g';
}
