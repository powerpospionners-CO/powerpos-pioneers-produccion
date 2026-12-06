import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AceptacionesTienda, exigirAceptaciones, identidadTienda, Origen, politicasVigentesTienda } from '../tienda/aceptaciones';
import { TiendaRegistros } from '../tienda/tienda-registros';
import { tiendaConfig } from '../tienda/reglas';

function textoPublico(valor: unknown, campo: string, max: number, requerido = false): string | null {
  if (valor === undefined || valor === null || valor === '') {
    if (requerido) throw new BadRequestException(`${campo} es obligatorio`);
    return null;
  }
  if (typeof valor !== 'string' || valor.trim().length > max) {
    throw new BadRequestException(`${campo} no válido`);
  }
  return valor.trim();
}

@Injectable()
export class ClientesService {
  constructor(
    private prisma: PrismaService,
    @Optional() private registros?: TiendaRegistros,
    @Optional() private aceptaciones?: AceptacionesTienda,
  ) {}

  // La tabla de evidencias se crea desde una sesión autenticada, nunca desde el formulario público.
  private preparadas = new Set<number>();
  async prepararEvidencias(empresaId: number) {
    if (!this.registros || this.preparadas.has(empresaId)) return;
    await this.registros.preparar();
    this.preparadas.add(empresaId);
  }

  async listar(empresaId: number, busqueda?: string, incluirInactivos = false) {
    if (busqueda !== undefined && (typeof busqueda !== 'string' || busqueda.length > 150))
      throw new BadRequestException('La búsqueda debe ser un nombre, documento o teléfono de hasta 150 caracteres');
    const termino = busqueda?.trim();
    return this.prisma.cliente.findMany({
      where: {
        empresaId,
        ...(!incluirInactivos && { activo: true }),
        ...(termino && {
          OR: [
            { nombre: { contains: termino, mode: 'insensitive' } },
            { telefono: { contains: termino } },
            { documento: { contains: termino } },
          ],
        }),
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async paraDistribuidor(empresaId: number) {
    return this.prisma.cliente.findMany({
      where: { empresaId, activo: true },
      select: { id: true, nombre: true, documento: true },
      orderBy: { nombre: 'asc' },
    });
  }

  async crear(datos: any, empresaId: number) {
    return this.prisma.cliente.create({
      data: {
        empresaId,
        nombre: datos.nombre,
        documento: datos.documento || null,
        telefono: datos.telefono || null,
        email: datos.email || null,
        direccion: datos.direccion || null,
        fechaNacimiento: datos.fechaNacimiento ? new Date(datos.fechaNacimiento) : null,
      },
    });
  }

  async actualizar(id: number, datos: any, empresaId: number) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id, empresaId } });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');

    return this.prisma.cliente.update({
      where: { id, empresaId },
      data: {
        nombre: datos.nombre ?? cliente.nombre,
        documento: datos.documento !== undefined ? datos.documento : cliente.documento,
        telefono: datos.telefono !== undefined ? datos.telefono : cliente.telefono,
        email: datos.email !== undefined ? datos.email : cliente.email,
        direccion: datos.direccion !== undefined ? datos.direccion : cliente.direccion,
        fechaNacimiento: datos.fechaNacimiento !== undefined
          ? (datos.fechaNacimiento ? new Date(datos.fechaNacimiento) : null)
          : cliente.fechaNacimiento,
      },
    });
  }

