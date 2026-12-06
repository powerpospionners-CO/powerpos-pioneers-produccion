import {
  Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, UseInterceptors,
  UploadedFile, UploadedFiles, Request, Res, Query, BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { CatalogoService } from './catalogo.service';
import { opcionesCatalogo } from './opciones-pdf';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { directorioUploads, extensionImagen, verificarImagenSubida } from '../storage/uploads';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogoService: CatalogoService) {}

  @Get()
  listar(@Request() req: any) {
    return this.catalogoService.listar(req.user.empresaId);
  }

  @Get('origenes')
  listarOrigenes(@Request() req: any) {
    return this.catalogoService.listarOrigenes(req.user.empresaId);
  }

  @Post('origenes')
  @Roles('ADMIN_EMPRESA')
  crearOrigen(@Body() body: any, @Request() req: any) {
    return this.catalogoService.crearOrigen(body.nombre, req.user.empresaId, req.user.id);
  }

  @Post()
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  crear(@Body() body: any, @Request() req: any) {
    return this.catalogoService.crear(body, req.user.empresaId);
  }

  @Post('importar')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  @UseInterceptors(FileInterceptor('archivo', {
    storage: memoryStorage(),
    fileFilter: (req, file, cb) => {
      const nombreValido = /\.(xlsx|xls)$/i.test(file.originalname);
      if (!nombreValido) {
        cb(new Error('Solo se permiten archivos Excel (.xlsx o .xls)'), false);
      } else {
        cb(null, true);
      }
    },
    limits: { fileSize: 5 * 1024 * 1024 },
  }))
  importar(@UploadedFile() file: Express.Multer.File, @Request() req: any) {
    if (!file) throw new BadRequestException('No se recibió ningún archivo');
    return this.catalogoService.importarExcel(file.buffer, req.user.empresaId);
  }

  @Post('importar-imagenes')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  @UseInterceptors(FilesInterceptor('imagenes', 200, {
    storage: diskStorage({
      destination: directorioUploads('catalogo'),
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `catalogo-${uniqueSuffix}${extensionImagen(file.mimetype)}`);
      },
    }),
    fileFilter: (req, file, cb) => {
      if (!file.mimetype.match(/\/(jpg|jpeg|png|gif|webp)$/)) {
        cb(new Error('Solo se permiten imágenes'), false);
      } else {
        cb(null, true);
      }
    },
    limits: { fileSize: 8 * 1024 * 1024 },
  }))
  async importarImagenes(@UploadedFiles() files: Express.Multer.File[], @Request() req: any) {
    if (!files?.length) throw new BadRequestException('No se recibió ninguna imagen');
    // Un archivo que no es imagen se descarta sin frenar el resto del lote.
    const validos: Express.Multer.File[] = [];
    for (const f of files) if (await verificarImagenSubida(f.path).then(() => true, () => false)) validos.push(f);
    if (!validos.length) throw new BadRequestException('Ninguno de los archivos es una imagen válida');
    return this.catalogoService.importarImagenes(validos, req.user.empresaId);
  }

  @Post('sincronizar-imagenes-productos')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  sincronizarImagenesAProductos(@Request() req: any) {
    return this.catalogoService.sincronizarImagenesAProductos(req.user.empresaId);
  }

  @Post('sincronizar-precios-productos')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  sincronizarPreciosDesdeProductos(@Request() req: any) {
    return this.catalogoService.sincronizarPreciosDesdeProductos(req.user.empresaId);
  }

  @Post('clasificar-automatico')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  clasificarAutomatico(@Request() req: any) {
    return this.catalogoService.clasificarAutomatico(req.user.empresaId);
  }

  @Post('ocultar-sin-foto')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  ocultarSinFoto(@Request() req: any) {
    return this.catalogoService.ocultarSinFoto(req.user.empresaId);
  }

  @Patch('fotos-publicas')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  actualizarFotosPublicas(@Body() body: any, @Request() req: any) {
    return this.catalogoService.actualizarFotosPublicas(req.user.empresaId, !!body.fotosPublicas);
  }

  @Get('pdf')
  async pdf(@Request() req: any, @Res() res: Response, @Query() query: Record<string,string>) {
    const buffer = await this.catalogoService.generarPDF(req.user.empresaId, opcionesCatalogo(query));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', query.vista === '1' ? 'inline; filename="catalogo.pdf"' : 'attachment; filename="catalogo.pdf"');
    res.send(buffer);
  }

  @Post(':id/imagen')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  @UseInterceptors(FileInterceptor('imagen', {
    storage: diskStorage({
      destination: directorioUploads('catalogo'),
      filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
        cb(null, `catalogo-${uniqueSuffix}${extensionImagen(file.mimetype)}`);
      },
    }),
    fileFilter: (req, file, cb) => {
      if (!file.mimetype.match(/\/(jpg|jpeg|png|gif|webp)$/)) {
        cb(new Error('Solo se permiten imágenes'), false);
      } else {
        cb(null, true);
      }
    },
    limits: { fileSize: 8 * 1024 * 1024 },
  }))
  async subirImagen(@Param('id') id: string, @UploadedFile() file: Express.Multer.File, @Request() req: any) {
    if (!file) throw new BadRequestException('No se recibió ninguna imagen');
    await verificarImagenSubida(file.path);
    const baseUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
    const imagen = `${baseUrl}/uploads/catalogo/${file.filename}`;
    await this.catalogoService.actualizarImagen(+id, req.user.empresaId, imagen);
    return { imagen };
  }

  @Patch(':id')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  actualizar(@Param('id') id: string, @Body() body: any, @Request() req: any) {
    return this.catalogoService.actualizar(+id, body, req.user.empresaId);
  }

  @Delete('eliminar-todos')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  eliminarTodos(@Request() req: any) {
    return this.catalogoService.eliminarTodos(req.user.empresaId);
  }

  @Delete(':id')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  eliminar(@Param('id') id: string, @Request() req: any) {
    return this.catalogoService.eliminar(+id, req.user.empresaId);
  }
}
