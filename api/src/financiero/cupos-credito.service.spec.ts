import { CUPO_LIBRE, validarCupo, validarCupoEnTransaccion, CuposCreditoService } from './cupos-credito.service';
describe('Cupo de crédito por cliente', () => {
  it('convierte el conflicto de lectura de MariaDB en un rechazo recuperable y no oculta otros errores', async () => {
    const db = { $queryRaw: jest.fn().mockRejectedValue({ code: 'P2010', meta: { code: '1020' } }) };
    await expect(validarCupoEnTransaccion(db,2,3,4,1,0)).rejects.toMatchObject({status:409});
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    const error = { code: 'P2010', meta: { code: '42703' } };
    db.$queryRaw.mockRejectedValue(error);
    await expect(validarCupoEnTransaccion(db,2,3,4,1,0)).rejects.toBe(error);
  });
  it('valida saldo final con abono y plazo, sin bloquear límites no configurados', () => {
    expect(() => validarCupo(CUPO_LIBRE, 900000, 1, 400)).not.toThrow();
    const c = { ...CUPO_LIBRE, configurado: true, cupo: 15000, plazoDias: 8 };
    expect(() => validarCupo(c, 5000, 10000, 8)).not.toThrow();
    expect(() => validarCupo(c, 5000, 10000.01, 8)).toThrow('cupo');
    expect(() => validarCupo(c, 0, 100, 9)).toThrow('plazo');
    expect(() => validarCupo({ ...c, bloqueado: true }, 0, 1, 1)).toThrow('suspendidas');
  });
  it('bloquea el cliente y usa lectura bloqueante de su cartera actual en la transacción', async () => {
    const db = { $queryRaw: jest.fn().mockResolvedValueOnce([{ id: 4 }]).mockResolvedValueOnce([{ datos: JSON.stringify({ ...CUPO_LIBRE, cupo: 15000 }) }]).mockResolvedValueOnce([{ id: 8 }]).mockResolvedValueOnce([{ id: 9, saldo: '5000' }]) };
    await expect(validarCupoEnTransaccion(db, 2, 3, 4, 10001, 0)).rejects.toThrow('cupo');
    expect(db.$queryRaw.mock.calls[0].slice(1)).toEqual([4, 2]);
    expect(db.$queryRaw.mock.calls[1][0].join('')).toContain('FOR UPDATE');
    expect(db.$queryRaw.mock.calls[1].slice(1)).toEqual([2, 3, 'CREDITO_CLIENTE:4']);
    expect(db.$queryRaw.mock.calls[2].slice(1)).toEqual([4]);
    expect((db.$queryRaw.mock.calls[3][0] as any).values).toEqual([2, 8]);
  });
  it('rechaza configurar un cliente ajeno antes de escribir ajustes', async () => {
    const db = { cliente: { findFirst: jest.fn().mockResolvedValue(null) } };
    const ajustes = { guardar: jest.fn() };
    await expect(new CuposCreditoService(db as any, ajustes as any).leer({ empresaId: 7, sucursalId: 2 }, 3)).rejects.toThrow('Cliente no encontrado');
    expect(db.cliente.findFirst).toHaveBeenCalledWith({ where: { id: 3, empresaId: 7 } });
    expect(ajustes.guardar).not.toHaveBeenCalled();
  });
});
