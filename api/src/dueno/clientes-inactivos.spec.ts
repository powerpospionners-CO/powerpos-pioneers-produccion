import { clientesInactivos, diasInactivo, telefonoWhatsapp } from './clientes-inactivos';

const ahora = new Date('2026-12-06T12:00:00Z');
const hace = (d: number) => new Date(ahora.getTime() - d * 86400000);
const cliente = (id: number, extra: any = {}) => ({ id, nombre: `C${id}`, documento: null, telefono: null, email: null, ...extra });

describe('clientes que dejaron de comprar', () => {
  it('solo cuenta habituales cuya ausencia supera lo normal para ellos', () => {
    const r = clientesInactivos([
      // Compraba cada semana y lleva 60 días: perdido.
      { sede: 'Centro', cliente: cliente(1), compras: 10, gastado: 500000, primera: hace(123), ultima: hace(60) },
      // Compra cada 30 días y lleva 50: todavía dentro de lo normal (menos del doble).
      { sede: 'Centro', cliente: cliente(2), compras: 5, gastado: 900000, primera: hace(170), ultima: hace(50) },
      // Una sola compra: no es habitual.
      { sede: 'Centro', cliente: cliente(3), compras: 1, gastado: 50000, primera: hace(200), ultima: hace(200) },
      // Compró hace poco.
      { sede: 'Centro', cliente: cliente(4), compras: 8, gastado: 400000, primera: hace(90), ultima: hace(5) },
      // Habitual, lleva 100 días y gastó más: va primero.
      { sede: 'Centro', cliente: cliente(5), compras: 3, gastado: 800000, primera: hace(140), ultima: hace(100) },
    ], 45, ahora);
    expect(r.map((c) => c.nombre)).toEqual(['C5', 'C1']);
    expect(r[1]).toMatchObject({ compras: 10, intervaloDias: 7, diasSinComprar: 60, ticketPromedio: 50000 });
  });

  it('une a la misma persona registrada en varias sedes', () => {
    const r = clientesInactivos([
      { sede: 'Dosquebradas', cliente: cliente(1, { documento: '1.088.123', telefono: '3001234567' }), compras: 4, gastado: 200000, primera: hace(150), ultima: hace(90) },
      { sede: 'Pereira', cliente: cliente(9, { documento: '1088123', nombre: 'Ana' }), compras: 2, gastado: 100000, primera: hace(120), ultima: hace(70) },
    ], 30, ahora);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ nombre: 'Ana', compras: 6, gastado: 300000, sedes: ['Dosquebradas', 'Pereira'], diasSinComprar: 70, whatsapp: '573001234567' });
    // Si volvió a comprar en otra sede, ya no está inactivo.
    expect(clientesInactivos([
      { sede: 'A', cliente: cliente(1, { telefono: '300 123 4567' }), compras: 4, gastado: 1, primera: hace(150), ultima: hace(90) },
      { sede: 'B', cliente: cliente(2, { telefono: '+57 3001234567' }), compras: 1, gastado: 1, primera: hace(2), ultima: hace(2) },
    ], 30, ahora)).toEqual([]);
  });

  it('valida los días y arma el número de WhatsApp', () => {
    expect(diasInactivo(undefined)).toBe(45);
    expect(() => diasInactivo('7')).toThrow();
    expect(() => diasInactivo('abc')).toThrow();
    expect(telefonoWhatsapp('300-123-4567')).toBe('573001234567');
    expect(telefonoWhatsapp('6063334455')).toBeNull();
    expect(telefonoWhatsapp('+57 300 123 4567')).toBe('573001234567');
    expect(telefonoWhatsapp('+1 305 555 0100')).toBe('13055550100');
    expect(telefonoWhatsapp('12345')).toBeNull();
    expect(telefonoWhatsapp(null)).toBeNull();
  });
});
