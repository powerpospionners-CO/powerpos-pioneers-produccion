import { Controller, Get, NotFoundException, Param, Res, UseGuards } from '@nestjs/common';
import { LimitePublico, LimitePublicoGuard } from '../tienda/limite-publico.guard';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { directorioUploads } from './uploads';

const sharp: typeof import('sharp').default = require('sharp');

// Las fotos se suben tal cual (hasta 8 MB, casi siempre PNG de 2–3 MB). En una tarjeta se ven de
// ~300 px: aquí se sirven reducidas a WebP, se guardan en disco la primera vez y el navegador las
// conserva un año (el nombre de cada foto es único, así que nunca queda una versión vieja).
// 1600 para portadas a todo el ancho y fotos ampliadas en pantallas de alta densidad.
export const ANCHOS_MINIATURA = [160, 400, 800, 1600] as const;
const CARPETAS = ['catalogo', 'productos', 'logos', 'anuncios'] as const;
type Carpeta = (typeof CARPETAS)[number];
// Solo nombres que el propio sistema genera: sin barras, puntos extra ni rutas relativas.
const ARCHIVO = /^[A-Za-z0-9_-]{1,120}\.(?:png|jpe?g|gif|webp)$/i;
const MAX_ORIGINAL = 15 * 1024 * 1024;

export function rutaMiniatura(ancho: unknown, carpeta: unknown, archivo: unknown) {
  const a = Number(ancho);
  if (!ANCHOS_MINIATURA.includes(a as (typeof ANCHOS_MINIATURA)[number])) return null;
  if (!CARPETAS.includes(carpeta as Carpeta)) return null;
  if (typeof archivo !== 'string' || !ARCHIVO.test(archivo)) return null;
  return {
    ancho: a,
    original: join(directorioUploads(carpeta as Carpeta), archivo),
    destino: join(directorioUploads(), 'miniaturas', `${carpeta}-${a}-${archivo}.webp`),
  };
}

// El servidor es compartido: como mucho dos conversiones a la vez, y una sola por foto aunque la pidan muchos.
const enCurso = new Map<string, Promise<Buffer>>();
let activas = 0;
const cola: Array<() => void> = [];
async function turno<T>(f: () => Promise<T>) {
  if (activas >= 2) await new Promise<void>((r) => cola.push(r));
  activas++;
  try {
    return await f();
  } finally {
    activas--;
    cola.shift()?.();
  }
}

export async function miniatura(r: NonNullable<ReturnType<typeof rutaMiniatura>>): Promise<Buffer> {
  try {
    return await readFile(r.destino);
  } catch { /* todavía no existe */ }
  const previa = enCurso.get(r.destino);
  if (previa) return previa;
  const p = turno(async () => {
    const info = await stat(r.original).catch(() => null);
    if (!info?.isFile() || info.size > MAX_ORIGINAL) throw new NotFoundException('Foto no encontrada');
    const datos = await sharp(await readFile(r.original), { limitInputPixels: 40_000_000, animated: false })
      .rotate()
      .resize({ width: r.ancho, height: r.ancho, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: r.ancho >= 1600 ? 82 : 78, effort: 4 })
      .toBuffer();
    await mkdir(join(directorioUploads(), 'miniaturas'), { recursive: true });
    const temporal = `${r.destino}.${process.pid}.tmp`;
    await writeFile(temporal, datos);
    await rename(temporal, r.destino).catch(() => undefined);
    return datos;
  }).finally(() => enCurso.delete(r.destino));
  enCurso.set(r.destino, p);
  return p;
}

@Controller('img')
export class MiniaturasController {
  @Get(':ancho/:carpeta/:archivo')
  // Generoso para quien navega (una categoría pide decenas de fotos), pero frena a quien las pida en masa.
  @UseGuards(LimitePublicoGuard)
  @LimitePublico('miniaturas', 3000)
  async servir(@Param('ancho') ancho: string, @Param('carpeta') carpeta: string, @Param('archivo') archivo: string, @Res() res: any) {
    const r = rutaMiniatura(ancho, carpeta, archivo);
    if (!r) throw new NotFoundException('Foto no encontrada');
    let datos: Buffer;
    try {
      datos = await miniatura(r);
    } catch {
      throw new NotFoundException('Foto no encontrada');
    }
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.end(datos);
  }
}
