import { ayerBogota, ResumenDiarioService, unirDestinos } from './resumen-diario.service';
import { correoResumenDiario } from '../notificaciones/correo-powerpos';
import { validarPreferencias } from '../notificaciones/preferencias-alertas';

describe('resumen diario', () => {
  it('ayer se cuenta en la hora de Colombia', () => {
    // 6 de diciembre, 02:00 UTC = 5 de diciembre, 9 p. m. en Bogotá.
    expect(ayerBogota(new Date('2026-12-06T02:00:00Z'))).toBe('2026-12-04');
    expect(ayerBogota(new Date('2026-12-06T12:00:00Z'))).toBe('2026-12-05');
    expect(ayerBogota(new Date('2027-01-01T12:00:00Z'))).toBe('2026-12-31');
  });

  it('un correo recibe un solo resumen por empresa y el administrador ve toda la empresa', () => {
    const d = unirDestinos([
      [{ empresaId: 1, email: 'a@x.co', sucursalId: 3 }, { empresaId: 1, email: 'g@x.co', sucursalId: 3 }],
      [{ empresaId: 1, email: 'a@x.co', sucursalId: 0 }, { empresaId: 2, email: 'a@x.co', sucursalId: 5 }],
    ]);
    expect([...d.get(1)!]).toEqual([['a@x.co', 0], ['g@x.co', 3]]);
    expect([...d.get(2)!]).toEqual([['a@x.co', 5]]);
  });

  it('las preferencias guardadas antes lo reciben activo y se puede apagar', () => {
    expect(validarPreferencias({ email: '', stock: true, caja: true }).resumenDiario).toBe(true);
    expect(validarPreferencias({ email: '', stock: true, caja: true, resumenDiario: false }).resumenDiario).toBe(false);
    expect(() => validarPreferencias({ email: '', stock: true, caja: true, resumenDiario: 'si' })).toThrow('resumen diario');
  });

  it('el correo escapa los nombres y muestra cada sede', () => {
    const c = correoResumenDiario({
      empresa: 'Enchila <b>', fecha: '2026-12-05',
      totales: { ventas: 1250000, cantidad: 40, ticketPromedio: 31250, variacion: 12.5, cajasAbiertas: 0 },
      sedes: [{ nombre: 'Centro', ok: true, ventas: 1250000, cantidad: 40, semanaAnterior: { variacion: 12.5 } }, { nombre: 'Norte', ok: false }],
      alertas: [{ sede: 'Centro', texto: 'Caja de Ana cerró con faltante de $20.000' }],
    });
    expect(c.html).toContain('Enchila &lt;b&gt;');
    expect(c.html).not.toContain('<b>');
    expect(c.text).toContain('Vendiste $1.250.000 en 40 ventas (+12,5% frente a la semana pasada)');
    expect(c.text).toContain('Centro: Caja de Ana');
    expect(c.text).toContain('Norte: No se pudieron leer los datos');
    expect(c.html).toContain('RESUMEN DIARIO');
  });

  function armar(destinatarios: any[], yaEnviado = false) {
    const auditoria = { findFirst: jest.fn().mockResolvedValue(yaEnviado ? { id: 1 } : null), create: jest.fn() };
    const prisma: any = {
      control: { empresa: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Enchila', activo: true }) }, auditoria },
      enCadaSede: jest.fn(async (fn: any) => [await fn()]),
      conEscritura: jest.fn((_o: string, fn: any) => fn()),
      empresa: { findMany: jest.fn().mockResolvedValue([{ id: 7 }]) },
      usuario: { findMany: jest.fn().mockResolvedValue([{ id: 1, sucursalId: 3 }, { id: 2, sucursalId: 4 }, { id: 3, sucursalId: null }]) },
    };
    const notificaciones: any = {
      correoDisponible: () => true,
      configuracion: jest.fn().mockResolvedValue({ administradores: destinatarios }),
      enviarResumen: jest.fn().mockResolvedValue(true),
    };
    const resumen = { totales: { ventas: 10, cantidad: 1, ticketPromedio: 10, variacion: null, cajasAbiertas: 0 }, sedes: [{ nombre: 'Centro', ok: true, ventas: 10, cantidad: 1, semanaAnterior: { variacion: null } }], alertas: [] };
    const dueno: any = { resumen: jest.fn().mockResolvedValue(resumen) };
    return { s: new ResumenDiarioService(prisma, notificaciones, dueno), prisma, notificaciones, dueno, auditoria };
  }

  it('envía a quien lo tiene activo, con el alcance de su rol, y deja registro', async () => {
    const { s, notificaciones, dueno, auditoria } = armar([
      { id: 1, rol: 'ADMIN_EMPRESA', email: 'dueno@x.co', resumenDiario: true },
      { id: 2, rol: 'GERENTE', email: 'gerente@x.co', resumenDiario: true },
      { id: 3, rol: 'GERENTE', email: 'sinsede@x.co', resumenDiario: true },
      { id: 4, rol: 'ADMIN_EMPRESA', email: 'apagado@x.co', resumenDiario: false },
      { id: 5, rol: 'ADMIN_EMPRESA', email: '', resumenDiario: true },
    ]);
    expect(await s.enviar(new Date('2026-12-06T12:00:00Z'))).toBe(2);
    expect(dueno.resumen).toHaveBeenCalledWith({ id: 0, rol: 'ADMIN_EMPRESA', empresaId: 7, sucursalId: 0 }, '2026-12-05');
    expect(dueno.resumen).toHaveBeenCalledWith({ id: 0, rol: 'GERENTE', empresaId: 7, sucursalId: 4 }, '2026-12-05');
    expect(notificaciones.enviarResumen.mock.calls.map((c: any) => c[0])).toEqual(['dueno@x.co', 'gerente@x.co']);
    expect(auditoria.create).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(auditoria.create.mock.calls)).not.toContain('@x.co');
  });

  it('no repite el envío del mismo día ni registra lo que no salió', async () => {
    const enviado = armar([{ id: 1, rol: 'ADMIN_EMPRESA', email: 'dueno@x.co', resumenDiario: true }], true);
    expect(await enviado.s.enviar()).toBe(0);
    expect(enviado.dueno.resumen).not.toHaveBeenCalled();
    const fallido = armar([{ id: 1, rol: 'ADMIN_EMPRESA', email: 'dueno@x.co', resumenDiario: true }]);
    fallido.notificaciones.enviarResumen.mockResolvedValue(false);
    expect(await fallido.s.enviar()).toBe(0);
    expect(fallido.auditoria.create).not.toHaveBeenCalled();
  });
});
