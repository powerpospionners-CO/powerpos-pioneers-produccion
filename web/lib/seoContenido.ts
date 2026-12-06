import type { TiendaPublica } from "./tiendaPublica";
import { redesTienda } from "./comercioTienda";

// Título, descripción y datos estructurados de cada tienda para buscadores.
// Solo usa información que la empresa publicó: nada inventado ni promesas que no ofrece.

const DIAS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const LIMITE_TITULO = 70;
export const LIMITE_DESCRIPCION = 160;

function lista(v: string[]) {
  return v.length > 1 ? `${v.slice(0, -1).join(", ")} y ${v[v.length - 1]}` : v[0] || "";
}

function recortar(texto: string, max: number) {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (limpio.length <= max) return limpio;
  const corte = limpio.slice(0, max - 1);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), max * 0.6)).replace(/[\s,.;:]+$/, "")}…`;
}

/** «ABARROTES» → «Abarrotes»: en mayúsculas sostenidas el título parece un grito. */
function legible(texto: string) {
  if (!texto || texto !== texto.toUpperCase() || texto === texto.toLowerCase()) return texto;
  const bajo = texto.toLocaleLowerCase("es-CO");
  return bajo.charAt(0).toLocaleUpperCase("es-CO") + bajo.slice(1);
}

export function ciudadTienda(t: TiendaPublica["config"]) {
  return (t.ciudadesEntrega?.find((c) => c.trim()) || t.zonas?.find((z) => z.ciudad?.trim())?.ciudad || "").trim();
}

/** Categorías con más productos disponibles: describen lo que realmente vende la tienda. */
export function categoriasPrincipales(tienda: TiendaPublica, cuantas = 3) {
  const cuenta = new Map<string, number>();
  for (const p of tienda.productos || []) {
    const nombre = legible(p.categoria?.nombre?.trim() || "");
    if (nombre && p.disponible) cuenta.set(nombre, (cuenta.get(nombre) || 0) + 1);
  }
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, cuantas).map(([n]) => n);
}

export function tituloSeo(tienda: TiendaPublica) {
  const propio = tienda.config.seoTitulo?.trim();
  if (propio) return recortar(propio, LIMITE_TITULO);
  const ciudad = ciudadTienda(tienda.config);
  const sufijo = ` | ${tienda.nombre}`;
  // Quita categorías hasta que quepa; nunca corta un nombre a la mitad.
  for (let n = 3; n > 0; n--) {
    const cats = categoriasPrincipales(tienda, n);
    if (!cats.length) break;
    const titulo = `${lista(cats)}${ciudad ? ` en ${ciudad}` : ""}${sufijo}`;
    if (titulo.length <= LIMITE_TITULO) return titulo;
  }
  const opciones = [ciudad && `${tienda.nombre} · Tienda en línea en ${ciudad}`, `${tienda.nombre} · Tienda en línea`].filter(Boolean) as string[];
  return opciones.find((o) => o.length <= LIMITE_TITULO) || recortar(tienda.nombre, LIMITE_TITULO);
}

export function descripcionSeo(tienda: TiendaPublica) {
  const t = tienda.config;
  const propia = t.seoDescripcion?.trim() || t.descripcion?.trim();
  if (propia) return recortar(propia, LIMITE_DESCRIPCION);
  const cats = categoriasPrincipales(tienda);
  const ciudades = (t.ciudadesEntrega || []).filter((c) => c.trim()).slice(0, 3);
  const partes = [
    cats.length ? `Compra ${lista(cats).toLowerCase()} en ${tienda.nombre}.` : `Descubre el catálogo de ${tienda.nombre}.`,
    ciudades.length && t.pedidosHabilitados ? `Domicilios en ${lista(ciudades)}.` : "",
    t.pedidosHabilitados ? "Consulta precios y haz tu pedido en línea." : "Consulta productos, precios y contacto.",
  ];
  return recortar(partes.filter(Boolean).join(" "), LIMITE_DESCRIPCION);
}

function horariosSchema(t: TiendaPublica["config"]) {
  return (t.horarios || [])
    .filter((h) => h.abierto && /^\d{2}:\d{2}$/.test(h.apertura) && /^\d{2}:\d{2}$/.test(h.cierre) && DIAS[h.dia])
    .map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: `https://schema.org/${DIAS[h.dia]}`, opens: h.apertura, closes: h.cierre }));
}

export function tiendaSchema(tienda: TiendaPublica, url: string) {
  const t = tienda.config;
  const ciudades = (t.ciudadesEntrega || []).filter((c) => c.trim());
  const horarios = horariosSchema(t);
  const redes = redesTienda(t).map((r) => r.url);
  const cats = categoriasPrincipales(tienda, 5);
  return {
    "@context": "https://schema.org",
    "@type": "Store",
    name: tienda.nombre,
    url,
    ...(tienda.logo ? { image: tienda.logo, logo: tienda.logo } : {}),
    description: descripcionSeo(tienda),
    ...(tienda.telefono ? { telephone: tienda.telefono } : {}),
    ...(tienda.config.correoPublico ? { email: tienda.config.correoPublico } : {}),
    ...(tienda.direccion
      ? {
          address: {
            "@type": "PostalAddress",
            // La ciudad de entrega no siempre es la del local: no se deduce.
            streetAddress: tienda.direccion,
            addressCountry: "CO",
          },
        }
      : {}),
    ...(ciudades.length ? { areaServed: ciudades.map((name) => ({ "@type": "City", name })) } : {}),
    ...(horarios.length ? { openingHoursSpecification: horarios } : {}),
    ...(redes.length ? { sameAs: redes } : {}),
    ...(cats.length ? { keywords: cats.join(", ") } : {}),
    currenciesAccepted: "COP",
  };
}

/** Solo para la página donde las preguntas se ven: Google exige que el contenido marcado esté visible. */
export function preguntasSchema(tienda: TiendaPublica) {
  const preguntas = (tienda.config.preguntasFrecuentes || []).filter((p) => p.pregunta?.trim() && p.respuesta?.trim());
  if (!preguntas.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: preguntas.map((p) => ({
      "@type": "Question",
      name: p.pregunta.trim(),
      acceptedAnswer: { "@type": "Answer", text: p.respuesta.trim() },
    })),
  };
}
