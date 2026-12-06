import { TiendaService } from './tienda.service';
import { validarLineas } from './tienda-opciones.reglas';
import { ReferenciasService } from '../productos/referencias.service';
describe('Referencias dentro del producto web', () => {
  const refs = [{ id: 11, sabor: 'Mango' }, { id: 12, sabor: 'Sandía' }];
  const datos = { aceptaTerminos: true, aceptaPrivacidad: true, clave: 'pedido-referencias-123456789', nombre: 'Cliente', telefono: '3101234567', direccion: 'Centro', zona: 'Centro', metodoPago: 'EFECTIVO', totalEsperado: 2000 };
  function caso(stockActual = 2) {
    const db: any = {
      empresa: { findUnique: jest.fn().mockResolvedValue({ id: 2, activo: true, tiendaConfig: { publicada: true, pedidosHabilitados: true, sucursalId: 1, zonas: [{ nombre: 'Centro', costo: 0 }] } }) },
      pedidoWeb: { findUnique: jest.fn().mockResolvedValue(null), count: jest.fn().mockResolvedValue(0), create: jest.fn(({data}) => Promise.resolve({id:'pedido',...data})) },
      sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
      producto: { findMany: jest.fn().mockResolvedValue([{ id: 7, nombre: 'Dulce', precio: 1000, stockActual, categoria: { nombre: 'Dulces' }, codigosBarras: refs }]) },
    };
    return { db, service: new TiendaService(db, {} as any, { disponible: async () => false } as any) };
  }
  it('conserva las referencias en el pedido y comparte las existencias del producto', async () => {
    const { db, service } = caso();
    await service.solicitar('mercado', {...datos,items:refs.map(r=>({productoId:7,cantidad:1,codigoVarianteId:r.id}))});
    expect(db.pedidoWeb.create.mock.calls[0][0].data.items).toEqual([
      expect.objectContaining({productoId:7,codigoVarianteId:11,varianteSabor:'Mango',nombre:'Dulce · Mango'}),
      expect.objectContaining({productoId:7,codigoVarianteId:12,varianteSabor:'Sandía',nombre:'Dulce · Sandía'}),
    ]);
    const insuficiente=caso(1);
    await expect(insuficiente.service.solicitar('mercado',{...datos,items:refs.map(r=>({productoId:7,cantidad:1,codigoVarianteId:r.id}))})).rejects.toThrow('Existencias insuficientes');
    expect(insuficiente.db.pedidoWeb.create).not.toHaveBeenCalled();
  });
  it.each([undefined,99])('rechaza selección ausente o ajena: %s',async codigoVarianteId=>{
    const {db,service}=caso();
    await expect(service.solicitar('mercado',{...datos,items:[{productoId:7,cantidad:2,...(codigoVarianteId?{codigoVarianteId}:{})}]})).rejects.toThrow();
    expect(db.pedidoWeb.create).not.toHaveBeenCalled();
  });
  it('no acepta ID inválido ni referencia junto con presentación',()=>{
    for(const codigoVarianteId of [0,-1,1.5,'11',null]) expect(()=>validarLineas([{productoId:7,cantidad:1,codigoVarianteId}])).toThrow();
    expect(()=>validarLineas([{productoId:7,cantidad:1,codigoVarianteId:11,presentacionId:3}])).toThrow();
    expect(()=>validarLineas([{productoId:7,cantidad:1,codigoVarianteId:11},{productoId:7,cantidad:1,codigoVarianteId:11}])).toThrow();
  });
  it('publica las referencias anidadas y sus fotos sin publicar códigos de barras',async()=>{
    const {db}=caso();
    const imagenes=jest.fn().mockResolvedValue(new Map([[11,'https://example.com/mango.png']]));
    const service=new TiendaService(db,{} as any,{disponible:async()=>false} as any,undefined,undefined,undefined,{imagenes} as any);
    const catalogo=await service.catalogo('mercado');
    expect(catalogo.productos).toHaveLength(1);
    expect(catalogo.productos[0].referencias).toEqual([{...refs[0],imagen:'https://example.com/mango.png',stockActual:0},{...refs[1],imagen:null,stockActual:0}]);
    expect(catalogo.productos[0]).not.toHaveProperty('codigosBarras');
    expect(db.producto.findMany.mock.calls[0][0].select.codigosBarras).toMatchObject({where:{empresaId:2},select:{id:true,sabor:true}});
  });
});
describe('Imágenes de referencias por empresa',()=>{
  function caso(){
    const db:any={producto:{findFirst:jest.fn().mockResolvedValue({id:7})},productoCodigoBarras:{findFirst:jest.fn().mockResolvedValue({id:11}),findMany:jest.fn().mockResolvedValue([{id:11,sabor:'Mango'}])},auditoria:{create:jest.fn(),findMany:jest.fn().mockResolvedValue([])}};
    db.$transaction=(fn:any)=>fn(db);
    return {db,service:new ReferenciasService(db)};
  }
  it('guarda y quita la foto solo de una referencia perteneciente al producto y empresa',async()=>{
    const {db,service}=caso();
    await service.imagen(2,7,11,'https://example.com/mango.png',4);
    expect(db.productoCodigoBarras.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:11,productoId:7,empresaId:2,producto:{empresaId:2,activo:true}}}));
    await service.imagen(2,7,11,null,4);
    expect(db.auditoria.create).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({empresaId:2,entidadId:11,detalle:{productoId:7,imagen:null}})}));
    db.productoCodigoBarras.findFirst.mockResolvedValue(null);
    await expect(service.imagen(3,7,11,'https://example.com/ajena.png',4)).rejects.toThrow('no pertenece');
    expect(db.auditoria.create).toHaveBeenCalledTimes(2);
  });
  it('lee el último cambio y respeta la eliminación sin modificar el producto',async()=>{
    const {db,service}=caso();
    db.auditoria.findMany.mockResolvedValue([{entidadId:11,detalle:{imagen:'https://example.com/antigua.png'}},{entidadId:11,detalle:{imagen:null}}]);
    expect(await service.listar(2,7)).toEqual([{id:11,sabor:'Mango',imagen:null,cantidad:null,reservada:0,stockActual:0}]);
    expect(db.auditoria.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{empresaId:2,entidad:'IMAGEN_REFERENCIA',entidadId:{in:[11]}}}));
    expect(db.auditoria.create).not.toHaveBeenCalled();
  });
});
