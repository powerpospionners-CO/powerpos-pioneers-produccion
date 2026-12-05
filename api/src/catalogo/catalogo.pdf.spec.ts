import { construirCatalogoPDF } from './catalogo.pdf';
import { opcionesCatalogo } from './opciones-pdf';
import { CatalogoService } from './catalogo.service';
import * as pdf from './catalogo.pdf';

describe('Catálogo comercial PDF', () => {
  const empresa = {
    id: 7,
    nombre: 'Empresa de prueba',
    tiendaSlug: 'empresa-prueba',
    activo: true,
    catalogoHabilitado: true,
    catalogoFotosPublicas: false,
    tiendaConfig: { color: '#ea580c' },
  };
  it('genera portada, páginas por categoría y QR sin perder productos al cambiar columnas', async () => {
    const items = Array.from({ length: 13 }, (_, i) => ({
      id: i + 1,
      nombre: `Producto de prueba ${i + 1}`,
      categoria: i < 7 ? 'Salsas' : 'Dulces',
      presentacion: 'Paquete 250 g',
      precio: 12000,
      descripcion: 'Descripción del producto.',
    }));
    for (const columnas of [2, 3] as const) {
      const buffer = await construirCatalogoPDF(
        { ...empresa, color: '#ea580c' },
        items,
        new Map(),
        { columnas },
        new Date('2026-12-04T12:00:00Z'),
      );
      const bytes = buffer.toString('latin1');
      expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
      expect(
        (bytes.match(/\/Type \/Page\b/g) || []).length,
      ).toBeGreaterThanOrEqual(4);
      expect(
        (bytes.match(/\/Type \/Page\b/g) || []).length,
      ).toBeLessThanOrEqual(6);
      expect(bytes).toContain('/Subtype /Image');
    }
  });
  it('rechaza parámetros ambiguos en lugar de generar opciones inesperadas', () => {
    expect(
      opcionesCatalogo({ precios: '0', existencias: '1', columnas: '3' }),
    ).toEqual({ precios: false, existencias: true, columnas: 3 });
    expect(() => opcionesCatalogo({ existencias: ['1', '0'] })).toThrow();
    expect(() => opcionesCatalogo({ columnas: '50' })).toThrow();
  });
  it('solo muestra stock por coincidencia exacta única dentro de la empresa y no modifica inventario', async () => {
    const items = [
      { id: 1, nombre: 'Salsa', presentacion: '250 g' },
      { id: 2, nombre: 'Dulce' },
      { id: 3, nombre: 'Sin relación' },
    ];
    const prisma: any = {
      empresa: { findUnique: jest.fn().mockResolvedValue(empresa) },
      catalogoProducto: { findMany: jest.fn().mockResolvedValue(items) },
      producto: {
        findMany: jest.fn().mockResolvedValue([
          { nombre: 'Salsa 250 g', stockActual: 4, controlaStock: true },
          { nombre: 'Dulce', stockActual: 7, controlaStock: true },
          { nombre: 'Dulce', stockActual: 2, controlaStock: true },
        ]),
      },
    };
    const render = jest
      .spyOn(pdf, 'construirCatalogoPDF')
      .mockResolvedValue(Buffer.from('pdf'));
    try {
      await new CatalogoService(prisma).generarPDF(7, { existencias: true });
      expect(prisma.producto.findMany.mock.calls[0][0].where).toEqual({
        empresaId: 7,
        activo: true,
      });
      expect(render.mock.calls[0][1].map((i) => i.existencia)).toEqual([
        4,
        null,
        null,
      ]);
      expect(prisma.producto.update).toBeUndefined();
    } finally {
      render.mockRestore();
    }
  });
  it('el PDF público mantiene los filtros de publicación y respeta fotos ocultas', async () => {
    const prisma: any = {
      empresa: { findUnique: jest.fn().mockResolvedValue(empresa) },
      catalogoProducto: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            {
              id: 1,
              nombre: 'Producto público',
              imagen: 'https://example.invalid/foto.jpg',
            },
          ]),
      },
    };
    const render = jest
      .spyOn(pdf, 'construirCatalogoPDF')
      .mockResolvedValue(Buffer.from('pdf'));
    try {
      await new CatalogoService(prisma).generarPDFPublico('empresa-prueba');
      expect(prisma.catalogoProducto.findMany.mock.calls[0][0].where).toEqual({
        empresaId: 7,
        activo: true,
        ocultoWeb: false,
      });
      expect(render.mock.calls[0][1][0].imagen).toBeNull();
      expect(prisma.producto).toBeUndefined();
    } finally {
      render.mockRestore();
    }
  });
});
