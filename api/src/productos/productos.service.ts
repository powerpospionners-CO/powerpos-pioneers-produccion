import { ExistenciasReferenciasService } from './existencias-referencias.service';
import { BadRequestException, ConflictException, Injectable, Optional, NotFoundException } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { randomUUID } from 'node:crypto';

const QUITAR_ACENTOS = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
const NORMALIZAR_ENCABEZADO = (texto: string) => QUITAR_ACENTOS(String(texto || '').toLowerCase().trim());

// Unidades de gramaje/presentación que suelen venir al final del nombre del
// producto (ej. "ACACIA DE LA INDIA ENTERO 125 G") — se usan para separar el
// peso del nombre en la lista exportada a Excel.
const UNIDADES_CANONICAS: Record<string, string> = {
  g: 'g', gr: 'g', grs: 'g', gramo: 'g', gramos: 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg',
  ml: 'ml', mililitro: 'ml', mililitros: 'ml',
  l: 'l', lt: 'l', lts: 'l', litro: 'l', litros: 'l',
  uni: 'uni', und: 'uni', unidad: 'uni', unidades: 'uni',
  oz: 'oz', lb: 'lb', libra: 'lb', libras: 'lb',
};
const PATRON_MEDIDA = new RegExp(`\\b(\\d+(?:[.,]\\d+)?)\\s*(${Object.keys(UNIDADES_CANONICAS).join('|')})\\b`, 'i');

function separarNombreYPeso(nombreCompleto: string): { nombre: string; peso: string } {
  const match = nombreCompleto.match(PATRON_MEDIDA);
  if (!match || match.index === undefined) return { nombre: nombreCompleto, peso: '' };
  const unidad = UNIDADES_CANONICAS[match[2].toLowerCase()];
  const peso = `${match[1].replace(',', '.')} ${unidad}`;
  const nombre = (nombreCompleto.slice(0, match.index) + nombreCompleto.slice(match.index + match[0].length))
    .replace(/\s+/g, ' ')
    .trim();
  return { nombre: nombre || nombreCompleto, peso };
}

const SINONIMOS_COLUMNAS: Record<string, string[]> = {
  nombre: ['nombre', 'producto', 'nombre del producto', 'articulo'],
  categoria: ['categoria', 'categoria del producto'],
  precio: ['precio', 'precio de venta', 'precio venta'],
  costo: ['costo', 'precio de costo', 'costo unitario'],
  stock: ['stock', 'cantidad', 'existencias', 'stock actual'],
  stockMinimo: ['stock minimo', 'minimo', 'stock de seguridad'],
  codigoBarras: ['codigo de barras', 'codigo barras', 'sku', 'codigo'],
  descripcion: ['descripcion', 'detalle'],
  granel: ['granel', 'venta a granel', 'vende granel', 'al granel', 'se vende al granel'],
};

const VALORES_AFIRMATIVOS = new Set(['si', 'x', 'true', '1', 'yes']);

// Unidades válidas para `unidadGranel` — precio y stockActual siempre se
// guardan en la unidad base de la familia (g o ml); kg/l son solo para que
// el admin cargue y vea el producto en la unidad que le resulte más natural.
const UNIDADES_GRANEL = new Set(['g', 'kg', 'ml', 'l']);

@Injectable()
export class ProductosService {
  constructor(
    private prisma: PrismaService,
    private notificaciones: NotificacionesService,
    @Optional() private existenciasReferencias?: ExistenciasReferenciasService,
  ) {}

  private async validarDatosComercio(datos: any, empresaId: number, productoId?: number) {
    const campos = ['stockActual', 'stockMinimo'] as const;
    for (const campo of campos) {
      if (datos[campo] !== undefined && (!Number.isInteger(datos[campo]) || datos[campo] < 0)) {
        throw new BadRequestException(`${campo} debe ser un entero no negativo`);
      }
    }
    if (datos.costo !== undefined && datos.costo !== null) {
      if (typeof datos.costo !== 'number' || !Number.isFinite(datos.costo) || datos.costo < 0) {
        throw new BadRequestException('El costo debe ser un número no negativo');
      }
    }
    if (datos.codigoBarras !== undefined) {
      datos.codigoBarras = String(datos.codigoBarras).trim() || null;
      if (datos.codigoBarras && datos.codigoBarras.length > 80) throw new BadRequestException('El código de barras es demasiado largo');
      if (datos.codigoBarras) {
        const existente = await this.prisma.producto.findFirst({
          where: { empresaId, codigoBarras: datos.codigoBarras, ...(productoId ? { id: { not: productoId } } : {}) },
          select: { id: true },
        });
        if (existente) throw new ConflictException('El código de barras ya está asignado a otro producto');
        const variante = await this.prisma.productoCodigoBarras.findFirst({
          where: { empresaId, codigoBarras: datos.codigoBarras },
          select: { id: true },
        });
        if (variante) throw new ConflictException('El código de barras ya está asignado a un sabor de producto');
        const presentacion = await this.prisma.productoPresentacion.findFirst({
          where: { codigoBarras: datos.codigoBarras, producto: { empresaId } },
          select: { id: true },
        });
        if (presentacion) throw new ConflictException('El código de barras ya está asignado a una presentación');
      }
    }
    if (datos.categoriaId !== undefined) {
      const categoria = await this.prisma.categoria.findFirst({ where: { id: Number(datos.categoriaId), empresaId, activo: true }, select: { id: true } });
      if (!categoria) throw new BadRequestException('La categoría no pertenece a esta empresa');
    }
    if (datos.unidadGranel !== undefined && datos.unidadGranel !== null && !UNIDADES_GRANEL.has(datos.unidadGranel)) {
      throw new BadRequestException('La unidad de medida para venta a granel debe ser g, kg, ml o l');
    }
  }

