import { NextRequest, NextResponse } from 'next/server';
import { nuevoNonce, politicaPanel, politicaTienda } from './lib/politicaContenido';

// Dominio raíz del producto (sin protocolo, sin "www"). Configúralo en Vercel
// con NEXT_PUBLIC_ROOT_DOMAIN cuando conectes el dominio final.
const ROOT_DOMAIN = (process.env.NEXT_PUBLIC_ROOT_DOMAIN || 'powerpospioneers.com').toLowerCase();

// Subdominios reservados: nunca se tratan como el slug de una tienda.
// "app" es donde vive el panel administrativo por defecto (login, POS, dashboard, etc.).
const SUBDOMINIOS_RESERVADOS = new Set(['app', 'www', 'api']);

// Rutas del panel administrativo: si una empresa entra por su propio
// subdominio (ej. trailer-del-sabor.powerpospioneers.com/dashboard), estas
// rutas se sirven tal cual (con su marca en la URL) en vez de reescribirse
// hacia la tienda pública. La raíz "/" del subdominio sigue mostrando la
// tienda pública — es el enlace que se comparte con clientes.
const RUTAS_PANEL = [
  '/inicio',
  '/creditos', '/personal', '/codigos-barras', '/auditoria', '/gastos',
  '/login', '/auth', '/dashboard', '/pos', '/cocina', '/domicilios', '/productos',
  '/inventario', '/clientes', '/financiero', '/reportes', '/configuracion',
  '/mi-tienda', '/fidelizacion', '/consumo-empleados', '/cliente', '/llamado',
  '/registro', '/catalogo', '/reservas', '/seguridad', '/caja', '/distribuidores', '/distribuidor', '/suscripcion', '/compras', '/administracion', '/estadisticas',
  '/mesas', '/costos', '/dueno', '/contabilidad', '/ayuda', '/tarjetas-regalo', '/horarios', '/marcar', '/marcar-qr', '/conteo-inventario', '/recetas', '/mesa-qr',
];

// La tienda pública lleva una firma nueva en cada respuesta; el panel, la política fija.
// Next lee la política de la solicitud y firma con ella sus propios scripts.
function conPolitica(request: NextRequest, destino?: URL) {
  const ruta = (destino ?? request.nextUrl).pathname;
  const tienda = ruta === '/tienda' || ruta.startsWith('/tienda/');
  const nonce = tienda ? nuevoNonce() : '';
  const politica = tienda ? politicaTienda(nonce) : politicaPanel();
  const cabeceras = new Headers(request.headers);
  cabeceras.set('Content-Security-Policy', politica);
  if (tienda) cabeceras.set('x-nonce', nonce);
  const respuesta = destino
    ? NextResponse.rewrite(destino, { request: { headers: cabeceras } })
    : NextResponse.next({ request: { headers: cabeceras } });
  respuesta.headers.set('Content-Security-Policy', politica);
  return respuesta;
}

export function proxy(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_CAPACITACION === 'true') {
    const respuesta = NextResponse.next();
    respuesta.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return respuesta;
  }
  const url = request.nextUrl;
  const host = (request.headers.get('host') || '').toLowerCase().split(':')[0];
  const panel = () => { const respuesta = conPolitica(request); respuesta.headers.set('X-Robots-Tag', 'noindex, nofollow'); return respuesta; };
  if (RUTAS_PANEL.some(ruta => url.pathname === ruta || url.pathname.startsWith(`${ruta}/`)) || host === `app.${ROOT_DOMAIN}` && !url.pathname.startsWith('/tienda/')) return panel();

  // La identidad del operador no se reescribe como contenido de una tienda.
  if (url.pathname === '/legal' || url.pathname.startsWith('/legal/')) return conPolitica(request);

  // Vercel preview deployments (*.vercel.app), localhost, IPs, etc.: sin reescritura.
  if (!host.endsWith(`.${ROOT_DOMAIN}`)) {
    return conPolitica(request);
  }

  const subdominio = host.slice(0, -(`.${ROOT_DOMAIN}`.length));

  // Subdominio con más de un nivel (ej. algo.malo.powerpospioneers.com) o reservado: sin reescritura.
  if (!subdominio || subdominio.includes('.') || SUBDOMINIOS_RESERVADOS.has(subdominio)) {
    return conPolitica(request);
  }

  // El superadmin es de PowerPOS, no de una empresa: nunca vive bajo un
  // subdominio de marca. Si alguien llega aquí (bookmark, enlace viejo),
  // se manda al dominio genérico en vez de romperse contra la tienda pública.
  if (url.pathname === '/superadmin' || url.pathname.startsWith('/superadmin/')) {
    const destino = url.clone();
    destino.host = `app.${ROOT_DOMAIN}`;
    return NextResponse.redirect(destino);
  }

  // Rutas del panel: se sirven normales, solo con el subdominio de marca en la URL.
  if (RUTAS_PANEL.some((ruta) => url.pathname === ruta || url.pathname.startsWith(`${ruta}/`))) {
    return conPolitica(request);
  }

  // Las páginas públicas evitan /productos y /contacto del panel administrativo.
  const paginaPublica = /^\/tienda\/(productos|nosotros|contacto|politicas|categorias|reservas|cuenta)(\/\d+)?\/?$/.exec(url.pathname);
  if (paginaPublica) {
    const destino = url.clone();
    destino.pathname = `/tienda/${subdominio}/${paginaPublica[1]}${paginaPublica[2] || ""}`;
    return conPolitica(request, destino);
  }

  // Cualquier otra ruta bajo el subdominio de una empresa se trata como su tienda pública.
  const nuevaUrl = url.clone();
  nuevaUrl.pathname = `/tienda/${subdominio}${url.pathname === '/' ? '' : url.pathname}`;
  return conPolitica(request, nuevaUrl);
}

export const config = {
  // No interceptar assets estáticos, la API interna de Next ni archivos con extensión.
  matcher: ['/((?!_next|api|.*\\..*).*)'],
};
