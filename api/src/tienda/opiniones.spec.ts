import { resumirOpiniones, validarOpinion, OpinionesService } from './opiniones';
import { leerTicket, urlOpinionRecibo, validarTicket } from '../impresion/ticket-config';

describe('Opiniones del recibo', () => {
  it('valida estrellas, recorta textos y rechaza bots', () => {
    expect(validarOpinion({ estrellas: 5, comentario: '  Muy  rico ', contacto: '' })).toEqual({ estrellas: 5, comentario: 'Muy rico', contacto: '' });
    expect(() => validarOpinion({ estrellas: 0 })).toThrow('1 a 5');
    expect(() => validarOpinion({ estrellas: 4.5 })).toThrow();
    expect(() => validarOpinion({ estrellas: 5, sitio: 'x' })).toThrow();
    expect(validarOpinion({ estrellas: 2, comentario: 'a'.repeat(900) }).comentario).toHaveLength(600);
  });
  it('resume promedio y cantidad por estrella', () => {
    expect(resumirOpiniones([{ estrellas: 5 }, { estrellas: 4 }, { estrellas: 1 }])).toEqual({ total: 3, promedio: 3.3, porEstrella: [1, 0, 0, 1, 1] });
    expect(resumirOpiniones([])).toEqual({ total: 0, promedio: null, porEstrella: [0, 0, 0, 0, 0] });
  });
  it('el recibo acepta el QR de opinión con enlace de Google', () => {
    const t = validarTicket({ anchoPapel: 80, qr: 'opinion', qrLeyenda: 'Califícanos', resenaGoogle: 'https://g.page/r/abc/review' });
    expect(t).toMatchObject({ qr: 'opinion', resenaGoogle: 'https://g.page/r/abc/review' });
    expect(leerTicket({ ticket: t }, 5)).toMatchObject({ qr: 'opinion', resenaGoogle: 'https://g.page/r/abc/review' });
    expect(() => validarTicket({ anchoPapel: 80, qr: 'opinion', resenaGoogle: 'g.page/x' })).toThrow('Google');
    expect(urlOpinionRecibo('enchila')).toBe('https://app.powerpospioneers.com/opinion/enchila');
  });
  it('solo responde si la empresa activó el QR de opinión y siempre ofrece Google', async () => {
    const creados: any[] = [];
    const prisma: any = { empresa: { findUnique: jest.fn(async ({ where }: any) => where.tiendaSlug === 'si'
      ? { id: 3, nombre: 'Enchila', activo: true, tiendaConfig: { ticket: { anchoPapel: 80, qr: 'opinion', resenaGoogle: 'https://g.page/r/x/review' } } }
      : { id: 4, nombre: 'Otra', activo: true, tiendaConfig: {} }) } };
    const registros: any = { crear: jest.fn(async (...a: any[]) => { creados.push(a); return { id: '1' }; }) };
    const s = new OpinionesService(prisma, registros);
    await expect(s.publica('no')).rejects.toThrow('no disponible');
    expect(await s.publica('si')).toEqual({ nombre: 'Enchila', resenaGoogle: 'https://g.page/r/x/review' });
    expect(await s.opinar('si', { estrellas: 2, comentario: 'Demoró' })).toEqual({ ok: true, resenaGoogle: 'https://g.page/r/x/review' });
    expect(creados[0][0]).toBe(3);
    expect(creados[0][1]).toBe('OPINION');
    expect(creados[0][3]).toMatchObject({ estrellas: 2, comentario: 'Demoró' });
  });
});
