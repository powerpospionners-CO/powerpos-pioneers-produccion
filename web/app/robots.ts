import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { dominioTiendas, slugDelHost, urlTienda } from "../lib/seoTienda";
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (process.env.NEXT_PUBLIC_CAPACITACION === 'true') return { rules: { userAgent: '*', disallow: '/' } };
  const slug = slugDelHost((await headers()).get("host") || "");
  return slug
    ? {
        rules: {
          userAgent: "*",
          allow: "/",
          disallow: [
            "/login",
            "/auth/",
            "/dashboard",
            "/pos",
            "/productos",
            "/clientes",
            "/inventario",
            "/mi-tienda",
            "/configuracion",
            "/caja",
            "/reportes",
            "/auditoria",
            "/financiero",
            "/creditos",
            "/estadisticas",
            "/administracion",
            "/superadmin",
            "/domicilios",
            "/reservas",
            "/seguridad",
            "/mesas",
            "/costos",
            "/dueno",
            "/contabilidad",
            "/ayuda",
            "/cocina",
            "/distribuidor",
            "/distribuidores",
            "/gastos",
            "/compras",
            "/consumo-empleados",
            "/fidelizacion",
            "/cliente",
            "/llamado",
            "/registro/",
            "/catalogo/",
            "/suscripcion",
            "/codigos-barras",
            // Sin "/tienda/": en el subdominio las secciones y productos viven ahí (/tienda/productos/38)
            // y bloquearlo dejaba a Google solo con la página de inicio.
            "/api/",
          ],
        },
        sitemap: `${urlTienda(slug)}sitemap.xml`,
      }
    : {
        rules: { userAgent: "*", disallow: "/", allow: ["/sitemap.xml", "/tienda/"] },
        sitemap: `https://app.${dominioTiendas}/sitemap.xml`,
      };
}
