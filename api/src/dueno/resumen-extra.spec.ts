import { alertasExtra, extraSede } from './resumen-extra';
import { aInstante } from '../asistencia/asistencia.reglas';

const dia = { fecha: '2026-12-07', inicio: new Date('2026-12-07T05:00:00Z'), fin: new Date('2026-12-08T04:59:59Z') };

describe('Resumen diario: datos adicionales', () => {
  it('suma lo más vendido, las mermas y la asistencia del día', async () => {
    const db = {
      detallePedido: { groupBy: jest.fn(async () => [{ productoId: 1, _sum: { cantidad: 12, subtotal: 240000 } }]) },
      producto: { findMany: jest.fn(async () => [{ id: 1, nombre: 'Hamburguesa' }]) },
      movimientoInventario: { findMany: jest.fn(async () => [{ cantidadMovida: 2, producto: null, ingrediente: { costoUnitario: 1500 } }]) },
      asistenciaRegistro: {
        findMany: jest.fn(async () => [
          { id: 't1', tipo: 'TURNO', empleadoId: 'a', fecha: '2026-12-07', inicio: aInstante('2026-12-07', '08:00'), fin: aInstante('2026-12-07', '16:00'), datos: {} },
          { id: 'm1', tipo: 'MARCA', empleadoId: 'a', fecha: '2026-12-07', inicio: aInstante('2026-12-07', '08:30'), fin: aInstante('2026-12-07', '16:00'), estado: 'CERRADA', datos: { nombre: 'Ana' } },
          { id: 't2', tipo: 'TURNO', empleadoId: 'b', fecha: '2026-12-07', inicio: aInstante('2026-12-07', '08:00'), fin: aInstante('2026-12-07', '16:00'), datos: {} },
        ]),
      },
    };
    const x = await extraSede(db, 4, 2, dia);
    expect(x.masVendidos).toEqual([{ nombre: 'Hamburguesa', cantidad: 12, total: 240000 }]);
    expect(x.mermas).toEqual({ cantidad: 1, valor: 3000 });
    expect(x.asistencia).toMatchObject({ tardanzas: 1, ausencias: 1, nombresTarde: ['Ana (30 min)'], nombresAusentes: ['Alguien'] });
    expect(alertasExtra('Centro', x).map((a) => a.tipo)).toEqual(['MERMAS', 'AUSENCIAS', 'TARDANZAS']);
  });

  it('omite la asistencia si la sede aún no tiene la tabla', async () => {
    const db = {
      detallePedido: { groupBy: jest.fn(async () => []) },
      producto: { findMany: jest.fn() },
      movimientoInventario: { findMany: jest.fn(async () => []) },
      asistenciaRegistro: { findMany: jest.fn(async () => { throw Object.assign(new Error('no'), { code: 'P2021' }); }) },
    };
    expect(await extraSede(db, 4, 2, dia)).toEqual({ masVendidos: [], mermas: { cantidad: 0, valor: 0 }, asistencia: null });
  });
});
