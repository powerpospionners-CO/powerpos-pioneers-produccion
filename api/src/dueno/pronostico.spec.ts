import { festivosColombia, historia, nombreFestivo, pronosticar, productosEsperados, sumarDias } from './pronostico';
import { avanceMeta, diasDelMes, limpiarMetas, mesMeta } from './metas';

describe('festivos de Colombia', () => {
  it('calcula los festivos de 2026 con Ley Emiliani y Semana Santa', () => {
    expect([...festivosColombia(2026).keys()].sort()).toEqual([
      '2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08',
      '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16',
      '2026-12-08', '2026-12-25',
    ]);
  });
  it('calcula 2027', () => {
    expect(nombreFestivo('2027-03-25')).toBe('Jueves Santo');
    expect(nombreFestivo('2027-01-11')).toBe('Reyes Magos');
    expect(nombreFestivo('2027-03-22')).toBe('San José');
    expect(nombreFestivo('2027-03-26')).toBe('Viernes Santo');
    expect(nombreFestivo('2027-03-24')).toBeNull();
  });
});

// Historia sintética: entre semana 100, sábado 300, domingo 200; los festivos venden la mitad.
function ventasSinteticas(desde: string, hasta: string) {
  const v: Array<{ fecha: string; total: number }> = [];
  for (let d = desde; d < hasta; d = sumarDias(d, 1)) {
    const dia = new Date(`${d}T12:00:00Z`).getUTCDay();
    const base = dia === 6 ? 300 : dia === 0 ? 200 : 100;
    v.push({ fecha: d, total: nombreFestivo(d) ? base / 2 : base });
  }
  return v;
}

describe('pronóstico', () => {
  const hoy = '2026-12-06'; // domingo
  const h = historia(ventasSinteticas('2025-11-01', hoy));

  it('usa el mismo día de la semana y marca los fines de semana', () => {
    const { dias } = pronosticar(h, hoy, 7);
    expect(dias.map((d) => d.esperado)).toEqual([200, 100, 50, 100, 100, 100, 300]);
    expect(dias[0].semanaPasada).toBe(200);
    expect(dias[0].minimo).toBe(200);
  });

  it('aplica el factor aprendido de los festivos', () => {
    const { dias, festivos } = pronosticar(h, hoy, 3);
    expect(festivos?.factor).toBe(0.5);
    expect(festivos?.festivos).toBeGreaterThan(10);
    expect(pronosticar(h, hoy, 3).dias.length).toBe(3);
    const inmaculada = pronosticar(h, hoy, 4).dias[3];
    expect(inmaculada).toMatchObject({ fecha: '2026-12-09' });
    const ocho = pronosticar(h, hoy, 3).dias[2];
    expect(ocho).toMatchObject({ fecha: '2026-12-08', festivo: 'Inmaculada Concepción', esperado: 50, normal: 100 });
    expect(dias[2].festivo).toBe('Inmaculada Concepción');
  });

  it('cuenta en cero los días sin ventas y no inventa sin historia', () => {
    const corta = historia([{ fecha: '2026-11-29', total: 700 }, { fecha: '2026-11-30', total: 70 }]);
    const { dias, festivos } = pronosticar(corta, hoy, 2);
    expect(dias[0].esperado).toBe(700);
    expect(festivos).toBeNull();
    expect(pronosticar(historia([]), hoy, 1).dias[0]).toMatchObject({ esperado: 0, semanas: 0, semanaPasada: null });
  });

  it('promedia los productos del mismo día de la semana', () => {
    const lineas = [
      { fecha: '2026-11-28', producto: 'Arepa', cantidad: 10 },
      { fecha: '2026-11-21', producto: 'Arepa', cantidad: 20 },
      { fecha: '2026-11-21', producto: 'Jugo', cantidad: 4 },
      { fecha: '2026-11-27', producto: 'Jugo', cantidad: 50 },
    ];
    expect(productosEsperados(lineas, '2026-12-12', hoy)).toEqual([{ producto: 'Arepa', cantidad: 15 }, { producto: 'Jugo', cantidad: 2 }]);
    expect(productosEsperados(lineas, '2026-12-12', hoy, 2)[0]).toEqual({ producto: 'Arepa', cantidad: 30 });
  });
});

describe('metas', () => {
  it('valida el mes', () => {
    expect(mesMeta(undefined, '2026-12-06')).toBe('2026-12');
    expect(mesMeta('2027-01', '2026-12-06')).toBe('2027-01');
    expect(() => mesMeta('2026-13', '2026-12-06')).toThrow();
  });
  it('limpia montos y claves', () => {
    expect(limpiarMetas({ sedes: { '3': '1500000', x: 5, '4': -1 }, personas: { 'ana@x.co': 900000.4, 'id:7': 10, 'mal': 5 } }))
      .toEqual({ sedes: { '3': 1500000 }, personas: { 'ana@x.co': 900000, 'id:7': 10 } });
    expect(limpiarMetas(null)).toEqual({ sedes: {}, personas: {} });
  });
  it('calcula días del mes en hora de Colombia', () => {
    const r = diasDelMes('2026-12', '2026-12-06');
    expect(r).toMatchObject({ diasMes: 31, diasTranscurridos: 6 });
    expect(r.inicio.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(r.fin.toISOString()).toBe('2027-01-01T04:59:59.999Z');
    expect(diasDelMes('2026-11', '2026-12-06').diasTranscurridos).toBe(30);
    expect(diasDelMes('2027-01', '2026-12-06').diasTranscurridos).toBe(0);
  });
  it('proyecta el cierre y clasifica el avance', () => {
    expect(avanceMeta(600, 3000, 6, 30)).toMatchObject({ avance: 20, proyeccion: 3000, estado: 'EN_CAMINO', faltaPorDia: 96 });
    expect(avanceMeta(500, 3000, 6, 30).estado).toBe('EN_RIESGO');
    expect(avanceMeta(560, 3000, 6, 30).estado).toBe('CERCA');
    expect(avanceMeta(3100, 3000, 20, 30)).toMatchObject({ estado: 'CUMPLIDA', faltaPorDia: null });
    expect(avanceMeta(100, undefined, 6, 30)).toMatchObject({ meta: null, estado: 'SIN_META', proyeccion: 500 });
  });
});
