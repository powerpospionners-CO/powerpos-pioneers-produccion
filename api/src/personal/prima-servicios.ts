import { BadRequestException } from '@nestjs/common';
import { centavos, fecha } from './personal.reglas';

// Convención laboral 30/360; las novedades deben revisarse antes de emitir.
export function diasPrima(desde: string, hasta: string) {
  const [y, m, d] = desde.split('-').map(Number);
  const [yy, mm, dd] = hasta.split('-').map(Number);
  return Math.min(180, (yy - y) * 360 + (mm - m) * 30 + Math.min(dd, 30) - Math.min(d, 30) + 1);
}
export function prepararPrima(d: any, empleado: any) {
  const desde = fecha(d.desde), hasta = fecha(d.hasta);
  if (desde > hasta || desde.slice(0, 4) !== hasta.slice(0, 4) || (Number(desde.slice(5, 7)) <= 6) !== (Number(hasta.slice(5, 7)) <= 6))
    throw new BadRequestException('La prima debe corresponder a un solo semestre');
  if (desde < empleado.ingreso) throw new BadRequestException('La prima no puede comenzar antes del ingreso');
  const maximo = diasPrima(desde, hasta);
  const dias = Number(d.dias);
  if (typeof d.dias === 'boolean' || !Number.isInteger(dias) || dias < 1 || dias > maximo)
    throw new BadRequestException(`Revisa los días de prima: entre 1 y ${maximo}`);
  const salarioCentavos = centavos(d.salarioBase), transporteCentavos = centavos(d.auxilioTransporte), otrosCentavos = centavos(d.otrosSalariales);
  if (salarioCentavos <= 0) throw new BadRequestException('La base salarial debe ser positiva');
  const baseCentavos = salarioCentavos + transporteCentavos + otrosCentavos;
  const montoCentavos = Math.round(baseCentavos * dias / 360);
  if (montoCentavos <= 0) throw new BadRequestException('El valor de la prima debe ser positivo');
  return { tipoPeriodo: 'PRIMA', prima: { salarioCentavos, transporteCentavos, otrosCentavos, baseCentavos, dias, divisor: 360 }, desde, hasta,
    fechaProgramada: fecha(d.fechaProgramada), revisado: d.revisado,
    conceptos: [{ tipo: 'DEVENGADO', nombre: 'Prima de servicios', cantidad: dias, unidad: 'DIA', monto: (montoCentavos / 100).toFixed(2) }] };
}
export function seCruzanPeriodos(p: any, d: any) {
  return (p.tipoPeriodo || 'NOMINA') === (d.tipoPeriodo || 'NOMINA') && p.desde <= d.hasta && p.hasta >= d.desde;
}
