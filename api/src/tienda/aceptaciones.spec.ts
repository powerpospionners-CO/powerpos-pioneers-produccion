import { AceptacionesTienda, exigirAceptaciones, huellaTexto, identidadTienda, origenDe, politicasVigentesTienda } from './aceptaciones';
import { ClientesService } from '../clientes/clientes.service';

const identidad = identidadTienda({ nombre: 'Trailer', nit: '900', direccion: 'Calle 1', telefono: '310' }, { razonSocial: 'Trailer SAS', mostrarNit: true, correoPublico: 'hola@trailer.co' });

function registrosFalsos() {
  const filas: any[] = [];
  return {
    filas,
    buscar: jest.fn(async (_e: number, tipo: string, clave: string) => filas.find((f) => f.tipo === tipo && f.clave === clave) || null),
    crear: jest.fn(async (empresaId: number, tipo: string, clave: string, datos: any, op: any = {}, _tx?: any) => {
      const f = { id: `r${filas.length + 1}`, empresaId, tipo, clave, datos, referenciaId: op.referenciaId, cifrado: op.cifrar !== false, creadoEn: new Date() };
      filas.push(f);
      return f;
    }),
    listar: jest.fn(async (_e: number, tipo: string) => filas.filter((f) => f.tipo === tipo)),
    abrir: jest.fn((r: any) => r.datos),
    preparar: jest.fn(),
  };
}

describe('Aceptaciones separadas y trazables', () => {
  it('exige términos y privacidad por separado y pide recargar a formularios antiguos', () => {
    expect(() => exigirAceptaciones({})).toThrow('términos');
    expect(() => exigirAceptaciones({ aceptaTerminos: true })).toThrow('privacidad');
    expect(() => exigirAceptaciones({ aceptaPrivacidad: true })).toThrow('términos');
    expect(() => exigirAceptaciones({ consentimiento: true })).toThrow('Actualiza');
    expect(() => exigirAceptaciones({ aceptaTerminos: 'true', aceptaPrivacidad: true })).toThrow('términos');
    expect(() => exigirAceptaciones({ aceptaTerminos: true, aceptaPrivacidad: true })).not.toThrow();
  });

  it('usa los textos propios de la tienda y completa con un texto base que identifica al responsable', () => {
    const base = politicasVigentesTienda({ terminos: '', privacidad: '' }, identidad);
    expect(base.base).toEqual(['terminos', 'privacidad']);
    for (const t of [base.terminos, base.privacidad]) {
      expect(t).toContain('Trailer SAS');
      expect(t).toContain('NIT: 900');
      expect(t).toContain('hola@trailer.co');
    }
    expect(base.privacidad).toContain('Ley 1581 de 2012');
    expect(base.terminos).toContain('5 días hábiles');
    const propias = politicasVigentesTienda({ terminos: 'Mis términos', privacidad: '' }, identidad);
    expect(propias.terminos).toBe('Mis términos');
    expect(propias.base).toEqual(['privacidad']);
    const sinNit = identidadTienda({ nombre: 'Tienda', nit: '123' }, { mostrarNit: false });
    expect(politicasVigentesTienda({}, sinNit).privacidad).not.toContain('123');
  });

  it('guarda cada versión una sola vez y registra la aceptación cifrada con huella, fecha, IP y navegador', async () => {
    const r = registrosFalsos();
    const s = new AceptacionesTienda(r as any);
    const v = politicasVigentesTienda({ terminos: 'T1', privacidad: '' }, identidad);
    await s.guardarTextos(5, v);
    await s.guardarTextos(5, v);
    expect(r.filas.filter((f) => f.tipo === 'DOC_LEGAL')).toHaveLength(2);
    expect(r.filas.every((f) => f.tipo !== 'DOC_LEGAL' || !f.cifrado)).toBe(true);
    const origen = origenDe({ ip: '181.1.2.3', headers: { 'user-agent': 'Navegador'.repeat(100) } });
    expect(origen.userAgent).toHaveLength(300);
    await s.registrar(5, { formulario: 'pedido', referenciaTipo: 'PEDIDO_WEB', referenciaId: '42', politicas: v, origen }, 'tx');
    const a = r.filas.find((f) => f.tipo === 'ACEPTACION');
    expect(a.cifrado).toBe(true);
    expect(a.referenciaId).toBe('PEDIDO_WEB:42');
    expect(r.crear.mock.calls[r.crear.mock.calls.length - 1][5]).toBe('tx');
    expect(a.datos).toMatchObject({
      formulario: 'pedido',
      ip: '181.1.2.3',
      terminos: { aceptado: true, huella: huellaTexto('T1'), textoBase: false },
      privacidad: { aceptado: true, huella: huellaTexto(v.privacidad), textoBase: true },
      referencia: { tipo: 'PEDIDO_WEB', id: '42' },
    });
    expect(Date.parse(a.datos.aceptadoEn)).not.toBeNaN();
    expect((await s.texto(5, huellaTexto('T1')))?.texto).toBe('T1');
    await expect(s.texto(5, '../x')).rejects.toThrow('Huella');
    expect(await s.listar(5)).toHaveLength(1);
  });

  it('el registro por QR no guarda datos sin las dos aceptaciones y deja evidencia en la misma transacción', async () => {
    const r = registrosFalsos();
    const creado: any[] = [];
    const tx = { cliente: { create: jest.fn(async ({ data }: any) => { creado.push(data); return { id: 9, ...data }; }) } };
    const prisma: any = {
      empresa: { findUnique: jest.fn().mockResolvedValue({ id: 5, nombre: 'Trailer', activo: true, logo: null, nit: '900', direccion: 'Calle 1', telefono: '310', tiendaConfig: {} }) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const s = new ClientesService(prisma, r as any, new AceptacionesTienda(r as any));
    await expect(s.crearPublico('trailer', { nombre: 'Ana', aceptaTerminos: true })).rejects.toThrow('privacidad');
    expect(creado).toHaveLength(0);
    const info: any = await s.infoPublica('trailer');
    expect(info.politicas.base).toEqual(['terminos', 'privacidad']);
    await s.crearPublico('trailer', { nombre: 'Ana', aceptaTerminos: true, aceptaPrivacidad: true }, { ip: '1.1.1.1' });
    expect(creado).toHaveLength(1);
    const a = r.filas.find((f) => f.tipo === 'ACEPTACION');
    expect(a.referenciaId).toBe('CLIENTE:9');
    expect(a.datos.formulario).toBe('registro-qr');
    expect(r.crear.mock.calls.find((c) => c[1] === 'ACEPTACION')?.[5]).toBe(tx);
  });
});
