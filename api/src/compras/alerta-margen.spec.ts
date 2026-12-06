import { alertaMargen, redondearPrecio } from './alerta-margen';

describe('alerta de margen al comprar', () => {
  it('avisa cuando el costo sube y sugiere el precio que conserva la ganancia', () => {
    // Vendía a $10.000 con costo $6.000 (40 %); ahora le cuesta $7.000.
    const a = alertaMargen({ id: 1, nombre: 'Salsa', precio: '10000', costoAnterior: 6000, costoNuevo: 7000 })!;
    expect(a).toMatchObject({ subioPorcentaje: 16.7, margenAnterior: 40, margenNuevo: 30, precioSugerido: 11700, pierde: false });
  });

  it('no molesta por cambios pequeños ni si el costo baja', () => {
    expect(alertaMargen({ id: 1, nombre: 'x', precio: 10000, costoAnterior: 6000, costoNuevo: 6200 })).toBeNull();
    expect(alertaMargen({ id: 1, nombre: 'x', precio: 10000, costoAnterior: 6000, costoNuevo: 5000 })).toBeNull();
    expect(alertaMargen({ id: 1, nombre: 'x', precio: 0, costoAnterior: 6000, costoNuevo: 9000 })).toBeNull();
  });

  it('avisa si se vende a pérdida aunque sea la primera compra', () => {
    const a = alertaMargen({ id: 2, nombre: 'Queso', precio: 8000, costoAnterior: null, costoNuevo: 8500 })!;
    expect(a).toMatchObject({ pierde: true, costoAnterior: null, subioPorcentaje: null, precioSugerido: null, margenNuevo: -6.2 });
  });

  it('redondea a precios cobrables, también por gramo', () => {
    expect(redondearPrecio(11666.7)).toBe(11700);
    expect(redondearPrecio(431)).toBe(440);
    expect(redondearPrecio(12.341)).toBe(12.35);
  });
});
