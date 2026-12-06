import QRCode = require('qrcode');
import { codificarLogoEscPos } from './logo-escpos';

/**
 * Recibo del cliente en bloques: el mismo diseño sale en la impresora (ESC/POS) y en la vista previa
 * de Configuración, así lo que la empresa ve es lo que se imprime.
 */
export type Bloque =
  | { t: 'texto'; texto: string; negrita?: boolean; grande?: boolean; centro?: boolean }
  | { t: 'raya'; c: string }
  | { t: 'logo' }
  | { t: 'qr'; datos: string; leyenda: string };

export type DatosRecibo = {
  empresa: { nombre?: string | null; nit?: string | null; direccion?: string | null; telefono?: string | null; tipoNegocio?: string | null } | null;
  ancho: number;
  logo: boolean;
  iva: Array<[string, number]>;
  qr?: { datos: string; leyenda: string } | null;
  mensajeFinal?: string;
  mensajeFe?: string;
};

export const sinAcentos = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e\n]/g, ' ');
const moneda = (v: number) => (v < 0 ? '-' : '') + '$' + Math.round(Math.abs(v)).toLocaleString('es-CO');
const cantidad = (v: number) => (Number.isInteger(v) ? String(v) : v.toLocaleString('es-CO', { maximumFractionDigits: 3 }));

/** Fecha de la venta en hora de Colombia (no la de imprimir: una reimpresión conserva su fecha). */
export function fechaRecibo(valor: unknown) {
  const d = valor ? new Date(valor as string) : new Date();
  const f = Number.isNaN(d.getTime()) ? new Date() : d;
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
      .formatToParts(f).map((p) => [p.type, p.value]),
  );
  const periodo = /p/i.test(partes.dayPeriod || '') ? 'p. m.' : 'a. m.';
  return `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute} ${periodo}`;
}

export function envolver(texto: string, ancho: number, sangria = '') {
  const salida: string[] = [];
  for (const parrafo of sinAcentos(texto).split('\n')) {
    let resto = parrafo.replace(/\s+/g, ' ').trim();
    if (!resto) continue;
    while (resto) {
      const espacio = ancho - sangria.length;
      let corte = resto.length > espacio ? resto.lastIndexOf(' ', espacio) : resto.length;
      if (corte <= 0) corte = espacio;
      salida.push(sangria + resto.slice(0, corte));
      resto = resto.slice(corte).trimStart();
    }
  }
  return salida;
}

/** Primera línea completa y las siguientes con sangría: un nombre largo no parece otro producto. */
export function colgante(texto: string, ancho: number, sangria = '    ') {
  const [primera, ...resto] = envolver(texto, ancho);
  if (!primera) return [];
  return [primera, ...(resto.length ? envolver(resto.join(' '), ancho, sangria) : [])];
}

const columnas = (izq: string, der: string, ancho: number) =>
  izq + ' '.repeat(Math.max(1, ancho - izq.length - der.length)) + der;

