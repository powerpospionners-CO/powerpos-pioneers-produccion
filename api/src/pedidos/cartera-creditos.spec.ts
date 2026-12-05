import { listarCreditos, resumenCreditos } from './cartera-creditos';
describe('Cartera única de créditos',()=>{
  it('resume todos los saldos vigentes de la empresa en un corte coherente, sin paginación',async()=>{
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T04:30:00Z'));
    try {
      const aggregate=jest.fn().mockResolvedValueOnce({_sum:{saldo:'90000'},_count:{_all:3}}).mockResolvedValueOnce({_sum:{saldo:'70000'},_count:{_all:1}}).mockResolvedValueOnce({_sum:{saldo:null},_count:{_all:0}});
      const transaction=jest.fn(async (f: any, _options: any)=>f({cuentaAdministrativa:{aggregate}}));
      const r=await resumenCreditos({$transaction:transaction},7);
      expect(r).toEqual({fecha:'2026-12-04',cantidad:3,saldo:90000,vencidos:1,saldoVencido:70000,vencenHoy:0,saldoVenceHoy:0});
      for(const [args] of aggregate.mock.calls){expect(args.where).toMatchObject({empresaId:7,anulada:false,saldo:{gt:0},pedido:{metodoPago:'CREDITO',estado:{not:'ANULADO'},devueltoTotal:false}});expect(args).not.toHaveProperty('take');}
      expect(aggregate.mock.calls[1][0].where.vencimiento.lt.toISOString()).toBe('2026-12-04T05:00:00.000Z');
      expect(transaction.mock.calls[0][1]).toEqual({isolationLevel:'RepeatableRead'});
    } finally {jest.useRealTimers();}
  });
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
