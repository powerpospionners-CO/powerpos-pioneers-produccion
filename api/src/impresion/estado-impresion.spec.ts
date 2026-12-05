import { EventosService } from '../eventos/eventos.service';
import { contextoSede } from '../prisma/sede-context';
describe('Estado de impresión privado', () => {
  it('solo consulta la sede autenticada y nunca selecciona el contenido del ticket', async () => {
    const db = { eventoSistema: { findMany: jest.fn().mockResolvedValue([{ id: 'uno', creadoEn: new Date(), venceEn: new Date(0), confirmacion: null }, { id: 'dos', creadoEn: new Date(), venceEn: new Date(), confirmacion: { ok: true } }]) } };
    const service = new EventosService(db as any);
    const datos = await contextoSede.run({ empresaId: 7, sucursalId: 8, cliente: db as any }, () => service.estadoImpresion(7));
    const q = db.eventoSistema.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ empresaId: 7, sucursalId: 8, canal: 'IMPRESION' });
    expect(q.select).not.toHaveProperty('datos');
    expect(datos.map(d => d.estado)).toEqual(['SIN_CONFIRMAR', 'CONFIRMADO']);
    await expect(contextoSede.run({ empresaId: 7, sucursalId: 8, cliente: db as any }, () => service.estadoImpresion(9))).rejects.toThrow('fuera de la empresa');
  });
});
