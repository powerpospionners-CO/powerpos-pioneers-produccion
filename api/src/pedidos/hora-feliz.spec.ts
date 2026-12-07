import { leerHoraFeliz, precioHoraFeliz, reglaEnCurso, reglaParaProducto, validarHoraFeliz } from './hora-feliz';

// Fecha en hora de Bogotá (UTC-5).
const bogota = (iso: string) => new Date(`${iso}-05:00`);
const regla = (extra: any = {}) => ({ id: 'a', nombre: 'Tarde', activa: true, dias: [1, 2, 3, 4, 5], desde: '17:00', hasta: '19:00', porcentaje: 20, categorias: [], ...extra });

describe('Hora feliz', () => {
  it('valida las reglas', () => {
    expect(validarHoraFeliz({ reglas: [regla({ dias: [5, 1, 1] })] }).reglas[0].dias).toEqual([1, 5]);
    expect(() => validarHoraFeliz({ reglas: [regla({ porcentaje: 95 })] })).toThrow('entre 1 y 90');
    expect(() => validarHoraFeliz({ reglas: [regla({ desde: '7pm' })] })).toThrow('formato');
    expect(() => validarHoraFeliz({ reglas: [regla({ dias: [] })] })).toThrow('día');
    expect(() => validarHoraFeliz({ reglas: [regla({ hasta: '17:00' })] })).toThrow('iguales');
    expect(leerHoraFeliz({ reglas: [{ nombre: '' }] })).toEqual({ reglas: [] });
  });
  it('respeta días y horas de Bogotá, también cruzando la medianoche', () => {
    // 2026-12-07 es lunes.
    expect(reglaEnCurso(regla(), bogota('2026-12-07T17:30:00'))).toBe(true);
    expect(reglaEnCurso(regla(), bogota('2026-12-07T19:00:00'))).toBe(false);
    expect(reglaEnCurso(regla(), bogota('2026-12-06T17:30:00'))).toBe(false); // domingo
    expect(reglaEnCurso(regla({ activa: false }), bogota('2026-12-07T17:30:00'))).toBe(false);
    const noche = regla({ dias: [5], desde: '22:00', hasta: '02:00' }); // viernes
    expect(reglaEnCurso(noche, bogota('2026-12-11T23:00:00'))).toBe(true);
    expect(reglaEnCurso(noche, bogota('2026-12-12T01:30:00'))).toBe(true); // madrugada del sábado
    expect(reglaEnCurso(noche, bogota('2026-12-12T23:00:00'))).toBe(false);
  });
  it('elige la mayor rebaja que aplica a la categoría del producto', () => {
    const config = { reglas: [regla(), regla({ id: 'b', nombre: 'Cerveza', porcentaje: 50, categorias: [9] })] };
    const lunes = bogota('2026-12-07T18:00:00');
    expect(reglaParaProducto(config, lunes, [3, null])?.nombre).toBe('Tarde');
    expect(reglaParaProducto(config, lunes, [12, 9])?.nombre).toBe('Cerveza'); // subcategoría de 9
    expect(reglaParaProducto(config, bogota('2026-12-07T20:00:00'), [9])).toBeNull();
    expect(precioHoraFeliz(12900, 20)).toBe(10320);
    expect(precioHoraFeliz(5000, 33)).toBe(3350);
  });
});
