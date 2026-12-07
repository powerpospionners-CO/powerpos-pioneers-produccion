import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { leerTicket } from '../impresion/ticket-config';
import { TiendaRegistros } from './tienda-registros';

export type Opinion = { estrellas: number; comentario: string; contacto: string };

const limpio = (v: unknown, max: number) => String(v ?? '').replace(/\r/g, '').replace(/[\t ]+/g, ' ').trim().slice(0, max);

/** Valida lo que envía el cliente desde el QR del recibo. */
export function validarOpinion(body: any): Opinion {
  if (body && typeof body.sitio === 'string' && body.sitio.trim()) throw new BadRequestException('No fue posible procesar la solicitud');
  const estrellas = Number(body?.estrellas);
  if (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) throw new BadRequestException('Elige de 1 a 5 estrellas');
  return { estrellas, comentario: limpio(body?.comentario, 600), contacto: limpio(body?.contacto, 120) };
}

/** Promedio y cantidad por estrella; el promedio con un decimal. */
export function resumirOpiniones(lista: { estrellas: number }[]) {
  const porEstrella = [0, 0, 0, 0, 0];
  for (const o of lista) porEstrella[o.estrellas - 1]++;
  const total = lista.length;
  const promedio = total ? Math.round((lista.reduce((s, o) => s + o.estrellas, 0) / total) * 10) / 10 : null;
  return { total, promedio, porEstrella };
}

@Injectable()
export class OpinionesService {
  constructor(private readonly prisma: PrismaService, private readonly registros: TiendaRegistros) {}

  // El QR de opinión funciona aunque la tienda en línea no esté publicada.
  private async empresa(slug: string) {
    const e = await this.prisma.empresa.findUnique({ where: { tiendaSlug: slug }, select: { id: true, nombre: true, activo: true, tiendaConfig: true } });
    const ticket = e ? leerTicket(e.tiendaConfig, e.id) : null;
    if (!e?.activo || ticket?.qr !== 'opinion') throw new NotFoundException('Página no disponible');
    return { e, ticket: ticket! };
  }

  async publica(slug: string) {
    const { e, ticket } = await this.empresa(slug);
    return { nombre: e.nombre, resenaGoogle: ticket.resenaGoogle || null };
  }

  async opinar(slug: string, body: any) {
    const { e, ticket } = await this.empresa(slug);
    const opinion = validarOpinion(body);
    await this.registros.crear(e.id, 'OPINION', randomUUID(), { ...opinion, fecha: new Date().toISOString() });
    // A todos se les ofrece la reseña pública: Google no permite pedirla solo a quien está contento.
    return { ok: true, resenaGoogle: ticket.resenaGoogle || null };
  }

  async listar(empresaId: number) {
    await this.registros.preparar();
    const filas = await this.registros.listar(empresaId, 'OPINION', {}, 300);
    const opiniones = filas.map((r) => ({ id: r.id, creadoEn: r.creadoEn, ...(this.registros.abrir<Opinion>(r)) }))
      .filter((o) => Number.isInteger(o.estrellas) && o.estrellas >= 1 && o.estrellas <= 5);
    const hace30 = Date.now() - 30 * 86400000;
    return {
      resumen: resumirOpiniones(opiniones),
      ultimos30: resumirOpiniones(opiniones.filter((o) => new Date(o.creadoEn).getTime() >= hace30)),
      opiniones,
    };
  }
}
