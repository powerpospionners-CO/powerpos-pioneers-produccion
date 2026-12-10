import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from 'node:crypto';

export const hash = (valor: string | Buffer) =>
  createHash('sha256').update(valor).digest('hex');
export const indiceEmpleado = (documento: string) =>
  createHmac('sha256', clavePersonal())
    .update('personal-identificacion:' + documento)
    .digest('hex');
export function texto(valor: unknown, campo: string, max = 200) {
  if (
    typeof valor !== 'string' ||
    !valor.trim() ||
    valor.trim().length > max ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(valor)
  )
    throw new BadRequestException(`Revisa ${campo}`);
  return valor.trim();
}
export function fecha(valor: unknown) {
  const s = texto(valor, 'fecha', 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    throw new BadRequestException('Fecha inválida');
  return s;
}
export function centavos(valor: unknown) {
  if (!/^(0|[1-9]\d{0,8})(\.\d{1,2})?$/.test(String(valor)))
    throw new BadRequestException('Importe inválido: usa hasta dos decimales');
  return Math.round(Number(valor) * 100);
}
export function clavePersonal() {
  const clave = process.env.PERSONAL_ENCRYPTION_KEY || '';
  if (!/^[a-fA-F0-9]{64}$/.test(clave))
    throw new ServiceUnavailableException(
      'Personal requiere configurar su clave privada de cifrado',
    );
  return Buffer.from(clave, 'hex');
}
export function cifrar(datos: unknown, identidad: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', clavePersonal(), iv);
  c.setAAD(Buffer.from(identidad));
  const contenido = Buffer.concat([
    c.update(JSON.stringify(datos), 'utf8'),
    c.final(),
  ]);
  return {
    v: 1,
    iv: iv.toString('base64'),
    tag: c.getAuthTag().toString('base64'),
    contenido: contenido.toString('base64'),
  };
}
export function descifrar(datos: any, identidad: string): any {
  try {
    const c = createDecipheriv(
      'aes-256-gcm',
      clavePersonal(),
      Buffer.from(datos.iv, 'base64'),
    );
    c.setAAD(Buffer.from(identidad));
    c.setAuthTag(Buffer.from(datos.tag, 'base64'));
    return JSON.parse(
      Buffer.concat([
        c.update(Buffer.from(datos.contenido, 'base64')),
        c.final(),
      ]).toString('utf8'),
    );
  } catch {
    throw new ServiceUnavailableException(
      'No se pudo verificar la integridad del expediente privado',
    );
  }
}
export const identidad = (r: any) =>
  `${r.empresaId}:${r.sucursalId}:${r.tipo}:${r.id}:${r.estado}:${r.version}:${r.referenciaId || ''}:${r.llave || ''}:${r.creadoPor}`;
export const hoy = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export function validarPeriodo(d: any) {
  const desde = fecha(d.desde),
    hasta = fecha(d.hasta);
  if (desde > hasta || Date.parse(hasta) - Date.parse(desde) > (d.tipoPeriodo === 'PRIMA' ? 183 : 31) * 86400000)
    throw new BadRequestException('El periodo debe ser de hasta 32 días');
  if (
    !Array.isArray(d.conceptos) ||
    !d.conceptos.length ||
    d.conceptos.length > 60
  )
    throw new BadRequestException('Agrega los conceptos de la nómina');
  const legales = new Set<string>();
  const conceptos = d.conceptos.map((c: any) => {
    if (!['DEVENGADO', 'DEDUCCION'].includes(c.tipo))
      throw new BadRequestException('Tipo de concepto inválido');
    let montoCentavos: number;
    try { montoCentavos = centavos(c.monto); }
    catch { throw new BadRequestException(`Revisa el importe de "${String(c.nombre || 'un concepto').slice(0, 60)}": escribe solo números, sin puntos ni signos`); }
    if (montoCentavos <= 0)
      throw new BadRequestException(
        'Cada concepto debe tener un importe positivo',
      );
    const codigo = c.codigo === undefined || c.codigo === '' ? undefined : texto(c.codigo, 'código', 12).toUpperCase();
    if (codigo && !/^[A-Z][A-Z0-9_-]{1,11}$/.test(codigo)) throw new BadRequestException('Código de concepto inválido');
    const cantidad = c.cantidad === undefined || c.cantidad === '' ? undefined : Number(c.cantidad);
    if (cantidad !== undefined && (!['number', 'string'].includes(typeof c.cantidad) || !Number.isFinite(cantidad) || cantidad < 0 || cantidad > 99999 || Math.abs(cantidad * 1000 - Math.round(cantidad * 1000)) > 0.00001))
      throw new BadRequestException('Usa una cantidad válida con máximo tres decimales');
    if (c.unidad && !['HORA', 'DIA', 'UNIDAD'].includes(c.unidad)) throw new BadRequestException('Unidad de concepto inválida');
    let legal: any = null;
    if (c.codigoLegal !== undefined) {
      if (c.tipo !== 'DEDUCCION' || !['SALUD', 'PENSION'].includes(c.codigoLegal) || legales.has(c.codigoLegal))
        throw new BadRequestException('Aporte legal inválido o duplicado');
      const base = centavos(c.baseCotizacion);
      if (base <= 0 || montoCentavos !== Math.round(base * 4 / 100))
        throw new BadRequestException('El aporte del trabajador debe corresponder al 4% del IBC del período');
      legales.add(c.codigoLegal);
      legal = {
        codigoLegal: c.codigoLegal, baseCotizacionCentavos: base,
        fundamento: `Aporte del trabajador dependiente: 4% del IBC del período COP ${(base / 100).toFixed(2)}. Ley 100 de 1993, ${c.codigoLegal === 'SALUD' ? 'artículo 204' : 'artículo 20 (modificado por Ley 797 de 2003)'}.`,
      };
    }
    return {
      tipo: c.tipo,
      nombre: legal ? (c.codigoLegal === 'SALUD' ? 'Salud del trabajador (4%)' : 'Pensión del trabajador (4%)') : texto(c.nombre, 'concepto'),
      montoCentavos,
      ...(codigo ? { codigo } : {}),
      ...(cantidad !== undefined ? { cantidad } : {}),
      ...(c.unidad ? { unidad: c.unidad } : {}),
      ...(legal ? legal : c.tipo === 'DEDUCCION'
        ? {
            fundamento: texto(c.fundamento, 'fundamento de la deducción', 1000),
            soporteId: texto(
              c.soporteId,
              'soporte de autorización o fundamento',
              36,
            ),
          }
        : {}),
    };
  });
  const totalCentavos = conceptos.reduce(
    (n: number, c: any) =>
      n + (c.tipo === 'DEVENGADO' ? 1 : -1) * c.montoCentavos,
    0,
  );
  if (totalCentavos <= 0)
    throw new BadRequestException('El neto debe ser positivo');
  if (d.revisado !== true)
    throw new BadRequestException(
      'Confirma la revisión de los conceptos y deducciones por el responsable de nómina',
    );
  return {
    desde,
    hasta,
    ...(d.tipoPeriodo === 'PRIMA' ? { tipoPeriodo: 'PRIMA', prima: d.prima } : {}),
    conceptos,
    totalCentavos,
    fechaProgramada: fecha(d.fechaProgramada),
    revisado: true,
  };
}
