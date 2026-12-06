import { BadRequestException, HttpException } from '@nestjs/common';
import { AsistenteService, Cupos, leerConversacion } from './asistente.service';
import { ejecutarHerramienta, HERRAMIENTAS } from './asistente.herramientas';

const dueno = { id: 1, rol: 'ADMIN_EMPRESA', empresaId: 7, sucursalId: 3 };
const gerente = { ...dueno, rol: 'GERENTE' };

function fuentes() {
  return {
    resumenDia: jest.fn().mockResolvedValue({ totales: { ventas: 100 } }),
    ventasPeriodo: jest.fn().mockResolvedValue({ ventas: 5000, filtro: { dias: 200 }, diarias: [1], semanales: [2], mensuales: [3], horas: [{ total: 0 }, { total: 9 }], sucursalesDisponibles: [{ id: 3, nombre: 'Centro', activo: true }] }),
    margenProductos: jest.fn().mockResolvedValue({ productos: Array.from({ length: 30 }, (_, i) => ({ nombre: `P${i}` })) }),
    controlPersonal: jest.fn().mockResolvedValue({ personas: [] }),
    compraSugerida: jest.fn().mockResolvedValue({ items: Array.from({ length: 50 }, () => ({})) }),
    finanzas: jest.fn().mockResolvedValue({ utilidad: 1 }),
    porVencer: jest.fn().mockResolvedValue({ lotes: [] }),
  };
}

describe('consultas del asistente', () => {
  it('todas las consultas tienen esquema cerrado y solo piden fechas o números', () => {
    for (const h of HERRAMIENTAS) {
      expect((h as any).input_schema.additionalProperties).toBe(false);
      for (const p of Object.values<any>((h as any).input_schema.properties)) expect(['string', 'integer']).toContain(p.type);
    }
  });

  it('la empresa sale de la sesión y el gerente no puede ver otra sede', async () => {
    const f = fuentes();
    await ejecutarHerramienta('ventas_periodo', { desde: '2026-01-01', hasta: '2026-07-01', sucursalId: '99', empresaId: 1 }, gerente, f);
    expect(f.ventasPeriodo).toHaveBeenCalledWith(7, '2026-01-01', '2026-07-01', '3');
    await ejecutarHerramienta('ventas_periodo', { desde: '2026-01-01', hasta: '2026-07-01' }, dueno, f);
    expect(f.ventasPeriodo).toHaveBeenLastCalledWith(7, '2026-01-01', '2026-07-01', undefined);
  });

  it('rechaza fechas inventadas y consultas que no existen', async () => {
    await expect(ejecutarHerramienta('finanzas_periodo', { desde: "2026-01-01' OR 1=1", hasta: '2026-01-31' }, dueno, fuentes())).rejects.toThrow(BadRequestException);
    await expect(ejecutarHerramienta('borrar_todo', {}, dueno, fuentes())).rejects.toThrow('Consulta desconocida');
  });

  it('recorta listas largas para no gastar de más', async () => {
    const f = fuentes();
    const v: any = await ejecutarHerramienta('ventas_periodo', { desde: '2026-01-01', hasta: '2026-07-19' }, dueno, f);
    expect(v.mensuales).toEqual([3]);
    expect(v.diarias).toBeUndefined();
    expect(v.horas).toEqual([{ hora: 1, total: 9 }]);
    const m: any = await ejecutarHerramienta('margen_productos', { desde: '2026-01-01', hasta: '2026-01-31' }, dueno, f);
    expect(m.productos).toHaveLength(25);
    expect(m.menorMargen).toHaveLength(10);
    const c: any = await ejecutarHerramienta('compra_sugerida', { dias: 999, cobertura: -4 }, dueno, f);
    expect(f.compraSugerida).toHaveBeenCalledWith(7, 28, 7);
    expect(c.items).toHaveLength(40);
    expect(c.totalItems).toBe(50);
  });
});

describe('conversación', () => {
  it('pone la fecha de hoy, alterna turnos y limita lo que llega', () => {
    const m = leerConversacion('¿Cuánto vendí ayer?', [{ rol: 'asistente', texto: 'hola' }, { rol: 'usuario', texto: 'a' }, { rol: 'usuario', texto: 'b' }, { rol: 'asistente', texto: 'c' }, { rol: 'sistema', texto: 'x' }]);
    expect(m.map((x) => x.role)).toEqual(['user', 'assistant', 'user']);
    expect(String(m[2].content)).toMatch(/^Hoy es .+ \d{4}-\d{2}-\d{2}\.\n\n¿Cuánto vendí ayer\?$/);
    expect(() => leerConversacion('', [])).toThrow('Escribe tu pregunta');
    expect(() => leerConversacion('x'.repeat(601), [])).toThrow('muy larga');
  });

  it('el cupo diario se renueva al cambiar el día', () => {
    let dia = '2026-12-06';
    const c = new Cupos(() => dia);
    expect(c.tomar('e', 2) && c.tomar('e', 2)).toBe(true);
    expect(c.tomar('e', 2)).toBe(false);
    dia = '2026-12-07';
    expect(c.tomar('e', 2)).toBe(true);
  });
});

