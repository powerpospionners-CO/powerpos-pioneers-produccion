import { BadRequestException, Body, Controller, Get, Header, Inject, Injectable, Patch, Request, UseGuards } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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
@Controller('legal-plataforma')
export class LegalPlataformaController {
  constructor(private readonly legal: LegalPlataformaService, @Inject("CONTACTO_SOPORTE") private readonly contacto: ContactoSoporteService) {}
  @Get() @Header('Cache-Control', 'no-store') obtener() { return this.legal.obtener(); }
  @Get('gestion') @Header('Cache-Control', 'no-store, private') @UseGuards(JwtAuthGuard) gestion(@Request() req: any) { this.contacto.exigirSuperadmin(req.user); return this.legal.obtener(true); }
  @Patch() @UseGuards(JwtAuthGuard) guardar(@Request() req: any, @Body() body: any) { return this.legal.guardar(req.user, body); }
}
