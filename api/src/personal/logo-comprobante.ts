import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as sharpModule from 'sharp';
import { directorioUploads } from '../storage/uploads';
const sharp = (sharpModule.default || sharpModule) as typeof sharpModule.default;

// El logo pertenece a la empresa del expediente. Solo se leen imágenes del
// almacén local de logos; nunca se consulta una URL remota desde el generador.
export async function logoComprobante(url?: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const pathname = new URL(url, 'https://local.invalid').pathname;
    const nombre = /^\/uploads\/logos\/([a-zA-Z0-9_-]+\.(?:png|jpe?g|gif|webp))$/i.exec(pathname)?.[1];
    if (!nombre) return null;
    const archivo = join(directorioUploads('logos'), nombre);
    const info = await stat(archivo);
    if (!info.isFile() || info.size > 8 * 1024 * 1024) return null;
    return await sharp(await readFile(archivo), { limitInputPixels: 16000000 }).rotate()
      .resize(640, 240, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  } catch { return null; }
}