describe('asistente con Claude', () => {
  const previa = process.env.ANTHROPIC_API_KEY;
  beforeEach(() => { process.env.ANTHROPIC_API_KEY = 'prueba'; });
  afterAll(() => { process.env.ANTHROPIC_API_KEY = previa; });

  function armar(respuestas: any[]) {
    const prisma: any = { producto: { findFirst: jest.fn() }, categoria: { findFirst: jest.fn() }, empresa: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Enchila' }) }, loteProducto: { findMany: jest.fn() } };
    const f = fuentes();
    const s = new AsistenteService(prisma, { resumen: f.resumenDia, control: f.controlPersonal } as any, { consultar: f.ventasPeriodo } as any, { consultar: f.margenProductos } as any, { sugerencia: f.compraSugerida } as any, { resumenFinanciero: f.finanzas } as any);
    const create = jest.fn();
    for (const r of respuestas) create.mockImplementationOnce(async (p: any) => { create.mock.calls[create.mock.calls.length - 1][0] = structuredClone(p); return typeof r === 'function' ? r() : r; });
    (s as any).cliente = { beta: { messages: { create } } };
    return { s, create, f, prisma };
  }

  it('consulta los datos, se los entrega a Claude y devuelve su respuesta', async () => {
    const { s, create, f } = armar([
      { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'resumen_dia', input: { fecha: '2026-12-05' } }, { type: 'tool_use', id: 't2', name: 'finanzas_periodo', input: { desde: 'mal', hasta: 'mal' } }] },
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ayer vendiste $100.' }] },
    ]);
    const r = await s.preguntar(dueno, '¿Cuánto vendí ayer?', []);
    expect(r).toEqual({ respuesta: 'Ayer vendiste $100.', consultas: ['resumen_dia', 'finanzas_periodo'] });
    expect(f.resumenDia).toHaveBeenCalledWith(dueno, '2026-12-05');
    const segunda = create.mock.calls[1][0];
    expect(segunda.model).toBe('claude-sonnet-5-5');
    expect(segunda.fallbacks).toBe('default');
    const resultados = segunda.messages[segunda.messages.length - 1].content;
    expect(resultados[0]).toMatchObject({ tool_use_id: 't1', content: JSON.stringify({ totales: { ventas: 100 } }) });
    expect(resultados[1]).toMatchObject({ tool_use_id: 't2', is_error: true });
  });

  it('una negativa no muestra nada raro y un error de la IA no gasta el cupo', async () => {
    const { s } = armar([{ stop_reason: 'refusal', content: [] }, () => { throw new Error('caída'); }]);
    expect((await s.preguntar(dueno, 'hola', [])).respuesta).toMatch(/No puedo responder/);
    await expect(s.preguntar(dueno, 'hola', [])).rejects.toThrow(HttpException);
    const usos = (s as any).cupos.usos.get('p:7');
    expect(usos).toBe(1);
  });

  it('sin clave configurada avisa en lugar de fallar', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { s } = armar([]);
    (s as any).cliente = null;
    await expect(s.preguntar(dueno, 'hola', [])).rejects.toThrow('todavía no está activado');
  });

  it('la descripción solo se escribe para productos de la propia empresa', async () => {
    const { s, prisma, create } = armar([{ stop_reason: 'end_turn', content: [{ type: 'text', text: ' Salsa picante  artesanal. ' }] }]);
    prisma.producto.findFirst.mockResolvedValueOnce(null);
    await expect(s.describirProducto(dueno, { productoId: 5 })).rejects.toThrow('no encontrado');
    expect(prisma.producto.findFirst.mock.calls[0][0].where).toEqual({ id: 5, empresaId: 7 });
    prisma.producto.findFirst.mockResolvedValueOnce({ nombre: 'Salsa', categoria: { nombre: 'Salsas' }, empresa: { nombre: 'Enchila' } });
    expect(await s.describirProducto(dueno, { productoId: 5 })).toEqual({ descripcion: 'Salsa picante artesanal.' });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({ model: 'claude-haiku-5-5', output_config: { effort: 'low' } });
    expect(create.mock.calls[0][0].fallbacks).toBeUndefined();
  });

  it('un producto nuevo se describe con su nombre y una categoría de la propia empresa', async () => {
    const { s, prisma, create } = armar([{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Arepa rellena.' }] }]);
    await expect(s.describirProducto(dueno, { nombre: 'ab' })).rejects.toThrow('nombre del producto');
    prisma.categoria.findFirst.mockResolvedValueOnce({ nombre: 'Arepas' });
    await s.describirProducto(dueno, { nombre: 'Arepa de choclo', categoriaId: '4' });
    expect(prisma.categoria.findFirst.mock.calls[0][0].where).toEqual({ id: 4, empresaId: 7 });
    expect(JSON.parse(create.mock.calls[0][0].messages[0].content)).toMatchObject({ producto: 'Arepa de choclo', categoria: 'Arepas', negocio: 'Enchila' });
  });
});