  async toggleActivo(id: number, empresaId: number) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id, empresaId } });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');

    return this.prisma.cliente.update({
      where: { id, empresaId },
      data: { activo: !cliente.activo },
    });
  }

  async obtenerDetalle(id: number, empresaId: number) {
    const cliente = await this.prisma.cliente.findUnique({
      where: { id, empresaId },
      include: {
        pedidos: {
          orderBy: { creadoEn: 'desc' },
          take: 50,
          include: { detalles: { include: { producto: true } } },
        },
      },
    });

    if (!cliente) throw new NotFoundException('Cliente no encontrado');

    const totalGastado = cliente.pedidos
      .filter(p => p.estado !== 'ANULADO')
      .reduce((acc, p) => acc + Number(p.total), 0);

    const totalPedidos = cliente.pedidos.filter(p => p.estado !== 'ANULADO').length;

    return { ...cliente, totalGastado, totalPedidos };
  }

  async agregarPuntos(clienteId: number, puntos: number, empresaId: number) {
    if (!Number.isInteger(puntos) || puntos <= 0) throw new BadRequestException('Ingrese una cantidad entera positiva de puntos');
    return this.prisma.cliente.update({
      where: { id: clienteId, empresaId },
      data: { puntos: { increment: puntos } },
    });
  }

  async redimirPuntos(clienteId: number, puntos: number, empresaId: number) {
    throw new BadRequestException('Canjee los puntos desde una venta en POS para aplicar y registrar el descuento.');
  }

  private async empresaPorSlug(slug: string) {
    const empresa = await this.prisma.empresa.findUnique({
      where: { tiendaSlug: slug },
      select: { id: true, nombre: true, logo: true, activo: true, nit: true, direccion: true, telefono: true, tiendaConfig: true },
    });
    if (!empresa || !empresa.activo) throw new NotFoundException('Registro no disponible');
    return empresa;
  }

  async infoPublica(slug: string) {
    const empresa = await this.empresaPorSlug(slug);
    const t = tiendaConfig(empresa.tiendaConfig);
    const politicas = politicasVigentesTienda(t.politicas, identidadTienda(empresa, t));
    return { nombre: empresa.nombre, logo: empresa.logo, politicas: { terminos: politicas.terminos, privacidad: politicas.privacidad, base: politicas.base } };
  }

  async crearPublico(slug: string, datos: any, origen: Origen = {}) {
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new BadRequestException('Registro inválido');
    exigirAceptaciones(datos);
    const empresa = await this.empresaPorSlug(slug);
    const t = tiendaConfig(empresa.tiendaConfig);
    const politicas = politicasVigentesTienda(t.politicas, identidadTienda(empresa, t));
    const nombre = textoPublico(datos.nombre, 'El nombre', 150, true);
    const documento = textoPublico(datos.documento, 'El documento', 30);
    const telefono = textoPublico(datos.telefono, 'El teléfono', 30);
    const email = textoPublico(datos.email, 'El correo', 150);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException('El correo no es válido');
    }
    const direccion = textoPublico(datos.direccion, 'La dirección', 300);
    let fechaNacimiento: Date | null = null;
    if (datos.fechaNacimiento) {
      fechaNacimiento = new Date(datos.fechaNacimiento);
      if (Number.isNaN(fechaNacimiento.getTime())) throw new BadRequestException('Fecha de nacimiento no válida');
    }
    // Sin evidencia de la autorización no se guardan los datos.
    if (!this.aceptaciones) throw new ServiceUnavailableException('El registro no está disponible');
    try {
      await this.aceptaciones.guardarTextos(empresa.id, politicas);
    } catch (e: any) {
      if (e?.status === 503) throw new ServiceUnavailableException('El registro todavía no está activo. Pide a la empresa que abra su módulo de clientes e inténtalo de nuevo.');
      throw e;
    }
    try {
      const aceptaciones = this.aceptaciones;
      const cliente = await this.prisma.$transaction(async (tx) => {
        const c = await tx.cliente.create({
          data: { empresaId: empresa.id, nombre, documento, telefono, email, direccion, fechaNacimiento },
        });
        await aceptaciones.registrar(empresa.id, { formulario: 'registro-qr', referenciaTipo: 'CLIENTE', referenciaId: String(c.id), politicas, origen }, tx);
        return c;
      });
      return { id: cliente.id, nombre: cliente.nombre };
    } catch (e: any) {
      if (e.code === 'P2002') throw new ConflictException('Ya existe un registro con ese documento');
      throw e;
    }
  }
}
