import { readFile, stat } from 'node:fs/promises';
import * as sharpModule from 'sharp';
const sharp = (sharpModule.default || sharpModule) as typeof sharpModule.default;
import { logoComprobante } from './logo-comprobante';
jest.mock('node:fs/promises', () => ({ readFile: jest.fn(), stat: jest.fn() }));

describe('Logo propio de la empresa en nómina', () => {
  beforeEach(() => jest.clearAllMocks());
  it('lee solo una imagen del almacén local de logos y la prepara para el PDF', async () => {
    const imagen = await sharp({ create: { width: 32, height: 32, channels: 4, background: '#ff6a00' } }).png().toBuffer();
    jest.mocked(stat).mockResolvedValue({ isFile: () => true, size: imagen.length } as any);
    jest.mocked(readFile).mockResolvedValue(imagen);
    const logo = await logoComprobante('https://api.powerpospioneers.com/uploads/logos/logo-prueba.png');
    expect(logo).not.toBeNull();
    expect((await sharp(logo!).metadata()).format).toBe('png');
    expect(readFile).toHaveBeenCalledWith(expect.stringMatching(/[\\/]logos[\\/]logo-prueba\.png$/));
  });
  it.each(['/etc/passwd', 'https://otro.example/imagen.png', '/uploads/logos/%2e%2e%2fsecreto.png', null])('no lee rutas ajenas al almacén de logos: %s', async url => {
    expect(await logoComprobante(url)).toBeNull();
    expect(readFile).not.toHaveBeenCalled();
  });
  it('no intenta procesar archivos demasiado grandes', async () => {
    jest.mocked(stat).mockResolvedValue({ isFile: () => true, size: 9000000 } as any);
    expect(await logoComprobante('/uploads/logos/grande.png')).toBeNull();
    expect(readFile).not.toHaveBeenCalled();
  });
});
