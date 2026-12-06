"use client";
import { useEffect } from "react";
import "./pulido-tienda.css";
import "./modo-oscuro.css";

// Comportamientos táctiles de la tienda que viven fuera del estado de React:
// encabezado que se compacta al bajar, carrito y ficha que se cierran deslizando hacia abajo
// y el producto que vuela al carrito. Todo parte de la posición actual en pantalla.

const MOVIL = "(max-width: 760px)";
const CURVA = "cubic-bezier(.32,.72,0,1)"; // curva de las hojas de iOS

// Proyección de Apple: a dónde llegaría el gesto con su impulso (desaceleración tipo scroll).
const proyectar = (v: number, d = 0.998) => ((v / 1000) * d) / (1 - d);
// Más allá del borde el panel sigue al dedo cada vez menos.
const goma = (x: number, dim: number, c = 0.55) => (x * dim * c) / (dim + c * Math.abs(x));

function hoja(destino: EventTarget | null) {
  if (!(destino instanceof Element)) return null;
  const carrito = destino.closest(".cart-drawer.open");
  if (carrito) return { el: carrito as HTMLElement, fondo: document.querySelector(".drawer-backdrop") as HTMLElement | null, cerrar: carrito.querySelector<HTMLButtonElement>('.drawer-header button[aria-label="Cerrar carrito"]') };
  const ficha = destino.closest(".product-modal");
  if (ficha) return { el: ficha as HTMLElement, fondo: ficha.parentElement as HTMLElement | null, cerrar: ficha.querySelector<HTMLButtonElement>(".close-button") };
  return null;
}

// El gesto de cerrar solo empieza si todo lo que se puede desplazar bajo el dedo ya está arriba.
function alTope(desde: Element, hasta: Element) {
  for (let e: Element | null = desde; e && e !== hasta.parentElement; e = e.parentElement)
    if (e.scrollTop > 0 && e.scrollHeight > e.clientHeight) return false;
  return true;
}

function useHojasDeslizables() {
  useEffect(() => {
    let g: null | { h: NonNullable<ReturnType<typeof hoja>>; y0: number; arriba: boolean; arrastrando: boolean; historia: { y: number; t: number }[]; alto: number } = null;
    const inicio = (e: TouchEvent) => {
      if (!matchMedia(MOVIL).matches || e.touches.length !== 1) return;
      const h = hoja(e.target);
      if (!h || (e.target as Element).closest("input, textarea, select, .filter-row")) return;
      const y = e.touches[0].clientY;
      g = { h, y0: y, arriba: alTope(e.target as Element, h.el), arrastrando: false, historia: [{ y, t: e.timeStamp }], alto: h.el.getBoundingClientRect().height };
    };
    const mover = (e: TouchEvent) => {
      if (!g) return;
      const y = e.touches[0].clientY;
      const dy = y - g.y0;
      if (!g.arrastrando) {
        // Umbral de 8 px antes de decidir: si va hacia abajo y no hay nada que desplazar, es para cerrar.
        if (Math.abs(dy) < 8) return;
        if (dy < 0 || !g.arriba) { g = null; return; }
        g.arrastrando = true;
        g.y0 = y; // sin salto: la hoja arranca pegada al dedo desde aquí
        // 1:1 con el dedo: sin transición mientras arrastra (gana a la transición !important del CSS).
        g.h.el.style.setProperty("transition", "none", "important");
        g.h.fondo?.style.setProperty("transition", "none", "important");
      }
      e.preventDefault();
      const d = y - g.y0;
      const desplazado = d >= 0 ? d : goma(d, g.alto);
      g.h.el.style.transform = `translateY(${desplazado}px)`;
      if (g.h.fondo) g.h.fondo.style.opacity = String(Math.max(0, 1 - Math.max(0, d) / g.alto));
      g.historia.push({ y, t: e.timeStamp });
      if (g.historia.length > 5) g.historia.shift();
    };
    const fin = () => {
      if (!g) return;
      const { h, historia, alto } = g;
      const arrastraba = g.arrastrando;
      g = null;
      if (!arrastraba) return;
      const a = historia[0], b = historia[historia.length - 1];
      const v = b.t > a.t ? ((b.y - a.y) / (b.t - a.t)) * 1000 : 0;
      const actual = new DOMMatrixReadOnly(getComputedStyle(h.el).transform).m42;
      const cierra = actual + proyectar(v) > alto * 0.45;
      const ms = Math.round(Math.min(450, Math.max(220, (cierra ? alto - actual : actual) / Math.max(1, Math.abs(v) / 1000))));
      // important: la regla global de movimiento reducido no debe congelar la hoja a medio camino.
      h.el.style.setProperty("transition", `transform ${ms}ms ${CURVA}`, "important");
      h.fondo?.style.setProperty("transition", `opacity ${ms}ms ${CURVA}`, "important");
      if (cierra) {
        h.el.style.transform = `translateY(${alto + 20}px)`;
        if (h.fondo) h.fondo.style.opacity = "0";
        window.setTimeout(() => {
          h.cerrar?.click();
          // El carrito queda montado: se limpia para que su clase vuelva a mandar.
          requestAnimationFrame(() => {
            h.el.style.transition = h.el.style.transform = "";
            if (h.fondo) h.fondo.style.transition = h.fondo.style.opacity = "";
          });
        }, ms);
      } else {
        h.el.style.transform = "";
        if (h.fondo) h.fondo.style.opacity = "";
        window.setTimeout(() => {
          if (!h.el.style.transform) h.el.style.transition = "";
          if (h.fondo && !h.fondo.style.opacity) h.fondo.style.transition = "";
        }, ms);
      }
    };
    document.addEventListener("touchstart", inicio, { passive: true });
    document.addEventListener("touchmove", mover, { passive: false });
    document.addEventListener("touchend", fin);
    document.addEventListener("touchcancel", fin);
    return () => {
      document.removeEventListener("touchstart", inicio);
      document.removeEventListener("touchmove", mover);
      document.removeEventListener("touchend", fin);
      document.removeEventListener("touchcancel", fin);
    };
  }, []);
}