export function armarRecibo(pedido: any, d: DatosRecibo): Bloque[] {
  const { ancho } = d;
  const b: Bloque[] = [];
  const texto = (v: string, o: Omit<Extract<Bloque, { t: 'texto' }>, 't' | 'texto'> = {}) => b.push({ t: 'texto', texto: v, ...o });
  const centro = (v: string, o: { negrita?: boolean; grande?: boolean } = {}) =>
    envolver(v, o.grande ? Math.floor(ancho / 2) : ancho).forEach((l) => texto(l, { ...o, centro: true }));
  const monto = (etiqueta: string, valor: number, o: { negrita?: boolean } = {}) => texto(columnas(sinAcentos(etiqueta), moneda(valor), ancho), o);
  const raya = (c: string) => b.push({ t: 'raya', c });

  const e = d.empresa || {};
  const restaurante = e.tipoNegocio === 'RESTAURANTE';
  if (d.logo) b.push({ t: 'logo' });
  centro(String(e.nombre || 'MI EMPRESA').toUpperCase(), { negrita: true, grande: true });
  if (e.nit) centro(`NIT ${e.nit}`);
  if (e.direccion) centro(String(e.direccion));
  if (e.telefono) centro(`Tel. ${e.telefono}`);
  raya('=');

  const fecha = fechaRecibo(pedido.creadoEn);
  const titulo = `${restaurante ? 'PEDIDO' : 'VENTA'} ${sinAcentos(pedido.numero ?? '')}`.trim();
  if (titulo.length + fecha.length + 1 <= ancho) texto(columnas(titulo, fecha, ancho), { negrita: true });
  else { texto(titulo, { negrita: true }); texto(fecha); }
  if (pedido.usuario?.nombre) envolver(`Atendio: ${pedido.usuario.nombre}`, ancho).forEach((l) => texto(l));
  if (pedido.cliente?.nombre) envolver(`Cliente: ${pedido.cliente.nombre}`, ancho).forEach((l) => texto(l));
  raya('-');

  let unidades = 0;
  for (const det of pedido.detalles || []) {
    const cant = Number(det.cantidad ?? 1) || 1;
    unidades += cant;
    const sub = Number(det.subtotal ?? Number(det.precioUnitario ?? det.precio ?? 0) * cant);
    const base = det.producto?.nombre || 'Producto';
    const nombre = [base, det.varianteSabor].filter(Boolean).join(' - ') + (det.presentacionNombre ? ` (${det.presentacionNombre})` : '');
    // El nombre completo, sin recortar; el precio va debajo para que la columna no se mueva.
    colgante(`${cantidad(cant)} x ${nombre}`, ancho).forEach((l) => texto(l, { negrita: true }));
    if (det.exclusiones?.length) envolver(`Sin: ${det.exclusiones.join(', ')}`, ancho, '    ').forEach((l) => texto(l));
    if (det.adicionales?.length)
      envolver(`Adic: ${det.adicionales.map((a: any) => (Number(a.cantidad) > 1 ? `${a.nombre} x${a.cantidad}` : a.nombre)).join(', ')}`, ancho, '    ').forEach((l) => texto(l));
    if (det.observacion) envolver(`Nota: ${det.observacion}`, ancho, '    ').forEach((l) => texto(l));
    const unitario = cant !== 1 && sub ? `    ${moneda(sub / cant)} c/u` : '';
    texto(columnas(unitario, moneda(sub), ancho));
  }
  raya('-');

  const total = Number(pedido.total ?? 0);
  const descuento = Number(pedido.descuento ?? 0);
  const lineas = (pedido.detalles || []).length;
  if (lineas) texto(`${cantidad(unidades)} ${unidades === 1 ? 'articulo' : 'articulos'}`);
  if (descuento > 0) {
    monto('Subtotal', Number(pedido.subtotal ?? total + descuento));
    monto('Descuento', -descuento);
  }
  for (const [etiqueta, valor] of d.iva) monto(etiqueta, valor);
  // El total en letra doble: es lo que el cliente busca primero.
  raya('*');
  texto(columnas('TOTAL', moneda(total), Math.floor(ancho / 2)), { negrita: true, grande: true });
  raya('*');
  const propina = Number(pedido.propina?.monto ?? 0);
  if (propina > 0) {
    monto(`Propina voluntaria (${sinAcentos(pedido.propina.metodoPago || '').toLowerCase()})`, propina);
    monto('TOTAL CON PROPINA', total + propina, { negrita: true });
  }

  const pagos = Array.isArray(pedido.pagos) ? pedido.pagos : [];
  if (pedido.metodoPago === 'CREDITO') {
    texto('A CREDITO - PENDIENTE DE COBRO', { negrita: true });
    for (const abono of pedido.abonosCredito || []) monto(`Abono ${abono.metodoPago}`, Number(abono.monto));
    if (pedido.cuentaCredito) monto('SALDO PENDIENTE', Number(pedido.cuentaCredito.saldo), { negrita: true });
  } else if (pagos.length > 1) for (const p of pagos) monto(String(p.metodoPago), Number(p.monto));
  else if (pedido.metodoPago) texto(`Pago: ${sinAcentos(pedido.metodoPago)}`);
  const cambio = Number(pedido.cambio ?? 0);
  if (cambio > 0) {
    const efectivo = Number(
      pagos.find((p: any) => p.metodoPago === 'EFECTIVO')?.monto ??
        (pedido.abonosCredito || []).find((p: any) => p.metodoPago === 'EFECTIVO')?.monto ??
        total,
    );
    const propinaEfectivo = pedido.propina?.metodoPago === 'EFECTIVO' ? propina : 0;
    monto('Recibido', efectivo + propinaEfectivo + cambio);
    monto('Cambio', cambio, { negrita: true });
  }
  if (pedido.observacion) {
    raya('-');
    envolver(`Nota: ${pedido.observacion}`, ancho).forEach((l) => texto(l));
  }

  raya('=');
  centro('GRACIAS POR SU COMPRA', { negrita: true });
  if (d.mensajeFinal) envolver(d.mensajeFinal, ancho).forEach((l) => texto(l, { centro: true }));
  else centro('Vuelva pronto');
  if (d.qr?.datos) b.push({ t: 'qr', datos: d.qr.datos, leyenda: d.qr.leyenda });
  if (d.mensajeFe) { texto(''); centro(d.mensajeFe); }
  return b;
}

