import { BadRequestException, Controller, Delete, ForbiddenException, Get, Header, Injectable, NotFoundException, Param, Post, Request, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
const sharp: typeof import('sharp').default = require('sharp');
import { JwtAuthGuard } from './jwt-auth.guard';
import { SeguridadCuentaService } from './seguridad-cuenta.service';
import { permisoIndividual } from './permisos';

type Actor = { id: number; rol: string; empresaId: number | null; sucursalId: number | null; soporte?: boolean; permisosUsuario?: unknown };
export async function prepararFoto(buffer?: Buffer) {
  if (!buffer?.length || buffer.length > 5 * 1024 * 1024) throw new BadRequestException('Selecciona una imagen JPG, PNG o WebP de hasta 5 MB');
  try {
    const imagen = sharp(buffer, { limitInputPixels: 16000000, animated: false });
    const meta = await imagen.metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format || '') || (meta.pages || 1) > 1) throw Error();
    const foto = await imagen.rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 85 }).toBuffer();
    return `data:image/webp;base64,${foto.toString('base64')}`;
  } catch { throw new BadRequestException('La imagen no es válida. Usa una foto JPG, PNG o WebP, de hasta 16 megapíxeles.'); }
}
@Injectable()
export class FotoPerfilService {
  constructor(private readonly seguridad: SeguridadCuentaService) {}
  private async destino(a: Actor, id: number) {
    if (!Number.isSafeInteger(a.id) || a.id < 1 || a.soporte || !Number.isSafeInteger(id) || id < 1) throw new ForbiddenException('Selecciona una cuenta válida');
    if (id !== a.id && (a.rol !== 'ADMIN_EMPRESA' || !a.empresaId)) throw new ForbiddenException('Solo el administrador puede cambiar fotos de su empresa');
    if (id !== a.id && !permisoIndividual(a.permisosUsuario, 'configuracion', true)) throw new ForbiddenException('No tienes permiso para administrar fotos de usuarios');
    const db = await this.seguridad.base(a);
    const usuario = await db.usuario.findFirst({ where: { id, ...(a.rol === 'SUPERADMIN' && id === a.id ? { rol: 'SUPERADMIN' } : { empresaId: a.empresaId }) }, select: { id: true, rol: true } });
    if (!usuario || (id !== a.id && usuario.rol === 'SUPERADMIN')) throw new NotFoundException('Usuario no encontrado');
    return db;
  }
  async leer(a: Actor, id = a.id) {
    const db = await this.destino(a, id);
    try {
      const r = await db.seguridadRegistro.findUnique({ where: { usuarioId_tipo_clave: { usuarioId: id, tipo: 'PERFIL', clave: 'foto' } } });
      return { foto: r?.estado === 'ACTIVO' ? r.datos?.foto || null : null };
    } catch (e: any) { if (e?.code === 'P2021') return { foto: null }; throw e; }
  }
  async guardar(a: Actor, id: number, archivo?: Buffer) {
    const db = await this.destino(a, id);
    const foto = await prepararFoto(archivo);
    await this.seguridad.preparar(db);
    await db.seguridadRegistro.upsert({ where: { usuarioId_tipo_clave: { usuarioId: id, tipo: 'PERFIL', clave: 'foto' } }, create: { id: randomUUID(), usuarioId: id, tipo: 'PERFIL', clave: 'foto', estado: 'ACTIVO', datos: { foto, actualizadoPor: a.id } }, update: { estado: 'ACTIVO', datos: { foto, actualizadoPor: a.id } } });
    return { foto };
  }
  async quitar(a: Actor, id: number) {
    const db = await this.destino(a, id);
    await this.seguridad.preparar(db);
    await db.seguridadRegistro.updateMany({ where: { usuarioId: id, tipo: 'PERFIL', clave: 'foto' }, data: { estado: 'INACTIVO', datos: { actualizadoPor: a.id } } });
    return { foto: null };
  }
}
@Controller('auth/foto-perfil')
@UseGuards(JwtAuthGuard)
export class FotoPerfilController {
  constructor(private readonly fotos: FotoPerfilService) {}
  @Get() @Header('Cache-Control', 'no-store, private') leer(@Request() r: any) { return this.fotos.leer(r.user); }
  @Get('usuarios/:id') @Header('Cache-Control', 'no-store, private') leerUsuario(@Request() r: any, @Param('id') id: string) { return this.fotos.leer(r.user, Number(id)); }
  @Post() @Header('Cache-Control', 'no-store, private') @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } })) guardar(@Request() r: any, @UploadedFile() f?: Express.Multer.File) { return this.fotos.guardar(r.user, r.user.id, f?.buffer); }
  @Post('usuarios/:id') @Header('Cache-Control', 'no-store, private') @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 } })) guardarUsuario(@Request() r: any, @Param('id') id: string, @UploadedFile() f?: Express.Multer.File) { return this.fotos.guardar(r.user, Number(id), f?.buffer); }
  @Delete() @Header('Cache-Control', 'no-store, private') quitar(@Request() r: any) { return this.fotos.quitar(r.user, r.user.id); }
  @Delete('usuarios/:id') @Header('Cache-Control', 'no-store, private') quitarUsuario(@Request() r: any, @Param('id') id: string) { return this.fotos.quitar(r.user, Number(id)); }
}
