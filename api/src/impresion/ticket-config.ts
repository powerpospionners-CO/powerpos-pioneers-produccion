import { BadRequestException } from '@nestjs/common';

/** Cómo se ve el recibo del cliente. Se guarda en tiendaConfig.ticket y nunca se publica en la tienda. */
export type TicketConfig = {
  anchoPapel: 58 | 80;
  logo: boolean;
  /** tienda: lleva a la tienda en línea; enlace: a cualquier dirección; opinion: califica la visita. */
  qr: 'tienda' | 'enlace' | 'opinion' | 'ninguno';
  qrEnlace: string;
  qrLeyenda: string;
  /** Enlace para dejar reseña en Google Maps; se ofrece tras calificar con el QR de opinión. */
  resenaGoogle: string;
  mensajeFinal: string;
  mensajeFe: boolean;
};

// Valores con los que cada empresa ya venía imprimiendo: Enchila en 80 mm con mensaje de fe.
export function ticketPorDefecto(empresaId: number): TicketConfig {
  return {
    anchoPapel: empresaId === 2 || empresaId === 1 ? 80 : 58,
    logo: true,
    qr: 'tienda',
    qrEnlace: '',
    qrLeyenda: 'Escanea y pide desde tu celular',
    resenaGoogle: '',
    mensajeFinal: '',
    mensajeFe: empresaId === 1 || empresaId === 2,
  };
}

const QR_VALIDOS = ['tienda', 'enlace', 'opinion', 'ninguno'];
const textoLimpio = (v: unknown, max: number) => String(v ?? '').replace(/\r/g, '').replace(/[\t ]+/g, ' ').trim().slice(0, max);
const enlaceValido = (v: string) => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

/** Lo guardado, completado con los valores por defecto. Nunca falla: un dato raro vuelve al valor por defecto. */
export function leerTicket(tiendaConfig: unknown, empresaId: number): TicketConfig {
  const base = ticketPorDefecto(empresaId);
  const t = (tiendaConfig as any)?.ticket;
  if (!t || typeof t !== 'object') return base;
  const qrEnlace = textoLimpio(t.qrEnlace, 300);
  const resenaGoogle = textoLimpio(t.resenaGoogle, 300);
  return {
    anchoPapel: t.anchoPapel === 58 || t.anchoPapel === 80 ? t.anchoPapel : base.anchoPapel,
    logo: typeof t.logo === 'boolean' ? t.logo : base.logo,
    qr: QR_VALIDOS.includes(t.qr) && !(t.qr === 'enlace' && !enlaceValido(qrEnlace)) ? t.qr : base.qr,
    qrEnlace: enlaceValido(qrEnlace) ? qrEnlace : '',
    qrLeyenda: typeof t.qrLeyenda === 'string' ? textoLimpio(t.qrLeyenda, 60) : base.qrLeyenda,
    resenaGoogle: enlaceValido(resenaGoogle) ? resenaGoogle : '',
    mensajeFinal: typeof t.mensajeFinal === 'string' ? textoLimpio(t.mensajeFinal, 240).split('\n').slice(0, 4).join('\n') : base.mensajeFinal,
    mensajeFe: typeof t.mensajeFe === 'boolean' ? t.mensajeFe : base.mensajeFe,
  };
}

/** Valida lo que manda la pantalla de configuración; rechaza con un mensaje claro. */
export function validarTicket(body: any): TicketConfig {
  if (!body || typeof body !== 'object') throw new BadRequestException('Configuración del recibo inválida');
  if (body.anchoPapel !== 58 && body.anchoPapel !== 80) throw new BadRequestException('El ancho del papel debe ser 58 u 80 mm');
  if (!QR_VALIDOS.includes(body.qr)) throw new BadRequestException('Elige qué abre el código QR');
  const qrEnlace = textoLimpio(body.qrEnlace, 300);
  if (body.qr === 'enlace' && !enlaceValido(qrEnlace)) throw new BadRequestException('El enlace del código QR debe empezar por https://');
  const resenaGoogle = textoLimpio(body.resenaGoogle, 300);
  if (resenaGoogle && !enlaceValido(resenaGoogle)) throw new BadRequestException('El enlace de reseñas de Google debe empezar por https://');
  const mensajeFinal = String(body.mensajeFinal ?? '').replace(/\r/g, '');
  if (mensajeFinal.length > 240) throw new BadRequestException('El mensaje final admite hasta 240 caracteres');
  if (mensajeFinal.split('\n').length > 4) throw new BadRequestException('El mensaje final admite hasta 4 líneas');
  if (String(body.qrLeyenda ?? '').length > 60) throw new BadRequestException('El texto junto al código QR admite hasta 60 caracteres');
  return {
    anchoPapel: body.anchoPapel,
    logo: body.logo !== false,
    qr: body.qr,
    qrEnlace: enlaceValido(qrEnlace) ? qrEnlace : '',
    qrLeyenda: textoLimpio(body.qrLeyenda, 60),
    resenaGoogle,
    mensajeFinal: mensajeFinal.split('\n').map((l) => textoLimpio(l, 240)).join('\n').trim(),
    mensajeFe: body.mensajeFe === true,
  };
}

export function urlTiendaRecibo(slug: string | null | undefined) {
  if (!slug) return '';
  const base = (process.env.TIENDA_URL_BASE || 'https://app.powerpospioneers.com/tienda').replace(/\/$/, '');
  return `${base}/${encodeURIComponent(slug)}`;
}

export function urlOpinionRecibo(slug: string | null | undefined) {
  if (!slug) return '';
  const base = (process.env.TIENDA_URL_BASE || 'https://app.powerpospioneers.com/tienda').replace(/\/tienda\/?$/, '').replace(/\/$/, '');
  return `${base}/opinion/${encodeURIComponent(slug)}`;
}
