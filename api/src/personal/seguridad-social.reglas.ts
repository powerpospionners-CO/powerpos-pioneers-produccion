import { BadRequestException } from '@nestjs/common';

// Aportes a seguridad social de un trabajador dependiente (Colombia). Tarifas vigentes:
// salud 12,5 % (8,5 % empleador + 4 % trabajador), pensión 16 % (12 % + 4 %), caja de
// compensación 4 %, ICBF 3 %, SENA 2 % y ARL según la clase de riesgo (Decreto 1772 de 1994).
// El empleador exonerado del art. 114-1 del Estatuto Tributario no paga salud, ICBF ni SENA
// por los trabajadores que devenguen menos de 10 salarios mínimos.
export const TARIFAS = { saludEmpresa: 8.5, pensionEmpresa: 12, caja: 4, icbf: 3, sena: 2, saludEmpleado: 4, pensionEmpleado: 4 };
export const TARIFA_ARL: Record<number, number> = { 1: 0.522, 2: 1.044, 3: 2.436, 4: 4.35, 5: 6.96 };

export type ConfigSeguridadSocial = { exonerada: boolean; salarioMinimoCentavos: number; riesgos: Record<string, number> };
export const CONFIG_VACIA: ConfigSeguridadSocial = { exonerada: false, salarioMinimoCentavos: 0, riesgos: {} };

export function mesValido(mes: unknown) {
  if (typeof mes !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes)) throw new BadRequestException('Selecciona un mes válido');
  return mes;
}

export function validarConfig(d: any): ConfigSeguridadSocial {
  const minimo = Number(d?.salarioMinimo);
  if (!Number.isFinite(minimo) || minimo < 0 || minimo > 100_000_000) throw new BadRequestException('Revisa el salario mínimo');
  const riesgos: Record<string, number> = {};
  for (const [id, r] of Object.entries(d?.riesgos || {})) {
    if (typeof id !== 'string' || id.length > 36) continue;
    const n = Number(r);
    if (!TARIFA_ARL[n]) throw new BadRequestException('La clase de riesgo de la ARL va de I a V');
    riesgos[id] = n;
  }
  if (Object.keys(riesgos).length > 2000) throw new BadRequestException('Demasiados empleados');
  return { exonerada: d?.exonerada === true, salarioMinimoCentavos: Math.round(minimo * 100), riesgos };
}

// En la planilla (PILA) el IBC se aproxima al peso superior y cada aporte al múltiplo de 100 superior.
export const ibcPila = (centavos: number) => Math.ceil(centavos / 100) * 100;
export const aportePila = (ibcCentavos: number, tarifa: number) => {
  if (!tarifa || ibcCentavos <= 0) return 0;
  const pesos = (ibcCentavos / 100) * tarifa / 100;
  return Math.ceil(Math.round(pesos * 1000) / 1000 / 100) * 100 * 100;
};

export type AportesEmpleado = { saludEmpresa: number; pensionEmpresa: number; arl: number; caja: number; icbf: number; sena: number; saludEmpleado: number; pensionEmpleado: number };

export function calcularAportes(ibcCentavos: number, riesgo: number, cfg: ConfigSeguridadSocial) {
  const ibc = ibcPila(ibcCentavos);
  // La exoneración solo aplica si se conoce el mínimo para comparar los 10 SMMLV.
  const exonerado = cfg.exonerada && cfg.salarioMinimoCentavos > 0 && ibc < 10 * cfg.salarioMinimoCentavos;
  const aportes: AportesEmpleado = {
    saludEmpresa: exonerado ? 0 : aportePila(ibc, TARIFAS.saludEmpresa),
    pensionEmpresa: aportePila(ibc, TARIFAS.pensionEmpresa),
    arl: aportePila(ibc, TARIFA_ARL[riesgo] ?? TARIFA_ARL[1]),
    caja: aportePila(ibc, TARIFAS.caja),
    icbf: exonerado ? 0 : aportePila(ibc, TARIFAS.icbf),
    sena: exonerado ? 0 : aportePila(ibc, TARIFAS.sena),
    saludEmpleado: aportePila(ibc, TARIFAS.saludEmpleado),
    pensionEmpleado: aportePila(ibc, TARIFAS.pensionEmpleado),
  };
  const avisos: string[] = [];
  if (cfg.salarioMinimoCentavos > 0 && ibc < cfg.salarioMinimoCentavos) avisos.push('El IBC es menor a un salario mínimo: revisa días laborados o novedades.');
  if (cfg.salarioMinimoCentavos > 0 && ibc >= 4 * cfg.salarioMinimoCentavos) avisos.push('Desde 4 salarios mínimos se suma el fondo de solidaridad pensional a cargo del trabajador (no incluido).');
  if (cfg.salarioMinimoCentavos > 0 && ibc > 25 * cfg.salarioMinimoCentavos) avisos.push('El IBC supera el tope de 25 salarios mínimos.');
  const empresa = aportes.saludEmpresa + aportes.pensionEmpresa + aportes.arl + aportes.caja + aportes.icbf + aportes.sena;
  return { ibcCentavos: ibc, exonerado, aportes, empresaCentavos: empresa, empleadoCentavos: aportes.saludEmpleado + aportes.pensionEmpleado, avisos };
}

// IBC del mes: suma de las bases de cotización que el asistente de aportes registró en los
// periodos que terminan en el mes. Sin períodos, se usa el salario mensual del empleado.
export function ibcDelMes(periodos: any[], salarioCentavos: number) {
  let base = 0;
  for (const p of periodos) {
    const salud = (p.datos?.conceptos || []).find((c: any) => c.codigoLegal === 'SALUD');
    if (salud?.baseCotizacionCentavos) base += salud.baseCotizacionCentavos;
  }
  return base > 0 ? { ibcCentavos: base, origen: 'NOMINA' as const } : { ibcCentavos: salarioCentavos, origen: 'SALARIO' as const };
}
