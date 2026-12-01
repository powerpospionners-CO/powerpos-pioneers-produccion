import { listarCreditos } from './cartera-creditos';
describe('Cartera única de créditos',()=>{
  it('consulta solo cartera pendiente de la empresa y pagina sin crear movimientos',()=>{
    const db={cuentaAdministrativa:{findMany:jest.fn()}};listarCreditos(db,{empresaId:2,rol:'ADMIN_EMPRESA'},1);
    expect(db.cuentaAdministrativa.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({empresaId:2,tipo:'COBRAR',categoria:'VENTA',anulada:false,saldo:{gt:0}}),take:200,skip:200}));
  });
  it('restringe la caja a su sede',()=>{
    const db={cuentaAdministrativa:{findMany:jest.fn()}};listarCreditos(db,{empresaId:2,rol:'CAJERO',sucursalId:3});
    expect(db.cuentaAdministrativa.findMany.mock.calls[0][0].where.sucursalId).toBe(3);
  });
  it.each([-1,1.5,NaN,10001])('rechaza pagina inválida %s',async p=>await expect(listarCreditos({}, {empresaId:2,rol:'ADMIN_EMPRESA'},p)).rejects.toThrow());
});