function useEncabezadoCompacto() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".figma-store .site-header");
    if (!header) return;
    let anterior = scrollY, cuadro = 0;
    const revisar = () => {
      cuadro = 0;
      const y = scrollY;
      header.classList.toggle("compacta", y > 8);
      // Como Safari: al bajar se esconde la búsqueda; al subir vuelve.
      if (Math.abs(y - anterior) > 6) {
        header.classList.toggle("sin-busqueda", y > anterior && y > 160);
        anterior = y;
      }
    };
    const alDesplazar = () => { if (!cuadro) cuadro = requestAnimationFrame(revisar); };
    // Los filtros del catálogo se pegan justo debajo del encabezado, mida lo que mida.
    const medida = new ResizeObserver(() => document.documentElement.style.setProperty("--alto-encabezado", `${header.offsetHeight}px`));
    medida.observe(header);
    revisar();
    addEventListener("scroll", alDesplazar, { passive: true });
    return () => { removeEventListener("scroll", alDesplazar); cancelAnimationFrame(cuadro); medida.disconnect(); };
  }, []);
}

function fotoDe(boton: Element) {
  const zona = boton.closest(".product-card, .product-modal, .carta-item, .ps-plato");
  const el = zona?.querySelector<HTMLElement>(".product-photo, .detail-photo, img");
  if (!el) return null;
  const img = el instanceof HTMLImageElement ? el.currentSrc || el.src : el.querySelector("img")?.currentSrc || "";
  const fondo = img ? `url("${img}")` : getComputedStyle(el).backgroundImage;
  return { rect: el.getBoundingClientRect(), fondo: fondo && fondo !== "none" ? fondo : "" };
}

