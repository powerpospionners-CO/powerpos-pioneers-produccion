import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { TiendaRegistros } from './tienda-registros';

// Aceptaciones trazables de los formularios públicos de cada empresa.
// Cada aceptación guarda por separado términos y privacidad, la huella SHA-256
// del texto exacto mostrado, fecha, formulario, referencia, IP y navegador
// (cifrados). El texto de cada versión se conserva una sola vez por huella.

export type Formulario = 'pedido' | 'reserva' | 'boletin' | 'cuenta' | 'registro-qr';
export type Origen = { ip?: string; userAgent?: string };
export type IdentidadTienda = { nombre: string; razonSocial?: string; nit?: string; direccion?: string; telefono?: string; correo?: string };
export type PoliticasVigentes = { terminos: string; privacidad: string; base: ('terminos' | 'privacidad')[] };

export const VERSION_FORMULARIOS = 'aceptacion-v2';

// Identidad pública del vendedor: la misma que aparece en el pie de página de la tienda.
export function identidadTienda(
  e: { nombre: string; nit?: string | null; direccion?: string | null; telefono?: string | null },
  t: { razonSocial?: string; mostrarNit?: boolean; correoPublico?: string },
): IdentidadTienda {
  return { nombre: e.nombre, razonSocial: t.razonSocial || '', nit: t.mostrarNit ? e.nit || '' : '', direccion: e.direccion || '', telefono: e.telefono || '', correo: t.correoPublico || '' };
}

/** Exige las dos casillas, cada una marcada por separado. */
export function exigirAceptaciones(body: any) {
  if (body?.aceptaTerminos !== true && body?.aceptaPrivacidad !== true && (body?.consentimiento === true || body?.consentimientoPedido === true))
    throw new BadRequestException('Actualiza la página: ahora debes aceptar por separado los términos y la política de privacidad');
  if (body?.aceptaTerminos !== true) throw new BadRequestException('Debes aceptar los términos y condiciones para continuar');
  if (body?.aceptaPrivacidad !== true) throw new BadRequestException('Debes aceptar la política de privacidad y autorizar el tratamiento de tus datos para continuar');
}

export const huellaTexto = (texto: string) => createHash('sha256').update(texto, 'utf8').digest('hex');

export function origenDe(req: any): Origen {
  const ua = req?.headers?.['user-agent'];
  return {
    ip: typeof req?.ip === 'string' ? req.ip.slice(0, 64) : undefined,
    userAgent: typeof ua === 'string' ? ua.slice(0, 300) : undefined,
  };
}

const identidadTexto = (i: IdentidadTienda) => {
  const responsable = i.razonSocial?.trim() || i.nombre;
  return {
    responsable,
    lineas: [
      `- Responsable: ${responsable}${i.razonSocial?.trim() && i.razonSocial.trim() !== i.nombre ? ` (${i.nombre})` : ''}`,
      i.nit ? `- NIT: ${i.nit}` : '',
      i.direccion ? `- Dirección: ${i.direccion}` : '',
      i.telefono ? `- Teléfono: ${i.telefono}` : '',
      i.correo ? `- Correo: ${i.correo}` : '',
    ].filter(Boolean).join('\n'),
    contacto: [i.correo, i.telefono].filter(Boolean).join(' o ') || 'los canales de atención publicados en esta tienda',
  };
};

/** Textos base que se muestran mientras la empresa no publique los suyos. */
export function politicasBaseTienda(i: IdentidadTienda) {
  const { responsable, lineas, contacto } = identidadTexto(i);
  const privacidad = `Esta política explica cómo ${responsable} trata los datos personales que entregas en esta tienda en línea, conforme a la Ley 1581 de 2012 y al Decreto 1074 de 2015.

## Responsable
${lineas}

La tienda funciona sobre la plataforma PowerPOS, que trata los datos solo por cuenta de ${responsable}, como encargado.

## Datos que pedimos y para qué
- Pedidos: nombre y teléfono para confirmar y coordinar el pedido; dirección solo si pides domicilio; observaciones que tú decidas escribir. Se usan para preparar, entregar, cobrar y atender reclamos o garantías.
- Reservas: nombre, teléfono y, si quieres, correo, para gestionar y confirmar la reserva.
- Cuenta de cliente: nombre, correo y, si quieres, teléfono, para ingresar, ver tus pedidos y repetirlos.
- Boletín: correo o WhatsApp y, si quieres, tu nombre, para enviarte novedades y promociones de la tienda.
- Registro como cliente: nombre y los datos opcionales que decidas entregar para identificarte en caja y acumular beneficios.

No pedimos datos sensibles ni datos de tarjetas. Los pagos en línea los procesa directamente la pasarela de pagos. Los datos opcionales puedes no entregarlos sin que eso te impida comprar.

## Publicidad
Solo te enviaremos publicidad si te suscribes al boletín o lo autorizas expresamente. Puedes darte de baja en cualquier momento sin costo. Los avisos sobre tu pedido o reserva no son publicidad.

## Tus derechos
Puedes conocer, actualizar, rectificar y suprimir tus datos, pedir prueba de tu autorización, saber cómo se han usado, revocar la autorización y presentar quejas ante la Superintendencia de Industria y Comercio después de acudir a nosotros. Escribe a ${contacto}. Las consultas se responden en máximo 10 días hábiles y los reclamos en máximo 15 días hábiles, prorrogables según la ley.

## Conservación y seguridad
Conservamos tus datos mientras sean necesarios para las finalidades descritas y por los plazos que exijan las normas contables, tributarias y de protección al consumidor. Aplicamos medidas de seguridad razonables, incluido el cifrado de los datos de cuentas, reservas y suscripciones.

## Proveedores
Usamos proveedores de alojamiento, mensajería, correo y pagos que pueden tener servidores fuera de Colombia y tratan los datos solo para prestar su servicio.

Este es el texto base de la plataforma mientras ${responsable} publica su propia política.`;

  const terminos = `Estas condiciones regulan las compras, reservas y servicios ofrecidos en esta tienda en línea por ${responsable}, que es el vendedor y responsable de los productos.

## Vendedor
${lineas}

## Productos, precios y disponibilidad
- Los precios están en pesos colombianos e incluyen los impuestos aplicables, salvo que se indique otra cosa.
- Antes de enviar el pedido verás el detalle de productos, descuentos, costo del domicilio y el total a pagar.
- Las imágenes son ilustrativas. Las existencias se confirman al recibir el pedido.

## Pedidos y confirmación
Enviar un pedido es una solicitud. La tienda la confirma o te contacta si algo no está disponible; si no puede atenderlo, no se te cobrará o se te devolverá lo pagado. Los tiempos de entrega son estimados.

## Pagos
Puedes pagar por los medios que muestre la tienda. Los pagos en línea se procesan con la pasarela de pagos; la tienda no recibe ni guarda los datos de tu tarjeta.

## Derecho de retracto
En compras a distancia puedes retractarte dentro de los 5 días hábiles siguientes a la entrega, conforme al artículo 47 de la Ley 1480 de 2011, salvo las excepciones de ley, como los bienes perecederos, los alimentos preparados o los productos hechos a la medida. El dinero se devuelve en un máximo de 15 días calendario después de ejercerlo.

## Garantía y reversión del pago
Los productos tienen la garantía legal de la Ley 1480 de 2011. Si pagaste con un medio electrónico y fuiste víctima de fraude, la operación no fue solicitada, no recibiste el producto o no corresponde a lo pedido, puedes pedir la reversión del pago dentro de los 5 días hábiles siguientes a conocer la operación, presentando la queja a la tienda y avisando al emisor del medio de pago.

## Reclamos
Escribe a ${contacto} con tu nombre, el número de pedido y tu solicitud. También puedes acudir a la Superintendencia de Industria y Comercio.

Este es el texto base de la plataforma mientras ${responsable} publica sus propias condiciones.`;
  return { terminos, privacidad };
}

