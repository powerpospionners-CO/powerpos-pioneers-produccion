import { claveComprobante, comprobanteNomina, AVISO_CLAVE_NOMINA } from './comprobante-nomina.pdf';
import { PersonalService } from './personal.service';
import * as sharpModule from 'sharp';
const sharp = (sharpModule.default || sharpModule) as typeof sharpModule.default;
import * as logos from './logo-comprobante';

describe('Comprobante de nómina protegido por documento del empleado', () => {
  const doc = { id: 'pago-ficticio', tipo: 'PAGO', estado: 'RECIBIDO_FIRMADO', datos: {
    empresa: { nombre: 'Empresa de prueba', nit: '000' },
    empleado: { nombre: 'PERSONA FICTICIA PRIVADA', identificacion: '001.122.334', cargo: 'Ventas', eps: 'EPS de prueba', fondoPensiones: 'Fondo de prueba' },
    desde: '2026-11-01', hasta: '2026-11-15', fechaPago: '2026-11-16', medio: 'TRANSFERENCIA', montoCentavos: 92000000, pagadoAnteriorCentavos: 0, saldoTrasAbonoCentavos: 0, documentoHash: 'hash-ficticio',
    conceptos: [{ tipo: 'DEVENGADO', nombre: 'Salario', montoCentavos: 100000000 }, { tipo: 'DEDUCCION', nombre: 'Salud', montoCentavos: 4000000 }, { tipo: 'DEDUCCION', nombre: 'Pensión', montoCentavos: 4000000 }],
  } };
  it('preserva ceros iniciales, omite separadores y nunca inventa una clave si falta identificación', () => {
    expect(claveComprobante('001.122.334')).toBe('001122334');
    expect(() => claveComprobante(' - ')).toThrow('identificación');
    expect(AVISO_CLAVE_NOMINA).not.toContain('001122334');
  });
  it('cifra el PDF con AES-256 y no deja identidad ni clave como texto legible en el archivo', async () => {
    const pdf = await comprobanteNomina(doc, [], []);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const bytes = pdf.toString('latin1');
    expect(bytes).toContain('/Encrypt'); expect(bytes).toContain('/AESV3');
    expect(bytes).not.toContain('PERSONA FICTICIA PRIVADA');
    expect(bytes).not.toContain('001122334');
  });
  it('incorpora el logo como imagen y conserva la protección', async () => {
    const logo = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#ff6a00' } }).png().toBuffer();
    const bytes = (await comprobanteNomina(doc, [], [], logo)).toString('latin1');
    expect(bytes).toContain('/Subtype /Image');
    expect(bytes).toContain('/Encrypt');
  });
  it('para un comprobante anterior obtiene únicamente el logo de su empresa, sin cambiar la fotografía del pago', async () => {
    const antes = JSON.stringify(doc);
    const consulta = jest.fn().mockResolvedValue({ logo: '/uploads/logos/propio.png' });
    const lectura = jest.spyOn(logos, 'logoComprobante').mockResolvedValue(null);
    try {
      const store: any = { obtener: jest.fn().mockResolvedValue(doc), listar: jest.fn().mockResolvedValue([]), prisma: { empresa: { findUnique: consulta } } };
      await new PersonalService(store, undefined as any).documento({ id: 1, empresaId: 2, sucursalId: 3 }, doc.id);
      expect(consulta).toHaveBeenCalledWith({ where: { id: 2 }, select: { logo: true } });
      expect(lectura).toHaveBeenCalledWith('/uploads/logos/propio.png');
      expect(JSON.stringify(doc)).toBe(antes);
    } finally { lectura.mockRestore(); }
  });
  it('la copia final de un pago adjunta el PDF cifrado y evita enviar evidencias personales en un ZIP abierto', async () => {
    const store: any = { obtener: jest.fn().mockResolvedValue(doc), listar: jest.fn().mockResolvedValue([{ datos: { copiaCorreo: true, email: 'ficticio@example.com' } }]), crear: jest.fn() };
    const s: any = new PersonalService(store, undefined as any);
    s.enviar = jest.fn().mockResolvedValue(true);
    s.original = jest.fn().mockResolvedValue(await comprobanteNomina(doc, [], []));
    s.paquete = jest.fn();
    await s.entregarCopia({ id: 1, empresaId: 2, sucursalId: 3 }, doc.id);
    expect(s.paquete).not.toHaveBeenCalled();
    const [, , texto, adjuntos] = s.enviar.mock.calls[0];
    expect(texto).toContain(AVISO_CLAVE_NOMINA);
    expect(texto).not.toContain('001122334');
    expect(adjuntos).toHaveLength(1);
    expect(adjuntos[0].filename).toBe('comprobante-pago.pdf');
    expect(adjuntos[0].content.toString('latin1')).toContain('/Encrypt');
  });
});
