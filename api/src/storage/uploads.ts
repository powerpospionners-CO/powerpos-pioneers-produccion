import { resolve, extname } from 'node:path';
import { promises as fs } from 'node:fs';
import { BadRequestException } from '@nestjs/common';

const sharp: typeof import('sharp').default = require('sharp');

export function directorioUploads(carpeta?: 'logos' | 'anuncios' | 'productos' | 'catalogo') {
  const raiz = process.env.UPLOADS_PATH || resolve(process.cwd(), 'uploads');
  return carpeta ? resolve(raiz, carpeta) : resolve(raiz);
}

// La extensión del archivo guardado sale del tipo de imagen aceptado, nunca del nombre que envía el navegador:
// así un archivo disfrazado no puede quedar como .html o .svg y ejecutarse al servirlo.
const EXTENSIONES: Record<string, string> = { 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp' };
export function extensionImagen(mimetype: string) {
  return EXTENSIONES[String(mimetype || '').toLowerCase()] || '.img';
}

// Cabeceras para lo servido desde /uploads: no se interpreta como página ni ejecuta scripts.
export function cabecerasUploads(res: { setHeader(nombre: string, valor: string): void }) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  // Cada archivo tiene un nombre único (fecha + azar): el navegador puede guardarlo sin volver a pedirlo.
  res.setHeader('Cache-Control', 'public, max-age=2592000');
}

/**
 * Abre y vuelve a codificar la foto recién subida. Un archivo que no es imagen (aunque el navegador
 * diga que sí) se rechaza y se borra; además se quitan los datos ocultos (ubicación GPS, cámara) y se
 * limita a 2000 px para que no pese varios MB.
 */
export async function verificarImagenSubida(ruta: string) {
  try {
    const ext = extname(ruta).toLowerCase();
    // Se lee a memoria: abrir el archivo directamente lo deja tomado y no se podría reescribir.
    let img = sharp(await fs.readFile(ruta), { limitInputPixels: 40_000_000, animated: false })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true });
    img = ext === '.png' ? img.png({ compressionLevel: 9, palette: false })
      : ext === '.webp' ? img.webp({ quality: 85 })
      : ext === '.gif' ? img.gif()
      : img.jpeg({ quality: 85, mozjpeg: true });
    const datos = await img.toBuffer();
    await fs.writeFile(ruta, datos);
  } catch {
    await fs.unlink(ruta).catch(() => undefined);
    throw new BadRequestException('El archivo no es una imagen válida. Usa una foto JPG, PNG o WebP.');
  }
}
