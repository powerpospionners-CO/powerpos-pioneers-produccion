import { BadRequestException } from '@nestjs/common';
import { randomInt } from 'node:crypto';

// Tarjetas de regalo: la venta de la tarjeta es un anticipo (entra a caja, no es venta);
// la venta se registra cuando se redime, pagada con el medio TARJETA_REGALO.
export const MEDIO_TARJETA = 'TARJETA_REGALO';
export const MEDIOS_EMISION = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'NEQUI', 'DAVIPLATA'];
export const MONTO_MINIMO = 5000;
export const MONTO_MAXIMO = 2000000;
// Vigencia mínima de un año, como exige la autoridad de consumo para bonos y tarjetas prepago.
export const DIAS_VIGENCIA = 365;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const dinero = (n: number) => Math.round(n * 100) / 100;

export function generarCodigo() {
  const c = Array.from({ length: 8 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

// Acepta el código con o sin guion, en minúsculas o con espacios.
export function normalizarCodigo(valor: unknown) {
  const limpio = typeof valor === 'string' ? valor.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  if (limpio.length !== 8 || [...limpio].some((ch) => !ALFABETO.includes(ch))) throw new BadRequestException('El código de la tarjeta de regalo no es válido');
  return `${limpio.slice(0, 4)}-${limpio.slice(4)}`;
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validarEmision(body: any) {
  const monto = Number(body?.monto);
  if (!Number.isInteger(monto) || monto < MONTO_MINIMO || monto > MONTO_MAXIMO) throw new BadRequestException(`El valor debe ser un número entero entre $${MONTO_MINIMO.toLocaleString('es-CO')} y $${MONTO_MAXIMO.toLocaleString('es-CO')}`);
  if (!MEDIOS_EMISION.includes(body?.metodoPago)) throw new BadRequestException('Elige cómo pagó el cliente la tarjeta');
  const clave = typeof body?.claveIdempotencia === 'string' ? body.claveIdempotencia.slice(0, 100) : '';
  if (clave.length < 8) throw new BadRequestException('Falta la clave de la operación');
  return { monto, metodoPago: body.metodoPago as string, clave, para: texto(body?.para, 60), de: texto(body?.de, 60), mensaje: texto(body?.mensaje, 160) };
}

// Lote de tarjetas en blanco para mandar a imprimir: no valen nada hasta que se activan en la caja.
export const MAX_LOTE = 1000;
export function validarLote(body: any) {
  const cantidad = Number(body?.cantidad);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_LOTE) throw new BadRequestException(`La cantidad debe ser un número entero entre 1 y ${MAX_LOTE}`);
  const fijo = body?.valorFijo === null || body?.valorFijo === undefined || body?.valorFijo === '' ? null : Number(body.valorFijo);
  if (fijo !== null && (!Number.isInteger(fijo) || fijo < MONTO_MINIMO || fijo > MONTO_MAXIMO)) throw new BadRequestException(`El valor impreso debe estar entre $${MONTO_MINIMO.toLocaleString('es-CO')} y $${MONTO_MAXIMO.toLocaleString('es-CO')}, o dejarse vacío para valor libre`);
  const clave = typeof body?.claveIdempotencia === 'string' ? body.claveIdempotencia.slice(0, 64) : '';
  if (clave.length < 8) throw new BadRequestException('Falta la clave de la operación');
  return { cantidad, valorFijo: fijo, nombre: texto(body?.nombre, 60), clave };
}

export const venceEn =(emitida: Date) => new Date(emitida.getTime() + DIAS_VIGENCIA * 86400000);
export const vencida = (datos: { vence?: string }, ahora = new Date()) => !!datos?.vence && new Date(datos.vence).getTime() < ahora.getTime();

// Parte de la venta pagada con tarjeta; en una venta solo se admite una tarjeta.
export function montoConTarjeta(pagos: { metodoPago: string; monto: number }[]) {
  return dinero(pagos.filter((p) => p.metodoPago === MEDIO_TARJETA).reduce((s, p) => s + p.monto, 0));
}

export type ResumenTarjetasCaja = { total: number; efectivo: number; cantidad: number; porMetodo: { metodo: string; total: number }[] };
export const SIN_TARJETAS: ResumenTarjetasCaja = { total: 0, efectivo: 0, cantidad: 0, porMetodo: [] };

// Tarjetas vendidas en la caja (sin las anuladas): lo cobrado en efectivo queda en el cajón.
export function resumirVentasCaja(filas: { metodoPago: string | null; monto: unknown; estado: string }[]): ResumenTarjetasCaja {
  const validas = filas.filter((f) => f.estado === 'ACTIVA');
  const porMetodo = new Map<string, number>();
  for (const f of validas) porMetodo.set(f.metodoPago || 'EFECTIVO', dinero((porMetodo.get(f.metodoPago || 'EFECTIVO') || 0) + Number(f.monto)));
  return {
    total: dinero(validas.reduce((s, f) => s + Number(f.monto), 0)),
    efectivo: porMetodo.get('EFECTIVO') || 0,
    cantidad: validas.length,
    porMetodo: [...porMetodo].map(([metodo, total]) => ({ metodo, total })),
  };
}
