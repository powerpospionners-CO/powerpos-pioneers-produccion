import { BadRequestException } from '@nestjs/common';
import type { HorarioDia } from './horarios';

// Subdominios que el propio sistema usa (panel, API, marca, etc.) — ninguna
// empresa puede tomarlos como su enlace de tienda pública.
export const SLUGS_RESERVADOS = new Set([
  'app', 'api', 'www', 'admin', 'mail', 'ftp', 'blog', 'ayuda', 'soporte',
  'tienda', 'powerpos', 'powerpospioneers',
]);

export const tiendaDefaults = {
  publicada: true,
  pedidosHabilitados: false,
  titulo: '',
  antetitulo: '',
  portadaEtiqueta: '',
  portadaTexto: '',
  descripcion: '',
  // Cómo aparece en buscadores; vacío = se arma con categorías y ciudad.
  seoTitulo: '',
  seoDescripcion: '',
  sobreNosotros: '',
  mision: '',
  vision: '',
  destacadosIds: [] as number[], novedadesIds: [] as number[],
  promociones: [] as {titulo:string;detalle:string;desde:string;hasta:string;productoId:number|null}[],
  testimonios: [] as {nombre:string;texto:string;autorizado:boolean}[],
  politicas: {envios:'',cambios:'',devoluciones:'',privacidad:'',terminos:''},
  razonSocial: '',
  mostrarNit: false,
  correoPublico: '',
  googleAnalyticsId: '',
  metaPixelId: '',
  reservasHabilitadas: false,
  reservaMaxPersonas: 10,
  reservaDiasMax: 30,
  boletinHabilitado: false,
  cuentasHabilitadas: false,
  avisosClientes: false,
  recogerHabilitado: false,
  programarHabilitado: false,
  mesasHabilitadas: false,
  mesasCantidad: 10,
  resenasHabilitadas: false,
  // Presentación de la web: pantalla de carga con el logo y carta interactiva como vista inicial.
  pantallaCarga: false,
  modoOscuro: false,
  catalogoCarta: false,
  fichasProductos: [] as {productoId:number;imagenes:string[]}[],
  galeria: [] as { imagen: string; descripcion: string }[],
  preguntasFrecuentes: [] as { pregunta: string; respuesta: string }[],
  imagenesCategorias: [] as { categoriaId: number; imagen: string }[],
  color: '#0f766e',
  coloresAutomaticos: true,
  paletaLogo: null as { principal: string; secundario: string } | null,
  portada: '',
  whatsapp: '',
  horario: '',
  horarios: null as HorarioDia[] | null,
  ciudadesEntrega: [] as string[],
  pagos: '',
  envios: '',
  facebook: '',
  instagram: '',
  tiktok: '',
  sucursalId: 0,
  minimo: 0,
  zonas: [] as { id?: string; ciudad?: string; nombre: string; costo: number }[],
};
export const puntosDefaults = {
  habilitado: false,
  compraPorPunto: 0,
  valorPunto: 0,
  categoriasExcluidas: [] as number[],
  productosExcluidos: [] as number[],
};
export function puntosConfig(value: unknown) {
  return { ...puntosDefaults, ...((value as object) || {}) };
}
export function tiendaConfig(value: unknown) {
  const t = { ...tiendaDefaults, ...((value as object) || {}) };
  // Configuraciones guardadas antes de agregar una política reciben su valor vacío.
  if (t.politicas && typeof t.politicas === 'object' && !Array.isArray(t.politicas))
    t.politicas = { ...tiendaDefaults.politicas, ...t.politicas };
  if (Array.isArray(t.zonas)) t.zonas = t.zonas.map((z, i) => {
    const ciudad = z.ciudad || ({ PEREIRA: 'Pereira', DOSQUEBRADAS: 'Dosquebradas' }[z.nombre?.trim().toUpperCase()] || '');
    return { ...z, id: z.id || `zona-${i + 1}`, ciudad, nombre: !z.ciudad && ciudad ? 'Todas las zonas' : z.nombre };
  });
  t.ciudadesEntrega = [...new Set([...(Array.isArray(t.ciudadesEntrega) ? t.ciudadesEntrega : []), ...(Array.isArray(t.zonas) ? t.zonas.map(z => z.ciudad || '').filter(Boolean) : [])])];
  return t;
}
export function texto(
  value: unknown,
  campo: string,
  max = 200,
  requerido = false,
): string {
  if (
    typeof value !== 'string' ||
    value.trim().length > max ||
    (requerido && !value.trim())
  )
    throw new BadRequestException(`${campo} no válido`);
  return value.trim();
}
export function monto(value: unknown, campo: string, min = 0, max = 9999999) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    Math.abs(value * 100 - Math.round(value * 100)) > 0.00001
  )
    throw new BadRequestException(`${campo} no válido`);
  return value;
}
export function calcularPuntos(
  items: { producto: { id: number; categoriaId: number }; subtotal: number }[],
  subtotal: number,
  descuento: number,
  config: ReturnType<typeof puntosConfig>,
) {
  if (!config.habilitado || config.compraPorPunto <= 0 || subtotal <= 0)
    return 0;
  const elegible = items
    .filter(
      (i) =>
        !config.productosExcluidos.includes(i.producto.id) &&
        !config.categoriasExcluidas.includes(i.producto.categoriaId),
    )
    .reduce((s, i) => s + i.subtotal, 0);
  // Distribuir el descuento proporcionalmente. Domicilio no genera puntos.
  return Math.floor(
    Math.max(0, elegible * (1 - descuento / subtotal)) / config.compraPorPunto,
  );
}
