import { mkdtemp, mkdir, writeFile, readFile, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { miniatura, rutaMiniatura } from './miniaturas';
import { verificarImagenSubida } from './uploads';

const sharp: typeof import('sharp').default = require('sharp');

describe('fotos reducidas y subidas seguras', () => {
  let raiz: string;
  const previa = process.env.UPLOADS_PATH;
  beforeAll(async () => {
    raiz = await mkdtemp(join(tmpdir(), 'uploads-'));
    process.env.UPLOADS_PATH = raiz;
    await mkdir(join(raiz, 'catalogo'), { recursive: true });
  });
  afterAll(async () => {
    process.env.UPLOADS_PATH = previa;
    await rm(raiz, { recursive: true, force: true });
  });

  it('rechaza rutas inventadas: subir de carpeta, otras carpetas, otros tamaños, otros tipos', () => {
    for (const [a, c, f] of [
      ['400', 'catalogo', '../../etc/passwd'],
      ['400', 'catalogo', '..%2F..%2Fsecreto.png'],
      ['400', '..', 'x.png'],
      ['400', 'privado', 'x.png'],
      ['401', 'catalogo', 'x.png'],
      ['9999', 'catalogo', 'x.png'],
      ['400', 'catalogo', 'x.svg'],
      ['400', 'catalogo', 'x.png.html'],
      ['400', 'catalogo', '.env'],
    ])
      expect(rutaMiniatura(a, c, f)).toBeNull();
    expect(rutaMiniatura('400', 'catalogo', 'catalogo-123-456.png')).not.toBeNull();
    expect(rutaMiniatura('1600', 'catalogo', 'catalogo-123-456.png')).not.toBeNull();
  });

  it('entrega la foto en WebP mucho más liviana y la guarda para la próxima vez', async () => {
    const grande = await sharp({ create: { width: 2400, height: 2400, channels: 3, background: { r: 200, g: 80, b: 20 } } })
      .composite([{ input: Buffer.from('<svg width="2400" height="2400"><circle cx="1200" cy="1200" r="900" fill="#123"/></svg>') }])
      .png()
      .toBuffer();
    await writeFile(join(raiz, 'catalogo', 'catalogo-1-2.png'), grande);
    const r = rutaMiniatura('400', 'catalogo', 'catalogo-1-2.png')!;
    const datos = await miniatura(r);
    const meta = await sharp(datos).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(400);
    expect(datos.length).toBeLessThan(grande.length / 5);
    expect((await stat(r.destino)).isFile()).toBe(true);
  });

  it('una foto que no existe no se inventa', async () => {
    await expect(miniatura(rutaMiniatura('400', 'catalogo', 'no-existe.png')!)).rejects.toBeTruthy();
  });

  it('un archivo disfrazado de imagen se rechaza y se borra', async () => {
    const ruta = join(raiz, 'catalogo', 'falsa.png');
    await writeFile(ruta, '<html><script>alert(1)</script></html>');
    await expect(verificarImagenSubida(ruta)).rejects.toThrow('no es una imagen válida');
    await expect(stat(ruta)).rejects.toBeTruthy();
  });

  it('una foto real se conserva, sin datos ocultos y con tamaño máximo', async () => {
    const ruta = join(raiz, 'catalogo', 'real.jpg');
    await writeFile(ruta, await sharp({ create: { width: 3000, height: 1000, channels: 3, background: '#888' } }).jpeg().withMetadata({ exif: { IFD0: { Copyright: 'GPS secreto' } } }).toBuffer());
    await verificarImagenSubida(ruta);
    const meta = await sharp(await readFile(ruta)).metadata();
    expect(meta.width).toBe(2000);
    expect(meta.exif).toBeUndefined();
  });
});
