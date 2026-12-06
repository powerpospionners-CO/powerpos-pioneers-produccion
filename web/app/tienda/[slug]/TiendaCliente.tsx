"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  etiquetasSeccion,
  seccionesTienda,
  type SeccionTienda,
} from "../../../lib/seccionesTienda";
import TiendaFigma from "./TiendaFigma";
import { tituloSeo } from "../../../lib/seoContenido";
import {
  solicitarTienda,
  type TiendaPublica,
} from "../../../lib/tiendaPublica";
const RENOVAR_MS = 60000;
export default function TiendaCliente({
  slug,
  inicial,
  rutas,
  children,
}: {
  slug: string;
  inicial: TiendaPublica;
  rutas: Record<SeccionTienda, string>;
  children?: ReactNode;
}) {
  const reales = useParams<{
    slug: string;
    seccion?: string;
    productoId?: string;
  }>();
  const router = useRouter();
  const pathname = usePathname();
  // Vista optimista: la tienda ya tiene todos sus datos en el navegador, así que al tocar un
  // enlace interno la vista cambia al instante y el servidor (metadatos, URL) llega después.
  const [optimista, setOptimista] = useState<{ ruta: string; seccion?: string; productoId?: string } | null>(null);
  useEffect(() => setOptimista(null), [pathname]);
  const marcar = useCallback((href: string) => {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const limpia = (r: string) => r.replace(/\/+$/, "") || "/";
    const ruta = limpia(url.pathname);
    if (ruta === limpia(window.location.pathname)) return;
    const base = rutas.productos.replace(/\/productos$/, "");
    const resto = ruta === limpia(rutas.inicio) ? [] : ruta.startsWith(base + "/") ? ruta.slice(base.length + 1).split("/") : null;
    if (!resto || resto.length > 2) return;
    const [seccion, id] = resto;
    if (seccion && seccion !== "categorias" && !seccionesTienda.includes(seccion as SeccionTienda)) return;
    if (id !== undefined && !/^\d+$/.test(id)) return;
    setOptimista({ ruta, seccion, productoId: id });
  }, [rutas]);
  useEffect(() => {
    // Fase de captura: Link ya habrá cancelado el clic nativo cuando el evento llegue al documento.
    const alClic = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      marcar(a.href);
    };
    document.addEventListener("click", alClic, true);
    return () => document.removeEventListener("click", alClic, true);
  }, [marcar]);
  const params = optimista
    ? { slug: reales.slug, seccion: optimista.seccion, productoId: optimista.productoId }
    : reales;
  const enCategoria = params.seccion === "categorias";
  const seccion: SeccionTienda = enCategoria
    ? "productos"
    : seccionesTienda.includes(params.seccion as SeccionTienda)
      ? (params.seccion as SeccionTienda)
      : "inicio";
  const categoriaId =
    enCategoria && params.productoId ? Number(params.productoId) : undefined;
  const productoId =
    !enCategoria && params.productoId ? Number(params.productoId) : undefined;
  // Ruta inexistente: la página responde 404 y la tienda muestra su aviso con la marca.
  const noEncontrada =
    (!!params.seccion &&
      !enCategoria &&
      !seccionesTienda.includes(params.seccion as SeccionTienda)) ||
    (enCategoria && !params.productoId);
  const [tienda, setTienda] = useState<TiendaPublica | null>(inicial),
    [error, setError] = useState(""),
    [intento, setIntento] = useState(0);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    const destino = hash ? document.getElementById(hash) : null;
    if (destino) destino.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [seccion, params.productoId, params.seccion]);
  // El servidor ya entregó el catálogo: solo se renueva de vez en cuando y con la pestaña a la vista.
  // Antes cada navegación, cada foco y cada 30 s volvían a pedir los cientos de productos completos.
  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    let ultima = intento === 0 ? Date.now() : 0;
    setError("");
    const cargar = async () => {
      const current = ++sequence;
      ultima = Date.now();
      try {
        const data = await solicitarTienda<TiendaPublica>(
          `/tiendas/${encodeURIComponent(slug)}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted && current === sequence) {
          setTienda(data);
          setError("");
        }
      } catch (e) {
        if (!controller.signal.aborted && current === sequence)
          setError(
            e instanceof Error ? e.message : "No se pudo cargar la tienda",
          );
      }
    };
    const siHaceRato = () => {
      if (document.visibilityState === "visible" && Date.now() - ultima >= RENOVAR_MS) void cargar();
    };
    if (intento > 0) void cargar();
    const timer = setInterval(siHaceRato, RENOVAR_MS);
    window.addEventListener("focus", siHaceRato);
    document.addEventListener("visibilitychange", siHaceRato);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", siHaceRato);
      document.removeEventListener("visibilitychange", siHaceRato);
    };
  }, [slug, intento]);
  useEffect(() => {
    if (!tienda) return;
    const categoria = tienda.productos.find(
      (p) => categoriaId && p.categoriaId === categoriaId,
    )?.categoria.nombre;
    const producto = productoId ? tienda.productos.find((p) => p.id === productoId) : undefined;
    document.title = noEncontrada
      ? `Página no encontrada · ${tienda.nombre}`
      : categoria
        ? `${categoria} · ${tienda.nombre}`
        : producto
          ? `${producto.nombre} · ${tienda.nombre}`
          : seccion === "inicio"
            ? tituloSeo(tienda) // el mismo del servidor: no pisar el título para buscadores
            : `${etiquetasSeccion[seccion]} · ${tienda.nombre}`;
  }, [tienda, seccion, productoId, categoriaId, noEncontrada]);
  if (!tienda)
    return (
      <main className="figma-store app-shell" style={{ padding: "15vh 8%" }}>
        <h1>
          {error ? "Tienda no disponible" : "Estamos preparando el catálogo…"}
        </h1>
        {error && (
          <>
            <p role="alert">{error}</p>
            <button
              className="button primary"
              onClick={() => setIntento((n) => n + 1)}
            >
              Volver a intentar
            </button>
          </>
        )}
      </main>
    );
  return (
    <>
      {children}
      <TiendaFigma
        key={slug}
        tienda={tienda}
        slug={slug}
        seccion={seccion}
        productoId={productoId}
        categoriaId={categoriaId}
        noEncontrada={noEncontrada}
        rutas={rutas}
        navegar={(href) => {
          marcar(href);
          router.push(href);
        }}
      />
    </>
  );
}
