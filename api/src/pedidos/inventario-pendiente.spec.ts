import { PedidosService } from './pedidos.service';

describe('Configuración de inventario pendiente', () => {
  const crear = () => {
    const prisma: any = { sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 8 }) } };
    const ajustes: any = { leer: jest.fn().mockResolvedValue({ activo: false }), guardar: jest.fn().mockResolvedValue({ activo: true }) };
    return { prisma, ajustes, service: new PedidosService(prisma, {} as any, {} as any, undefined, undefined, ajustes) };
  };
  it('guarda solamente la empresa y sede de la sesión y conserva el usuario responsable', async () => {
    const { service, prisma, ajustes } = crear();
    await service.configurarInventarioPendiente(4, 8, true, 20);
    expect(prisma.sucursal.findFirst).toHaveBeenCalledWith({ where: { id: 8, empresaId: 4, activo: true }, select: { id: true } });
    expect(ajustes.guardar).toHaveBeenCalledWith(4, 8, 'venta-stock-pendiente', { activo: true }, 20);
  });
  it('rechaza una sede ajena sin guardar', async () => {
    const { service, prisma, ajustes } = crear(); prisma.sucursal.findFirst.mockResolvedValue(null);
    await expect(service.configurarInventarioPendiente(4, 8, true, 20)).rejects.toThrow('no pertenece');
    expect(ajustes.guardar).not.toHaveBeenCalled();
  });
  it.each(['true', 1, null])('rechaza una activación inválida: %p', async activo => {
    const { service, ajustes } = crear();
    await expect(service.configurarInventarioPendiente(4, 8, activo, 20)).rejects.toThrow();
    expect(ajustes.guardar).not.toHaveBeenCalled();
  });
  it('no interpreta datos corruptos como autorización de venta', async () => {
    const { service, ajustes } = crear(); ajustes.leer.mockResolvedValue({ activo: 'true' });
    expect(await service.inventarioPendiente(4, 8)).toEqual({ activo: false });
  });
});
