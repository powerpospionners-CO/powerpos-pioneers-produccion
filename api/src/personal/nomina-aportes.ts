import { BadRequestException } from '@nestjs/common';
import { centavos } from './personal.reglas';

// Asistente para un dependiente ordinario. El responsable confirma el IBC del
// período; no se deduce del total pagado ni del auxilio de transporte.
export function prepararAportes(d: any) {
  const base = centavos(d.baseCotizacion);
  if (base <= 0) throw new BadRequestException('Indica el IBC del período, sin auxilio de transporte');
  return ['SALUD', 'PENSION'].map((codigoLegal) => ({
    tipo: 'DEDUCCION',
    codigoLegal,
    nombre: codigoLegal === 'SALUD' ? 'Salud del trabajador (4%)' : 'Pensión del trabajador (4%)',
    monto: (Math.round(base * 4 / 100) / 100).toFixed(2),
    baseCotizacion: (base / 100).toFixed(2),
    fundamento: `Aporte del trabajador dependiente: 4% del IBC del período COP ${(base / 100).toFixed(2)}. Ley 100 de 1993, ${codigoLegal === 'SALUD' ? 'artículo 204' : 'artículo 20 (modificado por Ley 797 de 2003)'}.`,
    soporteId: '',
  }));
}
