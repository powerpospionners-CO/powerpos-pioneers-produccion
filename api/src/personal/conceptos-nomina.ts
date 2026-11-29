import { BadRequestException } from '@nestjs/common';

// Identificadores internos de PowerPOS, no códigos DIAN ni códigos de otro empleador.
export const CONCEPTOS_NOMINA = [
  { codigo: 'SAL001', nombre: 'Salario básico', tipo: 'DEVENGADO', unidad: 'DIA', activo: true },
  { codigo: 'TRA001', nombre: 'Auxilio de transporte', tipo: 'DEVENGADO', unidad: 'DIA', activo: true },
  { codigo: 'EXT001', nombre: 'Horas extras', tipo: 'DEVENGADO', unidad: 'HORA', activo: true },
  { codigo: 'VAC001', nombre: 'Vacaciones', tipo: 'DEVENGADO', unidad: 'DIA', activo: true },
  { codigo: 'CES001', nombre: 'Cesantías', tipo: 'DEVENGADO', unidad: 'DIA', activo: true },
  { codigo: 'INT001', nombre: 'Intereses de cesantías', tipo: 'DEVENGADO', unidad: 'DIA', activo: true },
  { codigo: 'PRI001', nombre: 'Prima de servicios', tipo: 'DEVENGADO', unidad: 'DIA', activo: true },
  { codigo: 'SALUD', nombre: 'Salud del trabajador (4%)', tipo: 'DEDUCCION', unidad: '', codigoLegal: 'SALUD', activo: true },
  { codigo: 'PENSION', nombre: 'Pensión del trabajador (4%)', tipo: 'DEDUCCION', unidad: '', codigoLegal: 'PENSION', activo: true },
];

export function validarCatalogoNomina(lista: any) {
  if (!Array.isArray(lista) || !lista.length || lista.length > 100) throw new BadRequestException('El catálogo debe tener entre 1 y 100 conceptos');
  const codigos = new Set(), legales = new Set();
  const conceptos = lista.map(c => {
    if (!c || typeof c !== 'object') throw new BadRequestException('Concepto inválido');
    const codigo = typeof c.codigo === 'string' ? c.codigo.trim().toUpperCase() : '';
    if (!/^[A-Z][A-Z0-9_-]{1,11}$/.test(codigo) || codigos.has(codigo)) throw new BadRequestException('Usa códigos únicos de 2 a 12 letras, números, guiones o guiones bajos');
    codigos.add(codigo);
    if (!['DEVENGADO', 'DEDUCCION'].includes(c.tipo) || !['', 'DIA', 'HORA', 'UNIDAD'].includes(c.unidad || '') || typeof c.nombre !== 'string' || !c.nombre.trim() || c.nombre.length > 200)
      throw new BadRequestException('Revisa el tipo, nombre y unidad del concepto');
    if (c.codigoLegal) {
      if (!['SALUD', 'PENSION'].includes(c.codigoLegal) || c.tipo !== 'DEDUCCION' || legales.has(c.codigoLegal)) throw new BadRequestException('No repitas ni cambies el tipo de los aportes legales');
      legales.add(c.codigoLegal);
    }
    return { codigo, nombre: c.codigoLegal ? (c.codigoLegal === 'SALUD' ? 'Salud del trabajador (4%)' : 'Pensión del trabajador (4%)') : c.nombre.trim(), tipo: c.tipo, unidad: c.unidad || '', activo: c.activo !== false, ...(c.codigoLegal ? { codigoLegal: c.codigoLegal } : {}) };
  });
  if (legales.size !== 2) throw new BadRequestException('Conserva los conceptos de salud y pensión del asistente');
  return conceptos;
}

export function aplicarCatalogoNomina(conceptos: any, catalogo: any[]) {
  if (!Array.isArray(conceptos)) return conceptos;
  return conceptos.map(c => {
    if (!c.codigo) return c; // Compatibilidad con clientes y períodos anteriores.
    const encontrado = catalogo.find(x => x.codigo === String(c.codigo).trim().toUpperCase() && x.activo);
    if (!encontrado || encontrado.tipo !== c.tipo || (c.codigoLegal && c.codigoLegal !== encontrado.codigoLegal))
      throw new BadRequestException('Selecciona un concepto activo del catálogo de esta empresa');
    return { ...c, codigo: encontrado.codigo, nombre: encontrado.nombre, unidad: encontrado.unidad, codigoLegal: encontrado.codigoLegal };
  });
}