export function politicasVigentesTienda(
  propias: { terminos?: string; privacidad?: string } | undefined,
  identidad: IdentidadTienda,
): PoliticasVigentes {
  const base = politicasBaseTienda(identidad);
  const terminos = propias?.terminos?.trim() || '';
  const privacidad = propias?.privacidad?.trim() || '';
  return {
    terminos: terminos || base.terminos,
    privacidad: privacidad || base.privacidad,
    base: [...(terminos ? [] : ['terminos' as const]), ...(privacidad ? [] : ['privacidad' as const])],
  };
}

export type Aceptacion = {
  formulario: Formulario;
  version: string;
  aceptadoEn: string;
  ip?: string;
  userAgent?: string;
  terminos: { aceptado: true; huella: string; textoBase: boolean };
  privacidad: { aceptado: true; huella: string; textoBase: boolean };
  referencia: { tipo: string; id: string };
};

@Injectable()
export class AceptacionesTienda {
  constructor(private readonly registros: TiendaRegistros) {}

  /** Conserva el texto exacto de cada versión, una sola vez por huella. Fuera de transacciones. */
  async guardarTextos(empresaId: number, p: PoliticasVigentes) {
    for (const [tipo, texto] of [['terminos', p.terminos], ['privacidad', p.privacidad]] as const) {
      const huella = huellaTexto(texto);
      if (await this.registros.buscar(empresaId, 'DOC_LEGAL', huella)) continue;
      try {
        await this.registros.crear(empresaId, 'DOC_LEGAL', huella, { tipo, texto, guardadoEn: new Date().toISOString() }, { cifrar: false, referenciaId: tipo });
      } catch (e) {
        if (e?.code !== 'P2002') throw e;
      }
    }
  }

  /** Registra la aceptación; dentro de la misma transacción del formulario cuando se entrega tx. */
  registrar(
    empresaId: number,
    datos: { formulario: Formulario; referenciaTipo: string; referenciaId: string; politicas: PoliticasVigentes; origen: Origen },
    tx?: any,
  ) {
    const a: Aceptacion = {
      formulario: datos.formulario,
      version: VERSION_FORMULARIOS,
      aceptadoEn: new Date().toISOString(),
      ip: datos.origen.ip,
      userAgent: datos.origen.userAgent,
      terminos: { aceptado: true, huella: huellaTexto(datos.politicas.terminos), textoBase: datos.politicas.base.includes('terminos') },
      privacidad: { aceptado: true, huella: huellaTexto(datos.politicas.privacidad), textoBase: datos.politicas.base.includes('privacidad') },
      referencia: { tipo: datos.referenciaTipo, id: datos.referenciaId },
    };
    return this.registros.crear(empresaId, 'ACEPTACION', randomUUID(), a, { referenciaId: `${datos.referenciaTipo}:${datos.referenciaId}`.slice(0, 64) }, tx);
  }

  async listar(empresaId: number, limite = 1000) {
    const filas = await this.registros.listar(empresaId, 'ACEPTACION', {}, Math.min(Math.max(1, limite), 5000));
    return filas.map((r) => {
      const a = this.registros.abrir<Aceptacion>(r);
      return { id: r.id, creadoEn: r.creadoEn, ...a };
    });
  }

  async texto(empresaId: number, huella: string) {
    if (!/^[a-f\d]{64}$/.test(huella)) throw new BadRequestException('Huella inválida');
    const r = await this.registros.buscar(empresaId, 'DOC_LEGAL', huella);
    return r ? { huella, ...(r.datos as { tipo: string; texto: string; guardadoEn: string }) } : null;
  }
}
