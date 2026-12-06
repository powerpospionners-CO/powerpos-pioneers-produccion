"use client";
import { foto as fotoReducida } from "../../lib/fotos";
import { useRef, useState } from "react";
import Link from "next/link";
import "./experiencia-tienda.css";

type ProductoCarta = { id: number; name: string; description: string; price: number; category: string; image: string; disponible: boolean };

// Carta de restaurante: nombre, descripción y precio en lista. Con mouse, la foto sigue al cursor;
// en el celular, tocar un producto la abre debajo junto con el botón para agregar.
export default function CartaInteractiva<P extends ProductoCarta>({ productos, href, dinero, onAgregar, textoAgregar }: {
  productos: P[];
  href: (p: P) => string;
  dinero: (n: number) => string;
  onAgregar: (p: P) => void;
  textoAgregar: (p: P) => string;
}) {
  const [abierto, setAbierto] = useState<number | null>(null);
  const [vista, setVista] = useState<P | null>(null);
  const foto = useRef<HTMLDivElement>(null);
  const grupos = productos.reduce<{ categoria: string; items: P[] }[]>((acc, p) => {
    const g = acc.find((x) => x.categoria === p.category);
    if (g) g.items.push(p);
    else acc.push({ categoria: p.category, items: [p] });
    return acc;
  }, []);
  const seguir = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !foto.current) return;
    // Relativo a la carta: un ancestro con transform rompería position: fixed.
    const caja = e.currentTarget.getBoundingClientRect();
    foto.current.style.transform = `translate(${e.clientX - caja.left + 36}px, ${e.clientY - caja.top - 120}px)`;
  };

  return (
    <div className="carta" onPointerMove={seguir} onPointerLeave={() => setVista(null)}>
      {grupos.map((g, gi) => (
        <section key={g.categoria} className="carta-grupo" aria-labelledby={`carta-${gi}`}>
          <h3 id={`carta-${gi}`}><span aria-hidden="true">{String(gi + 1).padStart(2, "0")}</span>{g.categoria}</h3>
          <ul>
            {g.items.map((p) => {
              const abiertoAhora = abierto === p.id;
              return (
                <li key={p.id} className={`carta-item${abiertoAhora ? " carta-abierto" : ""}${p.disponible ? "" : " carta-agotado"}`}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setVista(p)}>
                  <button type="button" className="carta-fila" aria-expanded={abiertoAhora} onClick={() => setAbierto(abiertoAhora ? null : p.id)}>
                    <span className="carta-nombre">{p.name}</span>
                    <span className="carta-puntos" aria-hidden="true" />
                    <span className="carta-precio">{p.disponible ? dinero(p.price) : "Agotado"}</span>
                  </button>
                  {p.description && <p className="carta-descripcion">{p.description}</p>}
                  <div className="carta-detalle" hidden={!abiertoAhora}>
                    {p.image && <img src={fotoReducida(p.image, 160)} alt={p.name} loading="lazy" decoding="async" />}
                    <div>
                      <button type="button" className="add-button" disabled={!p.disponible} onClick={() => onAgregar(p)}>{textoAgregar(p)}</button>
                      <Link href={href(p)} prefetch={false} className="carta-ver">Ver detalle →</Link>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div ref={foto} className={`carta-flotante${vista?.image ? " carta-flotante-visible" : ""}`} aria-hidden="true">
        {vista?.image && <img key={vista.id} src={fotoReducida(vista.image, 800)} alt="" />}
        {vista && <span>{vista.name}</span>}
      </div>
    </div>
  );
}
