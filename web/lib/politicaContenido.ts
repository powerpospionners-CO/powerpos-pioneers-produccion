// Política de contenido (CSP): le dice al navegador de dónde puede cargar scripts, datos y marcos.
// Si alguien lograra colar código en un texto (nombre de producto, pedido, reseña), el navegador
// no lo ejecutaría ni podría mandar los datos a otro servidor.

const desarrollo = process.env.NODE_ENV === "development";

function origenApi() {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000").origin;
  } catch {
    return "";
  }
}

const comunes = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
];

// Tienda pública: la visita cualquiera y muestra textos que escriben clientes y negocios.
// Solo corre el código que trae la firma (nonce) de esta respuesta, y lo que ese código cargue
// (Bold, Google Analytics, píxel de Meta). Un <script> colado en la página no la tiene.
export function politicaTienda(nonce: string) {
  const api = origenApi();
  return [
    ...comunes,
    `script-src 'nonce-${nonce}' 'strict-dynamic' 'self' https:${desarrollo ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "connect-src 'self' https: wss:" + (desarrollo ? ` ${api} ws:` : ""),
    "frame-src 'self' https:",
    "form-action 'self' https:",
  ].join("; ");
}

// Panel: muchas páginas se generan una vez y se reutilizan, así que no llevan firma.
// Solo se aceptan scripts del propio sitio y solo se habla con nuestra API.
export function politicaPanel() {
  const api = origenApi();
  const wsApi = api.replace(/^http/, "ws");
  return [
    ...comunes,
    `script-src 'self' 'unsafe-inline'${desarrollo ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    `connect-src 'self' ${api} ${wsApi} https://*.powerpospioneers.com wss://*.powerpospioneers.com${desarrollo ? " ws:" : ""}`,
    "frame-src 'self' blob: data: https://www.google.com https://checkout.bold.co https://*.bold.co",
    "form-action 'self' https://checkout.wompi.co",
  ].join("; ");
}

export function nuevoNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
