// Las fotos subidas pesan varios MB; el servidor las entrega reducidas en WebP desde /img/<ancho>/.
// Solo se transforman las rutas que el propio sistema genera; cualquier otra URL se deja igual.
const SUBIDA = /^(https?:\/\/[^/?#]+)\/uploads\/(catalogo|productos|logos|anuncios)\/([A-Za-z0-9_-]{1,120}\.(?:png|jpe?g|gif|webp))$/i;
export type AnchoFoto = 160 | 400 | 800 | 1600;
export function foto(url: string | null | undefined, ancho: AnchoFoto): string {
  if (!url) return "";
  const m = SUBIDA.exec(url);
  return m ? `${m[1]}/img/${ancho}/${m[2]}/${m[3]}` : url;
}