function useVueloAlCarrito() {
  useEffect(() => {
    const alPresionar = (e: MouseEvent) => {
      const boton = (e.target as Element | null)?.closest?.(".add-button, .product-modal .button.primary");
      if (!boton || (boton as HTMLButtonElement).disabled) return;
      const carrito = document.querySelector<HTMLElement>('.figma-store button.cart-button[aria-label^="Carrito"]');
      const contador = carrito?.querySelector("span");
      if (!carrito || !contador) return;
      const antes = contador.textContent;
      const origen = fotoDe(boton);
      // Se anima solo si el carrito de verdad cambió (un producto con opciones abre su ficha).
      window.setTimeout(() => {
        if (contador.textContent === antes) return;
        navigator.vibrate?.(12);
        const destino = carrito.getBoundingClientRect();
        if (origen?.fondo) {
          const lado = Math.min(96, Math.max(56, origen.rect.width * 0.45));
          const x0 = origen.rect.left + origen.rect.width / 2 - lado / 2;
          const y0 = origen.rect.top + origen.rect.height / 2 - lado / 2;
          const dx = destino.left + destino.width / 2 - (x0 + lado / 2);
          const dy = destino.top + destino.height / 2 - (y0 + lado / 2);
          const vuelo = document.createElement("div");
          vuelo.className = "vuelo-carrito";
          Object.assign(vuelo.style, { left: `${x0}px`, top: `${y0}px`, width: `${lado}px`, height: `${lado}px`, backgroundImage: origen.fondo });
          document.body.appendChild(vuelo);
          // Arco: sube un poco y cae hacia el carrito, encogiéndose.
          vuelo.animate(
            [
              { transform: "translate(0,0) scale(1)", opacity: 1 },
              { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 90}px) scale(.7)`, opacity: 1, offset: 0.45 },
              { transform: `translate(${dx}px, ${dy}px) scale(.18)`, opacity: 0.4 },
            ],
            { duration: 620, easing: "cubic-bezier(.45,0,.55,1)" },
          ).finished.finally(() => {
            vuelo.remove();
            carrito.animate([{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 380, easing: CURVA });
          });
        } else carrito.animate([{ transform: "scale(1)" }, { transform: "scale(1.18)" }, { transform: "scale(1)" }], { duration: 380, easing: CURVA });
      }, 0);
    };
    document.addEventListener("click", alPresionar, true);
    return () => document.removeEventListener("click", alPresionar, true);
  }, []);
}


// La foto de la tarjeta crece hasta su lugar en la ficha (modal o página del producto):
// el ojo sigue el mismo objeto y entiende de dónde vino lo que se abrió.
function useFotoQueCrece() {
  useEffect(() => {
    let origen: null | { rect: DOMRect; fondo: string; t: number } = null;
    const alPresionar = (e: MouseEvent) => {
      const zona = (e.target as Element | null)?.closest?.(".product-card .image-button, .product-card .add-button, .product-card .product-name");
      if (!zona) return;
      const foto = zona.closest(".product-card")?.querySelector<HTMLElement>(".product-photo");
      if (!foto) return;
      const fondo = getComputedStyle(foto).backgroundImage;
      origen = fondo && fondo !== "none" ? { rect: foto.getBoundingClientRect(), fondo, t: performance.now() } : null;
    };
    const crecer = (destino: HTMLElement) => {
      const o = origen;
      origen = null;
      if (!o || performance.now() - o.t > 2500) return;
      requestAnimationFrame(() => {
        const r = destino.getBoundingClientRect();
        if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
        const clon = document.createElement("div");
        clon.className = "foto-que-crece";
        Object.assign(clon.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, backgroundImage: o.fondo });
        document.body.appendChild(clon);
        destino.style.visibility = "hidden";
        // FLIP: empieza encima de la tarjeta y se expande a su lugar final.
        const sx = o.rect.width / r.width, sy = o.rect.height / r.height;
        const dx = o.rect.left - r.left, dy = o.rect.top - r.top;
        clon.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, borderRadius: "14px" },
            { transform: "none", borderRadius: "0px" },
          ],
          { duration: 480, easing: CURVA },
        ).finished.finally(() => {
          destino.style.visibility = "";
          clon.remove();
        });
      });
    };
    const observador = new MutationObserver((cambios) => {
      if (!origen) return;
      for (const c of cambios)
        for (const n of c.addedNodes) {
          if (!(n instanceof HTMLElement)) continue;
          const destino = n.matches(".product-modal, .product-page, .modal-backdrop, section")
            ? n.querySelector<HTMLElement>(".detail-photo, .product-page-photo img")
            : n.querySelector?.<HTMLElement>(".detail-photo, .product-page-photo img");
          if (destino) return crecer(destino);
        }
    });
    observador.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", alPresionar, true);
    return () => { observador.disconnect(); document.removeEventListener("click", alPresionar, true); };
  }, []);
}

// Mientras la foto llega se ve una caja con brillo en lugar de un hueco.
function useFotosConCarga() {
  useEffect(() => {
    const vistas = new WeakSet<Element>();
    const revisar = (raiz: ParentNode) => {
      raiz.querySelectorAll<HTMLElement>(".product-photo, .detail-photo").forEach((el) => {
        if (vistas.has(el)) return;
        vistas.add(el);
        const url = /url\(["']?(.*?)["']?\)/.exec(el.style.backgroundImage)?.[1];
        if (!url) return;
        const img = new Image();
        img.src = url;
        if (img.complete) return;
        el.classList.add("foto-cargando");
        const listo = () => el.classList.remove("foto-cargando");
        img.onload = img.onerror = listo;
      });
    };
    revisar(document);
    const observador = new MutationObserver((cambios) => {
      for (const c of cambios) for (const n of c.addedNodes) if (n instanceof HTMLElement) revisar(n.parentElement || n);
    });
    observador.observe(document.body, { childList: true, subtree: true });
    return () => observador.disconnect();
  }, []);
}

export default function PulidoTienda() {
  useHojasDeslizables();
  useEncabezadoCompacto();
  useVueloAlCarrito();
  useFotoQueCrece();
  useFotosConCarga();
  return null;
}