  private async validarRelaciones(empresaId: number, ingredientes?: any[], adicionalIds?: number[], preparacionIds?: number[]) {
    for (const ingrediente of ingredientes || []) {
      if (!ingrediente.ingredienteId) continue;
      const encontrado = await this.prisma.ingrediente.findFirst({ where: { id: Number(ingrediente.ingredienteId), empresaId, activo: true }, select: { id: true } });
      if (!encontrado) throw new BadRequestException('El ingrediente no pertenece a esta empresa');
    }
    for (const adicionalId of adicionalIds || []) {
      const encontrado = await this.prisma.adicional.findFirst({ where: { id: Number(adicionalId), empresaId }, select: { id: true } });
      if (!encontrado) throw new BadRequestException('El adicional no pertenece a esta empresa');
    }
    for (const preparacionId of preparacionIds || []) {
      const encontrado = await this.prisma.preparacion.findFirst({ where: { id: Number(preparacionId), empresaId }, select: { id: true } });
      if (!encontrado) throw new BadRequestException('La preparación no pertenece a esta empresa');
    }
  }

  async crear(datos: any, empresaId: number) {
    const { ingredientes, adicionalIds, preparacionIds, ...productoData } = datos;
    await this.validarDatosComercio(productoData, empresaId);
    await this.validarRelaciones(empresaId, ingredientes, adicionalIds, preparacionIds);

    return this.prisma.producto.create({
      data: {
        ...productoData,
        empresaId,
        ingredientes: ingredientes
          ? {
              create: ingredientes.map((ing: any) => ({
                cantidad: ing.cantidad,
                ingrediente: {
                  connectOrCreate: {
                    where: { id: ing.ingredienteId || 0 },
                    create: {
                      nombre: ing.nombre,
                      empresaId,
                      unidad: ing.unidad,
                      stock: ing.stockInicial || 0,
                      stockMinimo: ing.stockMinimo || 0,
                    },
                  },
                },
              })),
            }
          : undefined,
        adicionales:
          Array.isArray(adicionalIds) && adicionalIds.length > 0
            ? {
                create: adicionalIds.map((adicionalId: number) => ({
                  adicionalId,
                })),
              }
            : undefined,
        preparaciones:
          Array.isArray(preparacionIds) && preparacionIds.length > 0
            ? {
                create: preparacionIds.map((preparacionId: number) => ({
                  preparacionId,
                  cantidad: 1,
                  unidad: 'porciones',
                })),
              }
            : undefined,
      },
      include: {
        categoria: true,
        ingredientes: { include: { ingrediente: true } },
        adicionales: {
          include: { adicional: { include: { ingrediente: true } } },
        },
        preparaciones: { include: { preparacion: true } },
        codigosBarras: { orderBy: { id: 'asc' } },
      },
    });
  }

