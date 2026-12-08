"use client";
import { foto } from "../../lib/fotos";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ProductoPublico } from "../../lib/tiendaPublica";
import "./experiencia-tienda.css";

const dinero = (n: number) => n.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

// Cada destacado ocupa la pantalla, numerado, con letra grande y la foto que gira con el scroll.
// Todo el contenido está en el HTML (lo leen Google y los lectores de pantalla); el movimiento solo lo adorna.
export default function PlatosEstrella({ productos, productosHref }: { productos: ProductoPublico[]; productosHref: string }) {
  const raiz = useRef<HTMLElement>(null);
  const [activo, setActivo] = useState(0);

  useEffect(() => {
    const seccion = raiz.current;
    if (!seccion) return;
    const platos = [...seccion.querySelectorAll<HTMLElement>(".ps-plato")];
    const visto = new IntersectionObserver((entradas) => entradas.forEach((e) => {
      if (e.isIntersecting) {
        e.target.setAttribute("data-visto", "si");
        setActivo(Number((e.target as HTMLElement).dataset.indice));
      }
    }), { threshold: 0.35 });
    platos.forEach((p) => visto.observe(p));
    let cuadro = 0;
    const mover = () => {
      cuadro = 0;
      const alto = innerHeight;
      for (const p of platos) {
        const r = p.getBoundingClientRect();
        if (r.bottom < -alto || r.top > alto * 2) continue;
        // -1 cuando entra por abajo, 0 centrado, 1 cuando sale por arriba.
        const avance = Math.max(-1, Math.min(1, (alto / 2 - (r.top + r.height / 2)) / alto));
        p.style.setProperty("--avance", avance.toFixed(3));
      }
    };
    const alMover = () => { if (!cuadro) cuadro = requestAnimationFrame(mover); };
    mover();
    addEventListener("scroll", alMover, { passive: true });
    addEventListener("resize", alMover);
    return () => { visto.disconnect(); cancelAnimationFrame(cuadro); removeEventListener("scroll", alMover); removeEventListener("resize", alMover); };
  }, [productos.length]);

  if (!productos.length) return null;
  const total = String(productos.length).padStart(2, "0");
  return (
    <section ref={raiz} className="ps-seccion" aria-labelledby="ps-titulo">
      <div className="ps-encabezado">
        <div className="eyebrow">Lo más pedido</div>
        <h2 id="ps-titulo">Nuestros <em>destacados.</em></h2>
      </div>
      <div className="ps-contador" aria-hidden="true">
        <strong>{String(activo + 1).padStart(2, "0")}</strong>
        <span>/ {total}</span>
      </div>
      <ol className="ps-lista">
        {productos.map((p, i) => (
          <li key={p.id} className={`ps-plato${i % 2 ? " ps-par" : ""}`} data-indice={i}>
            <span className="ps-fondo" aria-hidden="true">{p.nombre}</span>
            <div className="ps-texto">
              <span className="ps-numero" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <small>{p.categoria.nombre}</small>
              <h3>{p.nombre}</h3>
              {p.descripcion && <p>{p.descripcion}</p>}
              <div className="ps-precio">
                <strong>{dinero(Number(p.precio))}</strong>
                {!(p.disponible && Number(p.stockActual) > 0) && <span>Agotado</span>}
              </div>
              <Link href={`${productosHref}/${p.id}`} prefetch={false} className="ps-boton">
                Ver y pedir <span aria-hidden="true">→</span>
              </Link>
            </div>
            <div className="ps-foto">
              <span className="ps-halo" aria-hidden="true" />
              {p.imagen ? <img src={foto(p.imagen, 800)} alt={p.nombre} loading="lazy" decoding="async" /> : <span className="ps-sin-foto" aria-hidden="true">{p.nombre.slice(0, 1)}</span>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
