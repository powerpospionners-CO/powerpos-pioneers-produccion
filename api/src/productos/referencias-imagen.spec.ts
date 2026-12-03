import * as sharpModule from 'sharp';
const sharp = sharpModule as unknown as typeof sharpModule.default;
import { mkdtemp, writeFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProductosController } from './productos.controller';
describe('Carga de fotos dentro de una referencia',()=>{
  let carpeta:string;
  beforeEach(async()=>{carpeta=await mkdtemp(join(tmpdir(),'referencia-foto-'));});
  afterEach(async()=>{await rm(carpeta,{recursive:true,force:true});});
  it('rechaza un archivo que simula ser imagen y elimina la carga fallida',async()=>{
    const path=join(carpeta,'invalida.png'); await writeFile(path,'no es una imagen');
    const referencias:any={imagen:jest.fn()};
    const controller=new ProductosController({} as any,{} as any,referencias);
    await expect(controller.subirImagen('7',{path,filename:'invalida.png'} as any,{user:{id:4,empresaId:2}},'11')).rejects.toThrow('imagen no es válida');
    expect(referencias.imagen).not.toHaveBeenCalled();
    await expect(access(path)).rejects.toThrow();
  });
  it('vincula una imagen válida únicamente a la referencia indicada y conserva la imagen principal',async()=>{
    const path=join(carpeta,'foto.png');
    await sharp({create:{width:8,height:8,channels:3,background:'#ff6600'}}).png().toFile(path);
    const referencias:any={imagen:jest.fn().mockResolvedValue({imagen:'ok'})};
    const productos:any={actualizarImagen:jest.fn()};
    const controller=new ProductosController(productos,{} as any,referencias);
    await expect(controller.subirImagen('7',{path,filename:'foto.png'} as any,{user:{id:4,empresaId:2}},'11')).resolves.toEqual({imagen:'ok'});
    expect(referencias.imagen).toHaveBeenCalledWith(2,7,11,expect.stringContaining('/uploads/productos/foto.png'),4);
    expect(productos.actualizarImagen).not.toHaveBeenCalled();
  });
});
