// Aviso al registrar una compra: el costo nuevo del producto sube o deja al precio de
// venta sin ganancia. Precio y costo incluyen IVA, así que se comparan directamente.

export type AlertaMargen = {
  productoId: number;
  producto: string;
  precio: number;
  costoAnterior: number | null;
  costoNuevo: number;
  subioPorcentaje: number | null;
  margenAnterior: number | null;
  margenNuevo: number;
  precioSugerido: number | null;
  pierde: boolean;
};

// Un precio redondeado hacia arriba que se pueda cobrar: de a $100 desde $1.000, de a $10
// desde $100; los precios por gramo o mililitro conservan dos decimales.
export function redondearPrecio(valor: number) {
  if (valor >= 1000) return Math.ceil(valor / 100) * 100;
  if (valor >= 100) return Math.ceil(valor / 10) * 10;
  return Math.ceil(valor * 100) / 100;
}

const pct = (n: number) => Math.round(n * 1000) / 10;

export function alertaMargen(p: { id: number; nombre: string; precio: unknown; costoAnterior: number | null; costoNuevo: number }): AlertaMargen | null {
  const precio = Number(p.precio);
  const costo = p.costoNuevo;
  if (!(precio > 0) || !(costo > 0)) return null;
  const anterior = p.costoAnterior !== null && p.costoAnterior > 0 ? p.costoAnterior : null;
  const subio = anterior !== null && costo >= anterior * 1.05;
  const pierde = costo >= precio;
  if (!subio && !pierde) return null;
  const margenAnterior = anterior !== null ? (precio - anterior) / precio : null;
  // Para conservar la ganancia de antes; si antes ya no había ganancia, no se sugiere nada.
  const sugerido = margenAnterior !== null && margenAnterior > 0 && margenAnterior < 0.95 ? redondearPrecio(costo / (1 - margenAnterior)) : null;
  return {
    productoId: p.id,
    producto: p.nombre,
    precio,
    costoAnterior: anterior,
    costoNuevo: Math.round(costo * 100) / 100,
    subioPorcentaje: anterior !== null ? pct((costo - anterior) / anterior) : null,
    margenAnterior: margenAnterior !== null ? pct(margenAnterior) : null,
    margenNuevo: pct((precio - costo) / precio),
    precioSugerido: sugerido !== null && sugerido > precio ? sugerido : null,
    pierde,
  };
}
