import { ConflictException } from '@nestjs/common';

// Se ejecuta dentro de la misma transacción del expediente. Las referencias
// públicas de Administración no contienen nombres ni identificaciones laborales.
export async function crearCuentasNomina(tx: any, a: any, periodo: any) {
  const d = periodo.datos;
  const crear = async (documento: string, montoCentavos: number, tercero: string) => {
    const cuenta = await tx.cuentaAdministrativa.create({ data: {
      empresaId: a.empresaId, sucursalId: a.sucursalId, usuarioId: a.id,
      tipo: 'PAGAR', categoria: 'NOMINA', tercero, documento,
      descripcion: `Obligación laboral ${d.desde} a ${d.hasta}; referencia privada ${periodo.id}`,
      monto: montoCentavos / 100, saldo: montoCentavos / 100,
      vencimiento: new Date(`${d.fechaProgramada}T23:59:59.999-05:00`),
    } });
    return cuenta.id;
  };
  const cuentaNetoId = await crear(`personal-neto:${periodo.id}`, d.totalCentavos, 'Neto laboral · expediente privado');
  const cuentasDeduccionesIds: number[] = [];
  for (const [i, c] of d.conceptos.entries()) {
    if (c.tipo === 'DEDUCCION') cuentasDeduccionesIds.push(await crear(`personal-deduccion:${periodo.id}:${i}`, c.montoCentavos, 'Deducción laboral por entregar · expediente privado'));
  }
  return { cuentaNetoId, cuentasDeduccionesIds };
}

export async function abonarNetoNomina(tx: any, a: any, periodo: any, movimientoId: number, montoCentavos: number, clave: string) {
  const id = periodo.datos.cuentaNetoId;
  // Los pagos históricos conservan el flujo que tenían al ser emitidos.
  if (!id) return;
  const cuenta = await tx.cuentaAdministrativa.findFirst({ where: { id, empresaId: a.empresaId, sucursalId: a.sucursalId, documento: `personal-neto:${periodo.id}`, tipo: 'PAGAR' } });
  const saldoEsperado = periodo.datos.totalCentavos - periodo.datos.pagadoCentavos;
  if (!cuenta || cuenta.anulada || Math.round(Number(cuenta.saldo) * 100) !== saldoEsperado || montoCentavos > saldoEsperado)
    throw new ConflictException('La cuenta por pagar de nómina requiere conciliación; no se registró otro pago');
  await tx.abonoAdministrativo.create({ data: { cuentaId: id, usuarioId: a.id, monto: montoCentavos / 100, referencia: `Pago laboral ${periodo.id}`, clave: `personal:${clave}`, movimientoId } });
  await tx.cuentaAdministrativa.update({ where: { id }, data: { saldo: { decrement: montoCentavos / 100 } } });
}
