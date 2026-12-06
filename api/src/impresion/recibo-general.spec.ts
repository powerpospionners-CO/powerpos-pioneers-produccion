import { armarRecibo, fechaRecibo, reciboEnTexto, reciboEscPos, qrEscPos } from './recibo-general';
import { leerTicket, validarTicket, ticketPorDefecto } from './ticket-config';
import { ImpresionService } from './impresion.service';

const texto = (b: Buffer) => b.toString('ascii').replace(/\x1b[Ea][\x00\x01]|\x1d![\x00\x11]/g, '');
const empresa = { nombre: 'Enchila Market', nit: '900123456-7', direccion: 'Cra 8 # 12-34', telefono: '3001234567', tipoNegocio: 'TIENDA' };
const datos = { empresa, ancho: 48, logo: false, iva: [] as Array<[string, number]> };

describe('recibo del cliente', () => {
  it('usa la fecha de la venta, no la de imprimir, en hora de Colombia', () => {
    expect(fechaRecibo('2026-03-10T03:05:00Z')).toBe('09/03/2026 10:05 p. m.');
    const lineas = reciboEnTexto(armarRecibo({ numero: 'V-1', creadoEn: '2026-03-10T15:30:00Z', total: 0, detalles: [] }, datos), 48);
    expect(lineas.some((l) => l.tipo === 'texto' && l.texto.includes('10/03/2026 10:30 a. m.'))).toBe(true);
  });

  it('no recorta nombres largos, muestra el precio por unidad y cuenta los artículos', () => {
    const nombre = 'SALSA PICANTE CHIPOTLE ADOBADA EDICION ESPECIAL DE LA CASA 500 g';
    const b = reciboEscPos(armarRecibo({ numero: 'V-2', total: 21000, detalles: [{ cantidad: 3, producto: { nombre }, subtotal: 21000 }] }, datos), 48, Buffer.alloc(0), 80);
    const t = texto(b).replace(/\n(?!\s*\$)/g, ' ');
    expect(t.replace(/\s+/g, ' ')).toContain('3 x ' + nombre);
    expect(texto(b)).toContain('    $7.000 c/u');
    expect(texto(b)).toContain('3 articulos');
  });

  it('el total sale en letra doble y cabe en la mitad de columnas', () => {
    const b = reciboEscPos(armarRecibo({ numero: 'V-3', total: 1234567, detalles: [] }, { ...datos, ancho: 32 }), 32, Buffer.alloc(0), 58);
    expect(b.includes(Buffer.from([0x1d, 0x21, 0x11]))).toBe(true);
    expect(texto(b)).toContain('TOTAL' + ' '.repeat(16 - 5 - '$1.234.567'.length) + '$1.234.567');
  });

  it('agrega el mensaje final en lugar de "Vuelva pronto" y el código QR como imagen', () => {
    const bloques = armarRecibo({ numero: 'V-4', total: 0, detalles: [] }, { ...datos, mensajeFinal: 'Síguenos en @enchila\nWiFi: clave123', qr: { datos: 'https://app.powerpospioneers.com/tienda/enchila', leyenda: 'Pide otra vez' } });
    const b = reciboEscPos(bloques, 48, Buffer.alloc(0), 80);
    expect(texto(b)).toContain('Siguenos en @enchila');
    expect(texto(b)).toContain('WiFi: clave123');
    expect(texto(b)).not.toContain('Vuelva pronto');
    expect(texto(b)).toContain('Pide otra vez');
    expect(b.includes(Buffer.from([0x1b, 0x2a, 33]))).toBe(true);
  });

  it('el código QR cabe en el papel y se puede volver a leer', () => {
    const qr = qrEscPos('https://app.powerpospioneers.com/tienda/enchilamarketpereira', 58);
    const ancho = qr.readUInt16LE(qr.indexOf(Buffer.from([0x1b, 0x2a, 33])) + 3);
    expect(ancho).toBeLessThanOrEqual(200);
    expect(ancho).toBeGreaterThanOrEqual(120);
  });
});

describe('configuración del recibo', () => {
  it('cada empresa conserva lo que ya imprimía', () => {
    expect(leerTicket({}, 2)).toMatchObject({ anchoPapel: 80, mensajeFe: true, qr: 'tienda' });
    expect(leerTicket({}, 7)).toMatchObject({ anchoPapel: 58, mensajeFe: false });
    expect(leerTicket({ ticket: { anchoPapel: 99, qr: 'enlace', qrEnlace: 'javascript:alert(1)' } }, 7)).toEqual(ticketPorDefecto(7));
  });

  it('rechaza enlaces que no son web y mensajes demasiado largos', () => {
    const base = { ...ticketPorDefecto(7) };
    expect(() => validarTicket({ ...base, qr: 'enlace', qrEnlace: 'javascript:alert(1)' })).toThrow('https://');
    expect(() => validarTicket({ ...base, mensajeFinal: 'a\nb\nc\nd\ne' })).toThrow('4 líneas');
    expect(() => validarTicket({ ...base, anchoPapel: 70 })).toThrow('58 u 80');
    expect(validarTicket({ ...base, qr: 'enlace', qrEnlace: ' https://instagram.com/x ' }).qrEnlace).toBe('https://instagram.com/x');
  });

  it('solo pone el QR de la tienda si la tienda está publicada', async () => {
    const leer = async (publicada: boolean) => {
      const prisma = { empresa: { findUnique: jest.fn().mockResolvedValue({ ...empresa, tiendaSlug: 'enchila', tiendaConfig: { publicada } }) } };
      const s = new ImpresionService(prisma as any);
      return (await s.vistaPreviaRecibo(7, ticketPorDefecto(7))).lineas.find((l: any) => l.tipo === 'qr') as any;
    };
    expect((await leer(true))?.datos).toBe('https://app.powerpospioneers.com/tienda/enchila');
    expect(await leer(false)).toBeUndefined();
  });

  it('guarda el recibo sin tocar el resto de la configuración de la tienda', async () => {
    const update = jest.fn();
    const tx = { $queryRaw: jest.fn(), empresa: { findUniqueOrThrow: jest.fn().mockResolvedValue({ tiendaConfig: { publicada: true, color: '#f00' } }), update } };
    const prisma = { $transaction: (f: any) => f(tx), empresa: { findUnique: jest.fn().mockResolvedValue({ tiendaConfig: {} }) } };
    const s = new ImpresionService(prisma as any);
    const ticket = validarTicket({ ...ticketPorDefecto(7), mensajeFinal: 'Hola' });
    await s.guardarTicket(7, ticket);
    expect(update.mock.calls[0][0].data.tiendaConfig).toEqual({ publicada: true, color: '#f00', ticket });
  });
});
