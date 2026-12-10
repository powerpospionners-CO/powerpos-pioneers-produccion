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

// Editar un periodo (con o sin pagos): ajusta la cuenta del neto conservando lo ya pagado y
// reemplaza las deducciones que no se han pagado. Las reemplazadas se anulan (sin borrar) para
// conservar el rastro en Administración; las ya pagadas deben quedar iguales.
export async function reemplazarCuentasNomina(tx: any, a: any, anterior: any, nuevo: any) {
  const d = nuevo.datos;
  const pagado = anterior.datos.pagadoCentavos || 0;
  const base = { empresaId: a.empresaId, sucursalId: a.sucursalId, tipo: 'PAGAR' };
  const descripcion = `Obligación laboral ${d.desde} a ${d.hasta}; referencia privada ${nuevo.id}`;
  const vencimiento = new Date(`${d.fechaProgramada}T23:59:59.999-05:00`);
  if (d.totalCentavos < pagado)
    throw new ConflictException(`Ya se pagaron $${Math.round(pagado / 100).toLocaleString('es-CO')}; el neto del periodo no puede quedar por debajo de eso`);
  // Periodos creados antes de enlazar la nómina con Administración no tienen cuenta del neto:
  // sus pagos van directo a Financiero y así siguen; solo se crean cuentas para sus deducciones.
  const antiguo = !anterior.datos.cuentaNetoId;
  const neto = antiguo ? null : await tx.cuentaAdministrativa.findFirst({ where: { ...base, id: anterior.datos.cuentaNetoId, documento: `personal-neto:${anterior.id}` } });
  if (!antiguo && !neto) throw new ConflictException('La cuenta por pagar del periodo no cuadra con sus pagos; revísala en Administración antes de editar');
  if (neto && ( neto.anulada || Math.round(Number(neto.monto) * 100) !== anterior.datos.totalCentavos || Math.round(Number(neto.saldo) * 100) !== anterior.datos.totalCentavos - pagado))
    throw new ConflictException('La cuenta por pagar del periodo no cuadra con sus pagos; revísala en Administración antes de editar');
  const ids: number[] = anterior.datos.cuentasDeduccionesIds || [];
  const deducciones: any[] = ids.length ? await tx.cuentaAdministrativa.findMany({ where: { ...base, id: { in: ids } }, include: { abonos: true } }) : [];
  if (deducciones.length !== ids.length) throw new ConflictException('Falta una cuenta de deducción del periodo; revísala en Administración');
  // Primero se valida todo y después se escribe.
  const conservadas = new Map<number, number>();
  for (const c of deducciones) {
    if (!c.abonos.length) continue;
    const i = Number(String(c.documento).split(':')[2]);
    const igual = d.conceptos[i];
    if (c.anulada || !igual || igual.tipo !== 'DEDUCCION' || igual.montoCentavos !== Math.round(Number(c.monto) * 100) || igual.nombre !== anterior.datos.conceptos[i]?.nombre)
      throw new ConflictException(`La deducción "${anterior.datos.conceptos[i]?.nombre || ''}" ya se pagó (por ejemplo en la planilla de seguridad social): déjala igual y en el mismo orden`);
    conservadas.set(i, c.id);
  }
  if (neto) await tx.cuentaAdministrativa.update({ where: { id: neto.id }, data: { monto: d.totalCentavos / 100, saldo: (d.totalCentavos - pagado) / 100, vencimiento, descripcion } });
  const marca = Date.now();
  for (const c of deducciones)
    if (!c.abonos.length && !c.anulada)
      await tx.cuentaAdministrativa.update({ where: { id: c.id }, data: { anulada: true, saldo: 0, documento: `${c.documento}:editado:${marca}`, descripcion: `${c.descripcion} · reemplazada al editar el periodo` } });
  const cuentasDeduccionesIds: number[] = [];
  for (const [i, c] of d.conceptos.entries()) {
    if (c.tipo !== 'DEDUCCION') continue;
    const id = conservadas.get(i) ?? (await tx.cuentaAdministrativa.create({ data: {
      ...base, usuarioId: a.id, categoria: 'NOMINA', tercero: 'Deducción laboral por entregar · expediente privado',
      documento: `personal-deduccion:${nuevo.id}:${i}`, descripcion, monto: c.montoCentavos / 100, saldo: c.montoCentavos / 100, vencimiento,
    } })).id;
    cuentasDeduccionesIds.push(id);
  }
  return { ...(neto ? { cuentaNetoId: neto.id } : {}), cuentasDeduccionesIds };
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
