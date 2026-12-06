import { BadRequestException, Body, Controller, Get, Header, Inject, Injectable, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { exigirAceptaciones, origenDe, type Origen } from '../tienda/aceptaciones';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { ContactoSoporteService } from './contacto-soporte';
// Textos e identidad del operador: no se heredan ni se publican datos laborales o de las tiendas.
const CLAVE = { empresaId: 0, sucursalId: 0, clave: 'legal-plataforma' };
const campos = ['responsable', 'identificacion', 'direccion', 'correo', 'telefono', 'privacidad', 'terminos', 'reembolsos', 'cookies', 'encargo'] as const;
const documentos = new Set<string>(['privacidad', 'terminos', 'reembolsos', 'cookies', 'encargo']);
export function validarLegal(body: any) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Configuración inválida');
  const r: Record<string, any> = {};
  for (const k of campos) {
    if (typeof body[k] !== 'string' || body[k].length > (documentos.has(k) ? 16000 : 300)) throw new BadRequestException(`Revise ${k}`);
    r[k] = body[k].trim();
  }
  if (r.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.correo)) throw new BadRequestException('Correo inválido');
  r.publicado = body.publicado === true;
  r.revisado = body.revisado === true;
  if (r.publicado && (!r.revisado || campos.some(k => !r[k]))) throw new BadRequestException('Complete la identidad del operador, los cinco documentos y su revisión antes de publicar');
  return r;
}
@Injectable()
export class LegalPlataformaService {
  constructor(private readonly prisma: PrismaService, @Inject("CONTACTO_SOPORTE") private readonly contacto: ContactoSoporteService) {}
  async obtener(privado = false) {
    let datos: any = null;
    try { datos = (await (this.prisma.control || this.prisma as any).ajusteRegistro.findUnique({ where: { empresaId_sucursalId_clave: CLAVE } }))?.datos; }
    catch (e) { if (e?.code !== 'P2021') throw e; }
    if (!privado && !datos?.publicado) return { publicado: false };
    return datos || { publicado: false };
  }
  async guardar(actor: any, body: any) {
    this.contacto.exigirSuperadmin(actor);
    const datos = { ...validarLegal(body), actualizadoEn: new Date().toISOString() };
    await this.contacto.preparar();
    const db: any = this.prisma.control || this.prisma;
    await db.ajusteRegistro.upsert({ where: { empresaId_sucursalId_clave: CLAVE }, create: { id: randomUUID(), ...CLAVE, datos, usuarioId: actor.id }, update: { datos, usuarioId: actor.id } });
    return datos;
  }
}
const huella = (t: unknown) => createHash('sha256').update(String(t ?? ''), 'utf8').digest('hex');
// Versión de los documentos que aceptan los usuarios del panel: cambia si cambia cualquiera de ellos o la identidad.
export function versionLegal(d: any) {
  return huella(JSON.stringify(['responsable', 'identificacion', 'direccion', 'correo', 'telefono', 'terminos', 'privacidad', 'encargo'].map((k) => d?.[k] ?? '')));
}
// El superadministrador publica los documentos y la ficha de soporte (id 0) es de solo lectura: no aceptan por la empresa.
const exento = (u: any) => !u || u.rol === 'SUPERADMIN' || u.id === 0 || !Number.isSafeInteger(u.id);
const claveAceptacion = (usuarioId: number, version: string) => `acepta-legal:${usuarioId}:${version.slice(0, 32)}`;

