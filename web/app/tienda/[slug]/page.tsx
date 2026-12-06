import type { Metadata } from "next";
import { jsonSeguro } from "../../../lib/seoTienda";
import { descripcionSeo, tiendaSchema, tituloSeo } from "../../../lib/seoContenido";
import { urlPublicaTienda } from "../../../lib/urlPublicaTienda";

import { cargarTiendaPublica as cargar } from "../../../lib/cargarTiendaPublica";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const tienda = await cargar(slug);
  // Lo que vende y dónde: es lo que la gente escribe en el buscador.
  const titulo = tituloSeo(tienda);
  const descripcion = descripcionSeo(tienda);
  const url = await urlPublicaTienda(slug);
  return {
    title: { absolute: titulo },
    applicationName: tienda.nombre,
    manifest: null,
    appleWebApp: { title: tienda.nombre, capable: false },
    icons: {
      icon: tienda.logo || "/icons/tienda.svg",
      apple: tienda.logo || "/icons/tienda.svg",
    },
    description: descripcion,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      title: titulo,
      description: descripcion,
      url,
      siteName: tienda.nombre,
      locale: "es_CO",
      type: "website",
      ...(tienda.logo ? { images: [tienda.logo] } : {}),
    },
  };
}
export default async function TiendaPage({ params }: Props) {
  const { slug } = await params;
  const tienda = await cargar(slug);
  const url = await urlPublicaTienda(slug);
  const sitio = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: tienda.nombre,
    url,
  };
  const datos = tiendaSchema(tienda, url);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonSeguro(sitio) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonSeguro(datos) }}
      />
    </>
  );
}
