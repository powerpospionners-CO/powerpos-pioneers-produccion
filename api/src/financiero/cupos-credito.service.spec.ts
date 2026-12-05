import { CUPO_LIBRE, validarCupo, validarCupoEnTransaccion, CuposCreditoService } from './cupos-credito.service';
describe('Cupo de crédito por cliente', () => {
  it('valida saldo final con abono y plazo, sin bloquear límites no configurados', () => {
    expect(() => validarCupo(CUPO_LIBRE, 900000, 1, 400)).not.toThrow();
    const c = { ...CUPO_LIBRE, configurado: true, cupo: 15000, plazoDias: 8 };
    expect(() => validarCupo(c, 5000, 10000, 8)).not.toThrow();
    expect(() => validarCupo(c, 5000, 10000.01, 8)).toThrow('cupo');
    expect(() => validarCupo(c, 0, 100, 9)).toThrow('plazo');
    expect(() => validarCupo({ ...c, bloqueado: true }, 0, 1, 1)).toThrow('suspendidas');
  });
  it('bloquea el cliente y usa lectura bloqueante de su cartera actual en la transacción', async () => {
    const db = { $queryRaw: jest.fn().mockResolvedValueOnce([{ id: 4 }]).mockResolvedValueOnce([{ id: 8 }]).mockResolvedValueOnce([{ id: 9, saldo: '5000' }]), ajusteRegistro: { findUnique: jest.fn().mockResolvedValue({ datos: { ...CUPO_LIBRE, cupo: 15000 } }) } };
    await expect(validarCupoEnTransaccion(db, 2, 3, 4, 10001, 0)).rejects.toThrow('cupo');
    expect(db.$queryRaw.mock.calls[0].slice(1)).toEqual([4, 2]);
    expect(db.$queryRaw.mock.calls[1][0].join('')).toContain('FOR UPDATE');
    expect(db.$queryRaw.mock.calls[1].slice(1)).toEqual([2, 4]);
    expect((db.$queryRaw.mock.calls[2][0] as any).values).toEqual([2, 8]);
    expect(db.ajusteRegistro.findUnique).toHaveBeenCalledWith({ where: { empresaId_sucursalId_clave: { empresaId: 2, sucursalId: 3, clave: 'CREDITO_CLIENTE:4' } } });
  });
  it('rechaza configurar un cliente ajeno antes de escribir ajustes', async () => {
    const db = { cliente: { findFirst: jest.fn().mockResolvedValue(null) } };
    const ajustes = { guardar: jest.fn() };
    await expect(new CuposCreditoService(db as any, ajustes as any).leer({ empresaId: 7, sucursalId: 2 }, 3)).rejects.toThrow('Cliente no encontrado');
    expect(db.cliente.findFirst).toHaveBeenCalledWith({ where: { id: 3, empresaId: 7 } });
    expect(ajustes.guardar).not.toHaveBeenCalled();
  });
});
