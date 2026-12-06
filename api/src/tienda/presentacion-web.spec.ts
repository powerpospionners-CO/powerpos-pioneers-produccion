import { validarFuncionesExperiencia } from './tienda-opciones.reglas';

const base = { avisosClientes: false, recogerHabilitado: false, programarHabilitado: false, mesasHabilitadas: false, resenasHabilitadas: false, mesasCantidad: 10 };

describe('Presentación de la tienda web', () => {
  it('guarda la pantalla de carga y la carta interactiva', () => {
    expect(validarFuncionesExperiencia({ ...base, pantallaCarga: true, catalogoCarta: true, modoOscuro: true })).toMatchObject({ pantallaCarga: true, catalogoCarta: true, modoOscuro: true });
  });
  it('una pantalla anterior que no envía las opciones las deja apagadas', () => {
    expect(validarFuncionesExperiencia(base)).toMatchObject({ pantallaCarga: false, catalogoCarta: false, modoOscuro: false });
  });
  it('rechaza valores que no son sí o no', () => {
    expect(() => validarFuncionesExperiencia({ ...base, pantallaCarga: 'si' })).toThrow('presentación');
  });
});
