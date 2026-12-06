import { TiendaService } from './tienda.service';
import { tiendaConfig } from './reglas';

describe('Título y descripción para buscadores', () => {
  function servicio() {
    const empresa = { id: 2, tiendaSlug: 'empresa', logo: null, tiendaConfig: {}, fidelizacionConfig: {} };
    const db: any = { empresa: { findUnique: jest.fn().mockResolvedValue(empresa), update: jest.fn().mockResolvedValue(empresa) }, categoria: { count: jest.fn().mockResolvedValue(0) }, producto: { count: jest.fn().mockResolvedValue(0) }, $queryRaw: jest.fn() };
    db.$transaction = async (fn: any) => fn(db);
    return { db, service: new TiendaService(db, {} as any, {} as any) };
  }
  it('guarda el título y la descripción que escribe la empresa', async () => {
    const { db, service } = servicio();
    await service.configurar(2, { tienda: { seoTitulo: 'Productos mexicanos en La Dorada | Chila', seoDescripcion: 'Salsas, dulces y chiles importados.' } });
    expect(db.empresa.update.mock.calls[0][0].data.tiendaConfig).toMatchObject({ seoTitulo: 'Productos mexicanos en La Dorada | Chila', seoDescripcion: 'Salsas, dulces y chiles importados.' });
  });
  it.each([{ seoTitulo: 'x'.repeat(71) }, { seoDescripcion: 'x'.repeat(161) }, { seoTitulo: 5 }])('rechaza textos demasiado largos o inválidos', async (tienda) => {
    const { db, service } = servicio();
    await expect(service.configurar(2, { tienda })).rejects.toThrow();
    expect(db.empresa.update).not.toHaveBeenCalled();
  });
  it('las empresas existentes quedan con el título automático', () => {
    expect(tiendaConfig({})).toMatchObject({ seoTitulo: '', seoDescripcion: '' });
  });
});
