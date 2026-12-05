const sharp: typeof import('sharp').default = require('sharp');
import { prepararFoto, FotoPerfilService } from './foto-perfil';
describe('Fotos privadas de perfil', () => {
  const a = { id: 2, rol: 'ADMIN_EMPRESA', empresaId: 7, sucursalId: 9 };
  it('normaliza una imagen real, recorta a 256 y rechaza SVG, basura y exceso de tamaño', async () => {
    const original = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#ff6600' } }).png().toBuffer();
    const foto = await prepararFoto(original);
    expect(foto).toMatch(/^data:image\/webp;base64,/);
    const meta = await sharp(Buffer.from(foto.split(',')[1], 'base64')).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([256, 256, 'webp']);
    expect(meta.exif).toBeUndefined();
    for (const dato of [undefined, Buffer.from('no es una foto'), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.alloc(5 * 1024 * 1024 + 1)]) await expect(prepararFoto(dato)).rejects.toThrow();
  });
  it('impide acceder a cuentas ajenas, a superadmin y desde soporte', async () => {
    const db = { usuario: { findFirst: jest.fn().mockResolvedValue(null) }, seguridadRegistro: { upsert: jest.fn() } };
    const seguridad = { base: jest.fn().mockResolvedValue(db) };
    const s = new FotoPerfilService(seguridad as any);
    await expect(s.leer(a, 5)).rejects.toThrow('Usuario no encontrado');
    expect(db.usuario.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 5, empresaId: 7 } }));
    seguridad.base.mockClear();
    for (const actor of [{...a,rol:'CAJERO'},{...a,rol:'SUPERADMIN',empresaId:null},{...a,soporte:true},{...a,permisosUsuario:{configuracion:false}}]) await expect(s.guardar(actor,5,Buffer.from('x'))).rejects.toThrow();
    expect(seguridad.base).not.toHaveBeenCalled();
    expect(db.seguridadRegistro.upsert).not.toHaveBeenCalled();
  });
  it('el superadmin consulta su propia foto en la base de su identidad, sin empresa', async () => {
    const db = { usuario: { findFirst: jest.fn().mockResolvedValue({id:1,rol:'SUPERADMIN'}) }, seguridadRegistro: { findUnique: jest.fn().mockResolvedValue({estado:'ACTIVO',datos:{foto:'data:image/webp;base64,AA=='}}) } };
    const s = new FotoPerfilService({base:jest.fn().mockResolvedValue(db)} as any);
    expect(await s.leer({id:1,rol:'SUPERADMIN',empresaId:null,sucursalId:null})).toEqual({foto:'data:image/webp;base64,AA=='});
    expect(db.usuario.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:1,rol:'SUPERADMIN'}}));
  });
});
