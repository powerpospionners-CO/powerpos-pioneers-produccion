import { RecetasService, validarFicha } from './recetas.service';

const admin = { id: 1, nombre: 'Admin', rol: 'ADMIN_EMPRESA', empresaId: 4, sucursalId: 2 };
const cocina = { id: 9, nombre: 'Chef', rol: 'COCINERO', empresaId: 4, sucursalId: 2 };

describe('Fichas de recetas para cocina', () => {
  const guardadas = new Map<string, any>();
  const ajustes: any = {
    leer: jest.fn(async (_e: number, _s: number, c: string, d: any) => ({ ...d, ...(guardadas.get(c) ?? {}) })),
    guardar: jest.fn(async (_e: number, _s: number, c: string, d: any) => { guardadas.set(c, d); return d; }),
  };
  const prisma: any = {
    producto: {
      findMany: jest.fn(async () => [
        { id: 1, nombre: 'Hamburguesa', imagen: null, categoria: { nombre: 'Platos' }, _count: { ingredientes: 2, preparaciones: 1 } },
        { id: 2, nombre: 'Gaseosa', imagen: null, categoria: { nombre: 'Bebidas' }, _count: { ingredientes: 0, preparaciones: 0 } },
      ]),
      findFirst: jest.fn(async ({ where }: any) => (where.id === 1 ? {
        id: 1, nombre: 'Hamburguesa', imagen: '/img/h.png', descripcion: null, categoria: { nombre: 'Platos' },
        ingredientes: [{ cantidad: 30, ingrediente: { id: 3, nombre: 'Queso', unidad: 'g' } }, { cantidad: 150, ingrediente: { id: 7, nombre: 'Carne', unidad: 'g' } }],
        preparaciones: [{ cantidad: 1, unidad: 'porciones', preparacion: { id: 5, nombre: 'Salsa de la casa', ingredientes: [{ cantidad: 20, unidad: null, ingrediente: { nombre: 'Mayonesa', unidad: 'g' } }] } }],
      } : null)),
    },
    ajusteRegistro: { findMany: jest.fn(async () => [...guardadas].map(([clave, datos]) => ({ clave, datos }))) },
  };
  const s = new RecetasService(prisma, ajustes);

  it('valida pasos, tiempo y porciones', () => {
    expect(validarFicha({ pasos: [' Asar la carne ', '', 'Armar'], tiempoMin: '12', porciones: 1 })).toMatchObject({ pasos: ['Asar la carne', 'Armar'], tiempoMin: 12 });
    expect(() => validarFicha({ tiempoMin: 0 })).toThrow('tiempo');
    expect(() => validarFicha({ porciones: 1.5 })).toThrow('porciones');
  });

  it('muestra los gramos de la receta y solo el administrador edita los pasos', async () => {
    await expect(s.guardar(cocina, 1, { pasos: ['x'] })).rejects.toThrow('administrador o el gerente');
    await s.guardar(admin, 1, { pasos: ['Asar la carne 3 min por lado', 'Armar con queso'], tiempoMin: 12, alergenos: 'Lácteos' });
    const f = await s.detalle(cocina, 1);
    expect(f.ingredientes.map((i: any) => `${i.cantidad} ${i.unidad} ${i.nombre}`)).toEqual(['150 g Carne', '30 g Queso']);
    expect(f.preparaciones[0]).toMatchObject({ nombre: 'Salsa de la casa', ingredientes: [{ nombre: 'Mayonesa', cantidad: 20, unidad: 'g' }] });
    expect(f.ficha).toMatchObject({ pasos: ['Asar la carne 3 min por lado', 'Armar con queso'], tiempoMin: 12, alergenos: 'Lácteos', actualizadoPor: 'Admin' });
    expect(f.puedeEditar).toBe(false);
    expect((await s.listar(cocina)).map((p: any) => [p.nombre, p.pasos])).toEqual([['Hamburguesa', 2]]);
    await expect(s.listar({ ...cocina, rol: 'DOMICILIARIO' })).rejects.toThrow('No tienes acceso');
  });
});
