"use client";
import { foto } from "../../lib/fotos";
import { useEffect, useState } from "react";
import "./experiencia-tienda.css";

const DURACION = 1100;

// Logo y contador de 0 a 100 solo en la primera visita de la sesión. La página ya cargó por
// detrás; la pantalla se abre en dos y desaparece. Nunca bloquea más de un segundo.
export default function PantallaCarga({ clave, logo, nombre }: { clave: string; logo: string; nombre: string }) {
  const [fase, setFase] = useState<"oculta" | "contando" | "saliendo">("oculta");
  const [cuenta, setCuenta] = useState(0);

  useEffect(() => {
    const llave = `pp-carga-${clave}`;
    try {
      if (sessionStorage.getItem(llave)) return;
      sessionStorage.setItem(llave, "1");
    } catch {
      return;
    }
    setFase("contando");
    const inicio = performance.now();
    let cuadro = 0;
    const paso = (t: number) => {
      const avance = Math.min(1, (t - inicio) / DURACION);
      // Rápido al principio, se frena al llegar a 100.
      setCuenta(Math.round(100 * (1 - Math.pow(1 - avance, 3))));
      if (avance < 1) cuadro = requestAnimationFrame(paso);
      else setFase("saliendo");
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [clave]);

  useEffect(() => {
    if (fase !== "saliendo") return;
    const t = setTimeout(() => setFase("oculta"), 750);
    return () => clearTimeout(t);
  }, [fase]);

  if (fase === "oculta") return null;
  return (
    <div className={`pc-pantalla pc-${fase}`} aria-hidden="true" onClick={() => setFase("saliendo")}>
      <span className="pc-mitad pc-arriba" />
      <span className="pc-mitad pc-abajo" />
      <div className="pc-centro">
        {logo ? <img src={foto(logo, 400)} alt="" /> : <strong className="pc-nombre">{nombre}</strong>}
        <span className="pc-cuenta">{String(cuenta).padStart(3, "0")}<small>%</small></span>
        <span className="pc-barra"><i style={{ transform: `scaleX(${cuenta / 100})` }} /></span>
      </div>
    </div>
  );
}