/** Líneas tal como salen en el papel, para la vista previa. */
export function reciboEnTexto(bloques: Bloque[], ancho: number) {
  return bloques.map((x) => {
    if (x.t === 'raya') return { tipo: 'texto' as const, texto: x.c.repeat(ancho) };
    if (x.t === 'texto') {
      const cols = x.grande ? Math.floor(ancho / 2) : ancho;
      const v = x.texto.slice(0, cols);
      const texto = x.centro ? ' '.repeat(Math.max(0, Math.floor((cols - v.length) / 2))) + v : v;
      return { tipo: 'texto' as const, texto, negrita: !!x.negrita, grande: !!x.grande };
    }
    if (x.t === 'qr') return { tipo: 'qr' as const, datos: x.datos, leyenda: x.leyenda };
    return { tipo: 'logo' as const };
  });
}

/** Código QR dibujado como imagen, igual que el logo: funciona en cualquier impresora que ya imprime el logo. */
export function qrEscPos(datos: string, anchoPapel: number) {
  const qr = QRCode.create(datos, { errorCorrectionLevel: 'M' });
  const modulos = qr.modules.size;
  const margen = 4;
  const total = modulos + margen * 2;
  // Unos 2,5 cm en 58 mm y 3 cm en 80 mm: se lee bien con cualquier celular.
  const escala = Math.max(2, Math.min(8, Math.floor((anchoPapel === 80 ? 200 : 168) / total)));
  const lado = total * escala;
  const px = new Uint8Array(lado * lado).fill(255);
  for (let y = 0; y < modulos; y++)
    for (let x = 0; x < modulos; x++)
      if (qr.modules.get(y, x))
        for (let dy = 0; dy < escala; dy++)
          px.fill(0, (y + margen) * escala * lado + dy * lado + (x + margen) * escala, (y + margen) * escala * lado + dy * lado + (x + margen + 1) * escala);
  return codificarLogoEscPos(px, lado, lado);
}

const ESC = {
  negrita: (on: boolean) => Buffer.from([0x1b, 0x45, on ? 1 : 0]),
  grande: (on: boolean) => Buffer.from([0x1d, 0x21, on ? 0x11 : 0]),
  centro: (on: boolean) => Buffer.from([0x1b, 0x61, on ? 1 : 0]),
};

export function reciboEscPos(bloques: Bloque[], ancho: number, logo: Buffer, anchoPapel: number): Buffer {
  const partes: Buffer[] = [Buffer.from('\n')];
  const ascii = (v: string) => Buffer.from(sinAcentos(v), 'ascii');
  for (const x of bloques) {
    if (x.t === 'logo') { if (logo.length) partes.push(logo, Buffer.from('\n')); continue; }
    if (x.t === 'raya') { partes.push(ascii(x.c.repeat(ancho) + '\n')); continue; }
    if (x.t === 'qr') {
      try {
        partes.push(Buffer.from('\n'), qrEscPos(x.datos, anchoPapel));
        if (x.leyenda) envolver(x.leyenda, ancho).forEach((l) => partes.push(ESC.centro(true), ascii(l + '\n'), ESC.centro(false)));
      } catch { /* Un enlace inválido no impide imprimir el recibo. */ }
      continue;
    }
    if (x.negrita) partes.push(ESC.negrita(true));
    if (x.grande) partes.push(ESC.grande(true));
    if (x.centro) partes.push(ESC.centro(true));
    partes.push(ascii(x.texto + '\n'));
    if (x.centro) partes.push(ESC.centro(false));
    if (x.grande) partes.push(ESC.grande(false));
    if (x.negrita) partes.push(ESC.negrita(false));
  }
  partes.push(Buffer.from('\n'));
  return Buffer.concat(partes);
}