  async importarExcel(buffer: Buffer, empresaId: number) {
    let libro: XLSX.WorkBook;
    try {
      libro = XLSX.read(buffer, { type: 'buffer' });
    } catch {
      throw new BadRequestException('No se pudo leer el archivo. Verifica que sea un Excel (.xlsx) válido.');
    }
    const hoja = libro.Sheets[libro.SheetNames[0]];
    if (!hoja) throw new BadRequestException('El archivo no tiene hojas con datos');
    const filas: Record<string, any>[] = XLSX.utils.sheet_to_json(hoja, { defval: '' });
    if (filas.length === 0) throw new BadRequestException('El archivo no tiene filas con datos');
    if (filas.length > 1000) throw new BadRequestException('El archivo tiene demasiadas filas (máximo 1000 por importación)');

    // Mapea cada encabezado real de la hoja a nuestro nombre de campo interno,
    // aceptando variaciones razonables de nombre/tildes/mayúsculas.
    const encabezadosReales = Object.keys(filas[0]);
    const mapaCampos: Record<string, string> = {};
    for (const encabezado of encabezadosReales) {
      const normalizado = NORMALIZAR_ENCABEZADO(encabezado);
      const campo = Object.entries(SINONIMOS_COLUMNAS).find(([, sinonimos]) =>
        sinonimos.some((s) => NORMALIZAR_ENCABEZADO(s) === normalizado),
      )?.[0];
      if (campo) mapaCampos[campo] = encabezado;
    }
    if (!mapaCampos.nombre || !mapaCampos.precio) {
      throw new BadRequestException('El archivo debe tener al menos las columnas "nombre" y "precio"');
    }

    const categoriasExistentes = await this.prisma.categoria.findMany({ where: { empresaId, activo: true } });
    const mapaCategorias = new Map<string, number>(
      categoriasExistentes.map((c) => [NORMALIZAR_ENCABEZADO(c.nombre), c.id]),
    );
    const [productosConCodigo, presentacionesConCodigo, variantesConCodigo] = await Promise.all([
      this.prisma.producto.findMany({ where: { empresaId, codigoBarras: { not: null } }, select: { codigoBarras: true } }),
      this.prisma.productoPresentacion.findMany({ where: { producto: { empresaId }, codigoBarras: { not: null } }, select: { codigoBarras: true } }),
      this.prisma.productoCodigoBarras.findMany({ where: { empresaId }, select: { codigoBarras: true } }),
    ]);
    const codigosBarrasExistentes = new Set([
      ...productosConCodigo.map((p) => p.codigoBarras as string),
      ...presentacionesConCodigo.map((p) => p.codigoBarras as string),
      ...variantesConCodigo.map((p) => p.codigoBarras),
    ]);

    let creados = 0;
    const errores: { fila: number; motivo: string }[] = [];

    for (let i = 0; i < filas.length; i++) {
      const fila = filas[i];
      const numeroFila = i + 2; // +1 por índice base 0, +1 por la fila de encabezados
      try {
        const nombre = String(fila[mapaCampos.nombre] ?? '').trim();
        if (!nombre) { errores.push({ fila: numeroFila, motivo: 'Falta el nombre del producto' }); continue; }

        const precio = Number(fila[mapaCampos.precio]);
        if (!Number.isFinite(precio) || precio <= 0) {
          errores.push({ fila: numeroFila, motivo: 'El precio debe ser un número mayor a 0' });
          continue;
        }

        const nombreCategoria = mapaCampos.categoria ? String(fila[mapaCampos.categoria] ?? '').trim() : '';
        let categoriaId: number | undefined;
        if (nombreCategoria) {
          const clave = NORMALIZAR_ENCABEZADO(nombreCategoria);
          categoriaId = mapaCategorias.get(clave);
          if (!categoriaId) {
            const nuevaCategoria = await this.prisma.categoria.create({
              data: { empresaId, nombre: nombreCategoria, icono: '📦' },
            });
            categoriaId = nuevaCategoria.id;
            mapaCategorias.set(clave, categoriaId);
          }
        } else {
          errores.push({ fila: numeroFila, motivo: 'Falta la categoría del producto' });
          continue;
        }

        let costo: number | null = null;
        if (mapaCampos.costo && fila[mapaCampos.costo] !== '') {
          const valor = Number(fila[mapaCampos.costo]);
          if (!Number.isFinite(valor) || valor < 0) { errores.push({ fila: numeroFila, motivo: 'El costo debe ser un número no negativo' }); continue; }
          costo = valor;
        }

        const ventaGranel = mapaCampos.granel
          ? VALORES_AFIRMATIVOS.has(NORMALIZAR_ENCABEZADO(fila[mapaCampos.granel]))
          : false;
        const unidadStock = ventaGranel ? 'gramos' : 'unidades';

        let stockActual = 0;
        if (mapaCampos.stock && fila[mapaCampos.stock] !== '') {
          const valor = Number(fila[mapaCampos.stock]);
          if (!Number.isInteger(valor) || valor < 0) { errores.push({ fila: numeroFila, motivo: `El stock debe ser un entero no negativo (en ${unidadStock})` }); continue; }
          stockActual = valor;
        }

        let stockMinimo = 0;
        if (mapaCampos.stockMinimo && fila[mapaCampos.stockMinimo] !== '') {
          const valor = Number(fila[mapaCampos.stockMinimo]);
          if (!Number.isInteger(valor) || valor < 0) { errores.push({ fila: numeroFila, motivo: `El stock mínimo debe ser un entero no negativo (en ${unidadStock})` }); continue; }
          stockMinimo = valor;
        }

        let codigoBarras: string | null = null;
        if (mapaCampos.codigoBarras && String(fila[mapaCampos.codigoBarras] ?? '').trim()) {
          codigoBarras = String(fila[mapaCampos.codigoBarras]).trim();
          if (codigosBarrasExistentes.has(codigoBarras)) {
            errores.push({ fila: numeroFila, motivo: `El código de barras "${codigoBarras}" ya está en uso` });
            continue;
          }
          codigosBarrasExistentes.add(codigoBarras);
        }

        const descripcion = mapaCampos.descripcion ? String(fila[mapaCampos.descripcion] ?? '').trim() : '';

        await this.prisma.producto.create({
          data: {
            empresaId,
            categoriaId,
            nombre,
            descripcion: descripcion || null,
            precio,
            costo,
            codigoBarras,
            controlaStock: true,
            stockActual,
            stockMinimo,
            ventaGranel,
            disponible: true,
            aceptaAdicionales: false,
          },
        });
        creados++;
      } catch (e) {
        errores.push({ fila: numeroFila, motivo: e instanceof Error ? e.message : 'Error al crear el producto' });
      }
    }

    return { creados, totalFilas: filas.length, errores };
  }