@Injectable()
export class AceptacionPlataformaService {
  constructor(private readonly prisma: PrismaService, private readonly legal: LegalPlataformaService, @Inject("CONTACTO_SOPORTE") private readonly contacto: ContactoSoporteService) {}
  private db(): any { return (this.prisma as any).control || this.prisma; }
  async estado(usuario: any) {
    const d: any = await this.legal.obtener();
    if (!d?.publicado || exento(usuario)) return { requerida: false };
    const version = versionLegal(d);
    let previa: any = null;
    try { previa = await this.db().ajusteRegistro.findUnique({ where: { empresaId_sucursalId_clave: { empresaId: usuario.empresaId || 0, sucursalId: 0, clave: claveAceptacion(usuario.id, version) } } }); }
    catch (e) { if (e?.code !== 'P2021') throw e; }
    return previa ? { requerida: false, version, aceptadoEn: previa.datos?.aceptadoEn } : { requerida: true, version, responsable: d.responsable, actualizadoEn: d.actualizadoEn };
  }
  async aceptar(usuario: any, body: any, origen: Origen) {
    exigirAceptaciones(body);
    if (exento(usuario)) throw new BadRequestException('Esta cuenta no requiere aceptar los documentos de la plataforma');
    const d: any = await this.legal.obtener();
    if (!d?.publicado) throw new BadRequestException('Los documentos todavía no están publicados');
    const version = versionLegal(d);
    if (body?.version !== version) throw new BadRequestException('Los documentos cambiaron mientras los leías. Actualiza la página y revísalos de nuevo.');
    await this.contacto.preparar();
    const db = this.db();
    // Copia del texto aceptado, una vez por versión, para probar qué decía al aceptar.
    const copia = { empresaId: 0, sucursalId: 0, clave: `legal-version:${version.slice(0, 32)}` };
    if (!(await db.ajusteRegistro.findUnique({ where: { empresaId_sucursalId_clave: copia } })))
      await db.ajusteRegistro.create({ data: { id: randomUUID(), ...copia, datos: { version, documento: d, guardadoEn: new Date().toISOString() }, usuarioId: usuario.id } }).catch((e: any) => { if (e?.code !== 'P2002') throw e; });
    const datos = {
      usuarioId: usuario.id, rol: usuario.rol, empresaId: usuario.empresaId ?? null, sucursalId: usuario.sucursalId ?? null,
      aceptadoEn: new Date().toISOString(), ip: origen.ip, userAgent: origen.userAgent, version, formulario: 'panel-v1',
      terminos: { aceptado: true, huella: huella(d.terminos) }, privacidad: { aceptado: true, huella: huella(d.privacidad) }, encargo: { huella: huella(d.encargo) },
    };
    const clave = { empresaId: usuario.empresaId || 0, sucursalId: 0, clave: claveAceptacion(usuario.id, version) };
    try { await db.ajusteRegistro.create({ data: { id: randomUUID(), ...clave, datos, usuarioId: usuario.id } }); }
    catch (e) { if (e?.code !== 'P2002') throw e; }
    return { requerida: false, version, aceptadoEn: datos.aceptadoEn };
  }
}

@Controller('legal-plataforma')
export class LegalPlataformaController {
  constructor(private readonly legal: LegalPlataformaService, @Inject("CONTACTO_SOPORTE") private readonly contacto: ContactoSoporteService) {}
  @Get() @Header('Cache-Control', 'no-store') obtener() { return this.legal.obtener(); }
  @Get('gestion') @Header('Cache-Control', 'no-store, private') @UseGuards(JwtAuthGuard) gestion(@Request() req: any) { this.contacto.exigirSuperadmin(req.user); return this.legal.obtener(true); }
  @Patch() @UseGuards(JwtAuthGuard) guardar(@Request() req: any, @Body() body: any) { return this.legal.guardar(req.user, body); }
}

@Controller('legal-plataforma/aceptacion')
export class AceptacionPlataformaController {
  constructor(private readonly aceptacion: AceptacionPlataformaService) {}
  @Get() @Header('Cache-Control', 'no-store, private') @UseGuards(JwtAuthGuard) estado(@Request() req: any) { return this.aceptacion.estado(req.user); }
  @Post() @UseGuards(JwtAuthGuard) aceptar(@Request() req: any, @Body() body: any) { return this.aceptacion.aceptar(req.user, body, origenDe(req)); }
}