  async listar(empresaId: number, categoriaId?: number) {
    return this.prisma.producto.findMany({
      where: {
        empresaId,
        activo: true,
        ...(categoriaId && { categoriaId }),
      },
      include: {
        categoria: true,
        ingredientes: { include: { ingrediente: true } },
        adicionales: {
          include: { adicional: { include: { ingrediente: true } } },
        },
        preparaciones: { include: { preparacion: true } },
        presentaciones: { where: { activo: true }, orderBy: { orden: 'asc' } },
        codigosBarras: { orderBy: { id: 'asc' } },
        componentesCombo: { include: { producto: { select: { id: true, nombre: true, costo: true } } } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  async configuracionComandas(empresaId: number) {
    if (empresaId !== 1) throw new BadRequestException('Esta configuración corresponde al Trailer del Sabor.');
    const registro = await this.prisma.auditoria.findFirst({ where: { empresaId, entidad: 'ConfiguracionComandas' }, orderBy: { id: 'desc' } });
    return { asignaciones: (registro?.detalle as any)?.asignaciones || {} };
  }

  async guardarComandas(cambios: any, empresaId: number, usuarioId: number) {
    if (empresaId !== 1) throw new BadRequestException('Esta configuración corresponde al Trailer del Sabor.');
    if (!Array.isArray(cambios) || !cambios.length || cambios.length > 5000 || cambios.some(c => !Number.isSafeInteger(c?.productoId) || c.productoId < 1 || !['PLANCHA', 'VAPORERA', 'SIN_COMANDA', 'AUTO'].includes(c.estacion)) || new Set(cambios.map(c => c.productoId)).size !== cambios.length)
      throw new BadRequestException('Selecciona los productos y un lado válido para cada uno.');
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(74223, ${empresaId})`;
      const productos = await tx.producto.count({ where: { empresaId, activo: true, id: { in: cambios.map(c => c.productoId) } } });
      if (productos !== cambios.length) throw new BadRequestException('Uno de los productos ya no está activo o no pertenece a esta empresa. Recarga la lista.');
      const anterior = await tx.auditoria.findFirst({ where: { empresaId, entidad: 'ConfiguracionComandas' }, orderBy: { id: 'desc' } });
      const asignaciones = { ...((anterior?.detalle as any)?.asignaciones || {}) };
      for (const cambio of cambios) {
        if (cambio.estacion === 'AUTO') delete asignaciones[cambio.productoId];
        else asignaciones[cambio.productoId] = cambio.estacion;
      }
      // La configuración y su historial se conservan juntos sin modificar recetas, ventas o existencias.
      await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: 'ConfiguracionComandas', accion: 'ACTUALIZAR', detalle: { asignaciones, cambios } } });
      return { asignaciones };
    });
  }

  // Lista plana del inventario (nombre, peso, precio) en Excel, separando el
  // peso del nombre cuando viene incluido (ej. "ACACIA DE LA INDIA ENTERO
  // 125 G" -> nombre "ACACIA DE LA INDIA ENTERO", peso "125 g").
  async exportarExcel(empresaId: number): Promise<Buffer> {
    const productos = await this.prisma.producto.findMany({
      where: { empresaId, activo: true },
      select: { nombre: true, precio: true },
      orderBy: { nombre: 'asc' },
    });
    const filas = productos.map((producto) => {
      const { nombre, peso } = separarNombreYPeso(producto.nombre);
      return { Nombre: nombre, Peso: peso, Precio: Number(producto.precio) };
    });
    const hoja = XLSX.utils.json_to_sheet(filas);
    hoja['!cols'] = [{ wch: 45 }, { wch: 15 }, { wch: 15 }];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, 'Productos');
    return XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }

  async obtener(id: number, empresaId: number) {
    const producto = await this.prisma.producto.findFirst({
      where: { id, empresaId },
      include: {
        categoria: true,
        ingredientes: { include: { ingrediente: true } },
        adicionales: {
          include: { adicional: { include: { ingrediente: true } } },
        },
        preparaciones: { include: { preparacion: true } },
        presentaciones: { where: { activo: true }, orderBy: { orden: 'asc' } },
        codigosBarras: { orderBy: { id: 'asc' } },
        componentesCombo: { include: { producto: { select: { id: true, nombre: true, costo: true } } } },
      },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    return producto;
  }

  async actualizar(id: number, datos: any, empresaId: number) {
    await this.obtener(id, empresaId);
    const { ingredientes, adicionalIds, preparacionIds, ...productoData } = datos;
    await this.validarDatosComercio(productoData, empresaId, id);
    await this.validarRelaciones(empresaId, ingredientes, adicionalIds, preparacionIds);

    if (Array.isArray(adicionalIds)) {
      await this.prisma.productoAdicional.deleteMany({
        where: { productoId: id },
      });
      if (adicionalIds.length > 0) {
        await this.prisma.productoAdicional.createMany({
          data: adicionalIds.map((adicionalId: number) => ({
            productoId: id,
            adicionalId,
          })),
          skipDuplicates: true,
        });
      }
    }

    if (Array.isArray(preparacionIds)) {
      await this.prisma.productoPreparacion.deleteMany({ where: { productoId: id } });
      if (preparacionIds.length > 0) {
        await this.prisma.productoPreparacion.createMany({
          data: preparacionIds.map((preparacionId: number) => ({
            productoId: id,
            preparacionId,
            cantidad: 1,
            unidad: 'porciones',
          })),
          skipDuplicates: true,
        });
      }
    }

    if (ingredientes) {
      await this.prisma.productoIngrediente.deleteMany({
        where: { productoId: id },
      });

      await this.prisma.productoIngrediente.createMany({
        data: ingredientes
          .filter((ing: any) => ing.ingredienteId)
          .map((ing: any) => ({
            productoId: id,
            ingredienteId: ing.ingredienteId,
            cantidad: ing.cantidad,
          })),
      });

      // Crear los ingredientes nuevos (sin ingredienteId) que el admin haya escrito a mano
      const nuevos = ingredientes.filter(
        (ing: any) => !ing.ingredienteId && ing.nombre,
      );
      for (const ing of nuevos) {
        const ingredienteCreado = await this.prisma.ingrediente.create({
          data: {
            empresaId,
            nombre: ing.nombre,
            unidad: ing.unidad,
            stock: ing.stockInicial || 0,
            stockMinimo: ing.stockMinimo || 0,
            ...(empresaId === 1 ? { adicionales: { create: {
              empresaId, nombre: ing.nombre, precio: 0, cantidad: null, disponible: false,
            } } } : {}),
          },
        });
        await this.prisma.productoIngrediente.create({
          data: {
            productoId: id,
            ingredienteId: ingredienteCreado.id,
            cantidad: ing.cantidad,
          },
        });
      }
    }

    const persistir = (db: any) => db.producto.update({
      where: { id },
      data: productoData,
      include: {
        categoria: true,
        ingredientes: { include: { ingrediente: true } },
        adicionales: {
          include: { adicional: { include: { ingrediente: true } } },
        },
        preparaciones: { include: { preparacion: true } },
        codigosBarras: { orderBy: { id: 'asc' } },
      },
    });
    if (this.existenciasReferencias && ['stockActual','controlaStock','esCombo','ventaGranel'].some(k=>productoData[k] !== undefined)) {
      return this.prisma.$transaction(async tx=>{
        await tx.$queryRaw`SELECT id FROM productos WHERE id = ${id} AND "empresaId" = ${empresaId} FOR UPDATE`;
        await this.existenciasReferencias!.validarTotal(tx,empresaId,id,productoData.stockActual,productoData);
        return persistir(tx);
      });
    }
    return persistir(this.prisma);
  }

  async actualizarImagen(id: number, empresaId: number, imagen: string) {
    await this.obtener(id, empresaId);
    return this.prisma.producto.update({ where: { id }, data: { imagen } });
  }

  async eliminar(id: number, empresaId: number) {
    await this.obtener(id, empresaId);
    return this.prisma.producto.update({
      where: { id },
      data: { activo: false },
    });
  }

  async obtenerAlertasStock(empresaId: number) {
    const productos = await this.prisma.producto.findMany({
      where: { empresaId, activo: true, controlaStock: true },
    });

    return productos
      .filter((p) => p.stockActual <= p.stockMinimo)
      .map((p) => ({
        ...p,
        stockBajo: true,
        stockCritico: p.stockActual <= Math.floor(p.stockMinimo / 2),
      }));
  }

  async ajustarStock(id: number, datos: any, usuarioId: number, empresaId: number) {
    const producto = await this.prisma.producto.findFirst({ where: { id, empresaId } });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    if (!producto.controlaStock) {
      throw new BadRequestException('Este producto no tiene activado el control de existencias');
    }
    if (!['ENTRADA', 'SALIDA', 'AJUSTE'].includes(datos.tipo)) {
      throw new BadRequestException('Tipo de movimiento inválido');
    }
    const cantidad = Number(datos.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 0) {
      throw new BadRequestException('La cantidad debe ser un entero no negativo');
    }
    const MOTIVOS_MERMA = ['DANADO', 'DONADO', 'CONSUMO_PROPIO', 'OTRO'];
    if (datos.motivoMerma !== undefined && datos.motivoMerma !== null && datos.motivoMerma !== '') {
      if (datos.tipo !== 'SALIDA') throw new BadRequestException('El motivo de merma solo aplica a salidas');
      if (!MOTIVOS_MERMA.includes(datos.motivoMerma)) throw new BadRequestException('Motivo de merma inválido');
    }

    const resultado = await this.prisma.$transaction(async (tx) => {
    // Comparte el bloqueo de fila con Compras y con la aprobación de conteos.
    await tx.$queryRaw`SELECT id FROM productos WHERE id = ${id} AND "empresaId" = ${empresaId} FOR UPDATE`;
    const actual = await tx.producto.findFirst({ where: { id, empresaId } });
    if (!actual || !actual.controlaStock) throw new BadRequestException('El producto ya no está disponible para ajustar existencias');
    const stockAnterior = actual.stockActual;
    let stockNuevo: number;
    if (datos.tipo === 'ENTRADA') {
      stockNuevo = stockAnterior + cantidad;
    } else if (datos.tipo === 'SALIDA') {
      stockNuevo = stockAnterior - cantidad;
      if (stockNuevo < 0) throw new BadRequestException('No hay suficientes existencias para esa salida');
    } else {
      stockNuevo = cantidad;
    }

    if (this.existenciasReferencias && datos.tipo !== 'ENTRADA') await this.existenciasReferencias.validarTotal(tx,empresaId,id,stockNuevo);
    if (stockNuevo > 9999999) throw new BadRequestException('El stock supera el máximo permitido por el historial de inventario');
    const actualizado = await tx.producto.update({
      where: { id },
      data: { stockActual: stockNuevo },
    });

    await tx.movimientoInventario.create({
      data: {
        productoId: id,
        usuarioId,
        tipo: datos.tipo,
        cantidadMovida: datos.tipo === 'AJUSTE' ? Math.abs(stockNuevo - stockAnterior) : cantidad,
        stockAnterior,
        stockNuevo,
        descripcion: datos.descripcion || null,
        motivoMerma: datos.motivoMerma || null,
      },
    });

    return { ...actualizado, stockAnterior, stockNuevo };
    });
    // La revisión programada agrupa alertas de stock de ajustes y ventas.

    return resultado;
  }

  async buscarHistorialVentas(empresaId: number, nombre: string) {
    if (typeof nombre !== 'string' || !nombre.trim() || nombre.length > 150) {
      throw new BadRequestException('Escribe un nombre de producto de hasta 150 caracteres');
    }
    return this.prisma.producto.findMany({
      where: { empresaId, nombre: { contains: nombre.trim(), mode: 'insensitive' } },
      select: { id: true, nombre: true, activo: true },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      take: 50,
    });
  }

  async historialVentas(empresaId: number, id: number) {
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('Producto inválido');
    const producto = await this.prisma.producto.findFirst({
      where: { id, empresaId },
      select: { nombre: true, creadoEn: true, ventaGranel: true, unidadGranel: true },
    });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    const pedidos = await this.prisma.pedido.findMany({
      where: {
        sucursal: { empresaId },
        creadoEn: { gte: producto.creadoEn },
        estado: 'ENTREGADO',
        devueltoTotal: false,
        detalles: { some: { productoId: id } },
      },
      select: {
        numero: true, creadoEn: true,
        detalles: { where: { productoId: id }, select: { id: true, cantidad: true, factorUnidades: true } },
        operacionesCaja: { where: { tipo: 'DEVOLUCION' }, select: { detalle: true } },
      },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
    });
    const ventas = pedidos.map(pedido => {
      const devueltas = new Map<number, number>();
      for (const operacion of pedido.operacionesCaja) {
        const detalle = operacion.detalle as { lineas?: { detalleId: number; cantidad: number }[] } | null;
        for (const linea of detalle?.lineas ?? []) {
          devueltas.set(linea.detalleId, (devueltas.get(linea.detalleId) ?? 0) + linea.cantidad);
        }
      }
      const cantidad = pedido.detalles.reduce((total, linea) =>
        total + Math.max(0, linea.cantidad - (devueltas.get(linea.id) ?? 0)) * linea.factorUnidades, 0);
      return { numero: pedido.numero, fecha: pedido.creadoEn, cantidad };
    }).filter(venta => venta.cantidad > 0);
    return { producto, ventas, total: ventas.reduce((total, venta) => total + venta.cantidad, 0) };
  }

  async obtenerHistorialStock(id: number, empresaId: number) {
    const producto = await this.prisma.producto.findFirst({ where: { id, empresaId } });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    return this.prisma.movimientoInventario.findMany({
      where: { productoId: id },
      include: { usuario: { select: { nombre: true } } },
      orderBy: { creadoEn: 'desc' },
      take: 50,
    });
  }

  // Presentaciones: formas alternativas de vender un mismo producto (ej.
  // "Tarro" x 50 unidades y "Unidad" x 1) que comparten el mismo
  // `stockActual`, contado en la unidad base. No se borran físicamente para
  // no romper el historial de ventas que ya las referencia; se desactivan.
  private async validarPresentacion(datos: any, empresaId: number, productoId: number, presentacionId?: number) {
    const nombre = String(datos.nombre || '').trim();
    if (!nombre) throw new BadRequestException('El nombre de la presentación es obligatorio');
    const factorUnidades = Number(datos.factorUnidades);
    if (!Number.isInteger(factorUnidades) || factorUnidades < 1) {
      throw new BadRequestException('Las unidades por presentación deben ser un entero mayor o igual a 1');
    }
    const precio = Number(datos.precio);
    if (!Number.isFinite(precio) || precio <= 0) throw new BadRequestException('El precio debe ser un número mayor a 0');

    const codigoBarras = datos.codigoBarras ? String(datos.codigoBarras).trim() : null;
    if (codigoBarras) {
      if (codigoBarras.length > 80) throw new BadRequestException('El código de barras es demasiado largo');
      const enProducto = await this.prisma.producto.findFirst({ where: { empresaId, codigoBarras }, select: { id: true } });
      if (enProducto) throw new ConflictException('El código de barras ya está asignado a otro producto');
      const enVariante = await this.prisma.productoCodigoBarras.findFirst({ where: { empresaId, codigoBarras }, select: { id: true } });
      if (enVariante) throw new ConflictException('El código de barras ya está asignado a un sabor de producto');
      const enPresentacion = await this.prisma.productoPresentacion.findFirst({
        where: { codigoBarras, producto: { empresaId }, ...(presentacionId ? { id: { not: presentacionId } } : {}) },
        select: { id: true },
      });
      if (enPresentacion) throw new ConflictException('El código de barras ya está asignado a otra presentación');
    }

    return { nombre, factorUnidades, precio, codigoBarras };
  }

  async agregarPresentacion(productoId: number, datos: any, empresaId: number) {
    await this.obtener(productoId, empresaId);
    const limpio = await this.validarPresentacion(datos, empresaId, productoId);
    try {
      return await this.prisma.productoPresentacion.create({ data: { ...limpio, productoId } });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Ya existe una presentación con ese nombre para este producto');
      throw e;
    }
  }

  async actualizarPresentacion(productoId: number, presentacionId: number, datos: any, empresaId: number) {
    await this.obtener(productoId, empresaId);
    const presentacion = await this.prisma.productoPresentacion.findFirst({ where: { id: presentacionId, productoId } });
    if (!presentacion) throw new NotFoundException('Presentación no encontrada');
    const limpio = await this.validarPresentacion(datos, empresaId, productoId, presentacionId);
    try {
      return await this.prisma.productoPresentacion.update({ where: { id: presentacionId }, data: limpio });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Ya existe una presentación con ese nombre para este producto');
      throw e;
    }
  }

  async eliminarPresentacion(productoId: number, presentacionId: number, empresaId: number) {
    await this.obtener(productoId, empresaId);
    const presentacion = await this.prisma.productoPresentacion.findFirst({ where: { id: presentacionId, productoId } });
    if (!presentacion) throw new NotFoundException('Presentación no encontrada');
    return this.prisma.productoPresentacion.update({ where: { id: presentacionId }, data: { activo: false } });
  }

  async agregarCodigoBarras(productoId: number, datos: any, empresaId: number, usuarioId?: number) {
    const destino = await this.obtener(productoId, empresaId);
    if (destino.activo === false) throw new BadRequestException('No se pueden agregar códigos a un producto eliminado');
    const codigoBarras = String(datos.codigoBarras || '').trim();
    const sabor = String(datos.sabor || '').trim();
    if (!codigoBarras) throw new BadRequestException('El código de barras es obligatorio');
    if (codigoBarras.length > 80) throw new BadRequestException('El código de barras es demasiado largo');
    if (!sabor) throw new BadRequestException('El sabor es obligatorio');
    if (sabor.length > 80) throw new BadRequestException('El sabor no puede superar 80 caracteres');

    try {
      return await this.prisma.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(74222, ${empresaId}::int)`;
        const [producto, variante, presentacion] = await Promise.all([
          tx.producto.findFirst({ where: { empresaId, activo: true, codigoBarras }, select: { id: true } }),
          tx.productoCodigoBarras.findFirst({ where: { empresaId, codigoBarras, producto: { activo: true } }, select: { id: true } }),
          tx.productoPresentacion.findFirst({ where: { codigoBarras, activo: true, producto: { empresaId, activo: true } }, select: { id: true } }),
        ]);
        if (producto || variante || presentacion) throw new ConflictException('El código de barras ya está registrado en un producto activo de esta empresa');

        const [productosRetirados, saboresRetirados, presentacionesRetiradas] = await Promise.all([
          tx.producto.findMany({ where: { empresaId, activo: false, codigoBarras }, select: { id: true, nombre: true } }),
          tx.productoCodigoBarras.findMany({ where: { empresaId, codigoBarras, producto: { activo: false } }, select: { id: true, productoId: true, sabor: true } }),
          tx.productoPresentacion.findMany({ where: { codigoBarras, producto: { empresaId }, OR: [{ activo: false }, { producto: { activo: false } }] }, select: { id: true, productoId: true, nombre: true } }),
        ]);
        // Keep the historical rows; release only mappings that cannot be sold.
        // Original codes and owners are preserved in the same transaction's audit.
        for (const p of productosRetirados) await tx.producto.update({ where: { id: p.id }, data: { codigoBarras: null } });
        for (const v of saboresRetirados) await tx.productoCodigoBarras.update({ where: { id: v.id }, data: { codigoBarras: `ARCHIVADO-${v.id}-${randomUUID()}` } });
        for (const p of presentacionesRetiradas) await tx.productoPresentacion.update({ where: { id: p.id }, data: { codigoBarras: null } });

        const codigo = await tx.productoCodigoBarras.create({ data: { empresaId, productoId, codigoBarras, sabor } });
        if (productosRetirados.length || saboresRetirados.length || presentacionesRetiradas.length) await tx.auditoria.create({ data: {
          empresaId, usuarioId, accion: 'REUTILIZAR_CODIGO_BARRAS', entidad: 'ProductoCodigoBarras', entidadId: codigo.id,
          detalle: { codigoBarras, productoDestinoId: productoId, sabor, productosRetirados, saboresRetirados, presentacionesRetiradas },
        } });
        return codigo;
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('El código de barras ya está registrado en esta empresa');
      throw e;
    }
  }

  async eliminarCodigoBarras(productoId: number, codigoId: number, empresaId: number) {
    await this.obtener(productoId, empresaId);
    const codigo = await this.prisma.productoCodigoBarras.findFirst({
      where: { id: codigoId, productoId, empresaId },
    });
    if (!codigo) throw new NotFoundException('Código de barras no encontrado');
    if (this.existenciasReferencias) {
      // Preparar la tabla fuera de la transacción evita DDL con commit implícito en MySQL.
      await this.existenciasReferencias.preparar();
      return this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM productos WHERE id = ${productoId} AND "empresaId" = ${empresaId} FOR UPDATE`;
        const saldo = (await this.existenciasReferencias!.leer(empresaId, tx)).find(r=>r.referenciaId===codigoId);
        if (saldo) throw new BadRequestException('Esta referencia conserva historial de inventario y devoluciones. Déjala en cero para no ofrecerla en la web.');
        return tx.productoCodigoBarras.delete({where:{id:codigoId}});
      });
    }
    return this.prisma.productoCodigoBarras.delete({ where: { id: codigoId } });
  }

  // Componentes de un combo/canasta (ej. "Canasta básica" = 2 lb tomate + 1
  // lb cebolla). Un combo no puede contener otro combo: eso mantiene el
  // descuento de stock al vender siempre a un solo nivel, sin recursión.
  async agregarComponenteCombo(comboId: number, datos: any, empresaId: number) {
    const combo = await this.obtener(comboId, empresaId);
    if (!combo.esCombo) throw new BadRequestException('Este producto no está marcado como canasta/combo');
    const productoId = Number(datos.productoId);
    if (productoId === comboId) throw new BadRequestException('Un combo no puede tenerse a sí mismo como componente');
    const cantidad = Number(datos.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) throw new BadRequestException('La cantidad del componente debe ser un entero mayor o igual a 1');
    const componenteProducto = await this.prisma.producto.findFirst({ where: { id: productoId, empresaId, activo: true } });
    if (!componenteProducto) throw new NotFoundException('El producto componente no existe en esta empresa');
    if (componenteProducto.esCombo) throw new BadRequestException('Un combo no puede tener otro combo como componente');
    try {
      return await this.prisma.comboComponente.create({ data: { comboId, productoId, cantidad }, include: { producto: true } });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Ese producto ya es un componente de este combo');
      throw e;
    }
  }

  async actualizarComponenteCombo(comboId: number, componenteId: number, datos: any, empresaId: number) {
    await this.obtener(comboId, empresaId);
    const componente = await this.prisma.comboComponente.findFirst({ where: { id: componenteId, comboId } });
    if (!componente) throw new NotFoundException('Componente no encontrado');
    const cantidad = Number(datos.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) throw new BadRequestException('La cantidad del componente debe ser un entero mayor o igual a 1');
    return this.prisma.comboComponente.update({ where: { id: componenteId }, data: { cantidad }, include: { producto: true } });
  }

  async eliminarComponenteCombo(comboId: number, componenteId: number, empresaId: number) {
    await this.obtener(comboId, empresaId);
    const componente = await this.prisma.comboComponente.findFirst({ where: { id: componenteId, comboId } });
    if (!componente) throw new NotFoundException('Componente no encontrado');
    await this.prisma.comboComponente.delete({ where: { id: componenteId } });
    return { ok: true };
  }

  // Lotes de un producto perecedero: informativos (no tocan stockActual, que
  // sigue siendo el número que usa el POS sin cambios). Sirven para avisar
  // qué está por vencer y llevar cuánto se recibió de cada compra.
  async crearLote(productoId: number, datos: any, empresaId: number) {
    await this.obtener(productoId, empresaId);
    const cantidad = Number(datos.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) throw new BadRequestException('La cantidad del lote debe ser un entero mayor o igual a 1');
    let fechaVencimiento: Date | null = null;
    if (datos.fechaVencimiento) {
      fechaVencimiento = new Date(datos.fechaVencimiento);
      if (Number.isNaN(fechaVencimiento.getTime())) throw new BadRequestException('Fecha de vencimiento inválida');
    }
    const costo = datos.costo !== undefined && datos.costo !== null && datos.costo !== '' ? Number(datos.costo) : null;
    if (costo !== null && (!Number.isFinite(costo) || costo < 0)) throw new BadRequestException('El costo del lote debe ser un número no negativo');
    return this.prisma.loteProducto.create({
      data: {
        productoId,
        cantidad,
        cantidadRestante: cantidad,
        fechaVencimiento,
        costo,
        notas: datos.notas ? String(datos.notas).trim() || null : null,
      },
    });
  }

  async listarLotes(productoId: number, empresaId: number) {
    await this.obtener(productoId, empresaId);
    return this.prisma.loteProducto.findMany({ where: { productoId }, orderBy: [{ activo: 'desc' }, { fechaVencimiento: 'asc' }] });
  }

  async actualizarLote(productoId: number, loteId: number, datos: any, empresaId: number) {
    await this.obtener(productoId, empresaId);
    const lote = await this.prisma.loteProducto.findFirst({ where: { id: loteId, productoId } });
    if (!lote) throw new NotFoundException('Lote no encontrado');
    const data: any = {};
    if (datos.cantidadRestante !== undefined) {
      const cantidadRestante = Number(datos.cantidadRestante);
      if (!Number.isInteger(cantidadRestante) || cantidadRestante < 0) throw new BadRequestException('La cantidad restante debe ser un entero no negativo');
      data.cantidadRestante = cantidadRestante;
    }
    if (datos.activo !== undefined) data.activo = !!datos.activo;
    if (datos.notas !== undefined) data.notas = datos.notas ? String(datos.notas).trim() || null : null;
    return this.prisma.loteProducto.update({ where: { id: loteId }, data });
  }

  // Lotes activos con existencias que vencen dentro de `dias` (o ya
  // vencieron). Ordenado por urgencia (FEFO: lo que vence primero, primero).
  async listarPorVencer(empresaId: number, dias: number) {
    const limite = new Date();
    limite.setDate(limite.getDate() + dias);
    return this.prisma.loteProducto.findMany({
      where: {
        activo: true,
        cantidadRestante: { gt: 0 },
        fechaVencimiento: { not: null, lte: limite },
        producto: { empresaId, activo: true },
      },
      include: { producto: { select: { id: true, nombre: true, categoria: { select: { nombre: true, icono: true } } } } },
      orderBy: { fechaVencimiento: 'asc' },
    });
  }

  // Reporte de merma: salidas de stock marcadas con un motivo de merma
  // (dañado/donado/consumo propio/otro), agrupadas por producto — separado
  // de las ventas para que el dueño sepa cuánto está perdiendo y por qué.
  async reporteMerma(empresaId: number, desde?: string, hasta?: string) {
    const where: any = {
      motivoMerma: { not: null },
      producto: { empresaId },
    };
    if (desde || hasta) {
      where.creadoEn = {};
      if (desde) where.creadoEn.gte = new Date(`${desde}T00:00:00-05:00`);
      if (hasta) {
        const fin = new Date(`${hasta}T00:00:00-05:00`);
        fin.setUTCDate(fin.getUTCDate() + 1);
        where.creadoEn.lt = fin;
      }
    }
    const movimientos = await this.prisma.movimientoInventario.findMany({
      where,
      include: { producto: { select: { id: true, nombre: true, costo: true } }, usuario: { select: { nombre: true } } },
      orderBy: { creadoEn: 'desc' },
    });
    const porProducto = new Map<number, { productoId: number; nombre: string; cantidad: number; costoEstimado: number; motivos: Record<string, number> }>();
    for (const m of movimientos) {
      if (!m.producto) continue;
      const actual = porProducto.get(m.producto.id) || { productoId: m.producto.id, nombre: m.producto.nombre, cantidad: 0, costoEstimado: 0, motivos: {} };
      const cantidad = Number(m.cantidadMovida);
      actual.cantidad += cantidad;
      actual.costoEstimado += cantidad * (m.producto.costo ? Number(m.producto.costo) : 0);
      const motivo = m.motivoMerma || 'OTRO';
      actual.motivos[motivo] = (actual.motivos[motivo] || 0) + cantidad;
      porProducto.set(m.producto.id, actual);
    }
    return {
      movimientos,
      resumenPorProducto: Array.from(porProducto.values()).sort((a, b) => b.costoEstimado - a.costoEstimado),
    };
  }
}
