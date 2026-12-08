"use client";
import { foto, foto as fotoAncho } from "../../../lib/fotos";
import { bloquesLegales } from "../../../lib/legalPowerpos";
import {
  FormEvent,
  useMemo,
  useState,
  useEffect,
  useRef,
  createContext,
  useContext,
  type CSSProperties,
} from "react";
import Link from "next/link";
import HorarioTienda from "../../../components/HorarioTienda";
import MapaEmpresa from "../../../components/MapaEmpresa";
import ProductoWeb from "../../../components/ProductoWeb";
import InicioComercial from "../../../components/InicioComercial";
import CartaInteractiva from "../../../components/tienda/CartaInteractiva";
import PantallaCarga from "../../../components/tienda/PantallaCarga";
import PulidoTienda from "../../../components/tienda/PulidoTienda";
import AnaliticaTienda from "../../../components/AnaliticaTienda";
import ReservaTienda from "../../../components/tienda/ReservaTienda";
import CuentaTienda from "../../../components/tienda/CuentaTienda";
import BoletinTienda from "../../../components/tienda/BoletinTienda";
import OpcionesProducto from "../../../components/tienda/OpcionesProducto";
import ExperienciaVisual from "../../../components/tienda/ExperienciaVisual";
import {
  claveLinea,
  etiquetaOpciones,
  normalizarOpciones,
  precioLinea,
  stockReferencia,
  sinOpciones,
  tieneOpciones,
  type OpcionesLinea,
} from "../../../lib/opcionesTienda";
import { EVENTO_CUENTA, encabezadoCuenta, leerToken } from "../../../lib/cuentaTienda";
import { solicitarTienda } from "../../../lib/tiendaPublica";
import { redesTienda } from "../../../lib/comercioTienda";
import {
  rutaCategoria,
  rutasTienda,
  type SeccionTienda,
} from "../../../lib/seccionesTienda";
import { responderTienda } from "../../../lib/atencionTienda";
import { temaTienda } from "../../../lib/temaTienda";
import {
  existenciasTienda,
  puedePedirProducto,
} from "../../../lib/existenciasTienda";
import type { TiendaPublica } from "../../../lib/tiendaPublica";
import { PedidoTienda } from "./PedidoTienda";
import "./tienda.css";
import "./experiencia.css";
const Marca = createContext({ nombre: "", logo: "", inicio: "/" });

type Product = {
  id: number;
  name: string;
  description: string;
  price: number;
  category: string;
  country: string;
  image: string;
  disponible: boolean;
  stock: number;
  unidad: string;
  size: string;
  heat: string;
  imagePosition: string;
};

type CartItem = Product & { quantity: number; linea: string; opciones: OpcionesLinea };

const money = (value: number) => `$${value.toLocaleString("es-CO")}`;
const nombresPoliticas: Record<string, [string, string]> = {
  terminos: ["Términos y condiciones", "Términos"],
  envios: ["Envíos y entregas", "Envíos"],
  cambios: ["Cambios", "Cambios"],
  devoluciones: ["Devoluciones y derecho de retracto", "Devoluciones"],
  cookies: ["Cookies y almacenamiento", "Cookies"],
  privacidad: ["Privacidad y tratamiento de datos", "Privacidad"],
};
// Términos primero; el resto conserva el orden guardado por la empresa.
const politicasPublicadas = (p?: Record<string, string>) =>
  Object.entries(p || {})
    .filter(([, texto]) => texto?.trim())
    .sort(([a], [b]) => Number(b === "terminos") - Number(a === "terminos"));

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    usuario: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    cart: (
      <>
        <path d="M3 4h2l2 11h10l2-8H6" />
        <circle cx="9" cy="20" r="1" />
        <circle cx="17" cy="20" r="1" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16M4 12h16M4 17h16" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    plus: <path d="M12 5v14M5 12h14" />,
    minus: <path d="M5 12h14" />,
    trash: (
      <>
        <path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" />
      </>
    ),
    arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
    chat: (
      <>
        <path d="M20 15a3 3 0 0 1-3 3H9l-5 3 1.6-4A7 7 0 0 1 4 12V9a5 5 0 0 1 5-5h8a3 3 0 0 1 3 3Z" />
      </>
    ),
    send: <path d="m3 11 18-8-7 18-3-7-8-3Zm8 3 4-4" />,
    chevron: <path d="m8 10 4 4 4-4" />,
    instagram: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r=".5" fill="currentColor" />
      </>
    ),
    pin: (
      <>
        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
        <circle cx="12" cy="10" r="2.5" />
      </>
    ),
    whatsapp: (
      <>
        <path d="M20 11.5a8 8 0 0 1-11.8 7L4 20l1.4-4A8 8 0 1 1 20 11.5Z" />
        <path d="M9 8.5c.5 2 2 3.5 4.5 4.5" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
    check: <path d="m5 12 4 4 10-10" />,
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function Logo({ light = false }: { light?: boolean }) {
  const marca = useContext(Marca);
  return (
    <Link
      prefetch={false}
      className={`logo ${light ? "logo-light" : ""}`}
      href={marca.inicio}
      aria-label={`${marca.nombre}, inicio`}
    >
      {marca.logo ? (
        <img className="company-logo" src={foto(marca.logo, 400)} alt={marca.nombre} />
      ) : (
        <span className="logo-mark">{marca.nombre.slice(0, 1)}</span>
      )}
      <span>
        <strong>{marca.nombre}</strong>
        <small>TIENDA EN LÍNEA</small>
      </span>
    </Link>
  );
}

function Quantity({
  value,
  onChange,
  compact = false,
  max = 9999,
  disabled = false,
}: {
  value: number;
  onChange: (n: number) => void;
  compact?: boolean;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <div
      className={`quantity ${compact ? "compact" : ""}`}
      aria-label="Selector de cantidad"
    >
      <button
        onClick={() => onChange(Math.max(1, value - 1))}
        aria-label="Disminuir cantidad"
        disabled={disabled || value <= 1}
      >
        <Icon name="minus" size={15} />
      </button>
      <span>{max <= 0 ? 0 : value}</span>
      <button
        onClick={() => onChange(Math.min(max, value + 1))}
        aria-label="Aumentar cantidad"
        disabled={disabled || value >= max}
      >
        <Icon name="plus" size={15} />
      </button>
    </div>
  );
}

function ProductImage({
  product,
  className = "",
}: {
  product: Product;
  className?: string;
}) {
  return (
    <div
      className={`product-photo ${className}`}
      style={{
        backgroundImage: product.image
          ? `url(${JSON.stringify(foto(product.image, className.includes("detail-photo") ? 1600 : 800))})`
          : "none",
        backgroundPosition: "center",
        backgroundSize: "contain",
      }}
    >
      {product.country && (
        <span className="country-badge">{product.country}</span>
      )}
      {!product.image && (
        <span className="image-placeholder">{product.name}</span>
      )}
    </div>
  );
}

function App({
  tienda,
  slug,
  seccion = "inicio",
  productoId,
  categoriaId,
  noEncontrada = false,
  rutas = rutasTienda(slug),
  navegar,
}: {
  tienda: TiendaPublica;
  slug: string;
  seccion?: SeccionTienda;
  productoId?: number;
  categoriaId?: number;
  noEncontrada?: boolean;
  rutas?: Record<SeccionTienda, string>;
  navegar?: (href: string) => void;
}) {
  const t = tienda.config;
  const products: Product[] = useMemo(
    () =>
      tienda.productos.map((p) => ({
        id: p.id,
        name: p.nombre,
        description: p.descripcion || "",
        price: Number(p.precio),
        category: p.categoria.nombre,
        country: p.origen || "",
        size: p.presentacion || "Consultar presentación",
        heat:
          p.disponible && Number(p.stockActual) > 0
            ? "Disponible para consultar"
            : "Agotado",
        imagePosition: "center",
        image: p.imagen || "",
        disponible: puedePedirProducto(p.stockActual, 1, p.disponible),
        stock: existenciasTienda(p.stockActual),
        unidad: p.ventaGranel
          ? ["l", "ml"].includes(p.unidadGranel || "")
            ? "ml"
            : "g"
          : "unidades",
      })),
    [tienda.productos],
  );
  const categories = useMemo(
    () =>
      [...new Set(products.map((p) => p.category))].map((name, i) => ({
        name,
        id:
          tienda.productos.find((p) => p.categoria.nombre === name)
            ?.categoriaId || 0,
        kicker: "Descubre la selección",
        pos: "center",
        tone: ["orange", "red", "green", "purple", "ochre"][i % 5],
        image:
          t.imagenesCategorias?.find(
            (c) =>
              c.categoriaId ===
              tienda.productos.find((p) => p.categoria.nombre === name)
                ?.categoriaId,
          )?.imagen ||
          products.find(
            (p) =>
              p.category === name &&
              p.image &&
              p.image !== tienda.logo &&
              p.image !== t.portada,
          )?.image ||
          "",
      })),
    [products, t.imagenesCategorias, t.portada, tienda.logo, tienda.productos],
  );
  const origins = [...new Set(products.map((p) => p.country).filter(Boolean))];
  const telefono = (t.whatsapp || tienda.telefono || "").replace(/\D/g, "");
  const whatsappNumero = telefono.length === 10 ? "57" + telefono : telefono;
  const whatsappUrl = /^\d{10,15}$/.test(whatsappNumero)
    ? "https://wa.me/" + whatsappNumero
    : "";
  const instagram =
    redesTienda(t).find((r) => r.nombre === "Instagram")?.url || "";
  const titulo = t.titulo || tienda.nombre;
  const palabrasTitulo = titulo.trim().split(/\s+/);
  const acento = palabrasTitulo.pop();
  const portada = t.portada || "/tienda/portada-ingredientes.png";
  const tema = temaTienda(
    t.color,
    t.coloresAutomaticos !== false ? t.paletaLogo?.secundario : undefined,
  );
  const style = {
    ...tema,
    "--orange": tema["--store-brand"],
    "--orange-dark": tema["--store-brand"],
    "--cream": "color-mix(in srgb, var(--orange) 8%, #fffaf0)",
    "--paper": "color-mix(in srgb, var(--orange) 2%, white)",
    "--green": tema["--store-secondary"],
    "--brand-on": tema["--store-on-brand"],
    "--hero-image": `url(${JSON.stringify(foto(portada, 1600))})`,
  } as CSSProperties;
  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState("");
  const categoriaActual = categoriaId
    ? tienda.productos.find((p) => p.categoriaId === categoriaId)?.categoria
        .nombre
    : undefined;
  const vista =
    noEncontrada || (categoriaId && !categoriaActual) ? "no-encontrada" : seccion;
  const [category, setCategory] = useState(categoriaActual || "Todos");
  useEffect(() => {
    setCategory(categoriaActual || "Todos");
  }, [categoriaId, categoriaActual]);
  const [country, setCountry] = useState("Todos");
  const [sort, setSort] = useState("destacados");
  const [vistaCatalogo, setVistaCatalogo] = useState<"carta" | "tarjetas">(t.catalogoCarta ? "carta" : "tarjetas");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = products.find((p) => p.id === selectedId) || null;
  const [opcionesSel, setOpcionesSel] = useState<OpcionesLinea>(sinOpciones());
  const setSelected = (p: Product | null) => {
    setSelectedId(p?.id ?? null);
    setOpcionesSel(sinOpciones());
  };
  const publico = (id: number) => tienda.productos.find((p) => p.id === id);
  // Mesa del QR: se conserva en la pestaña mientras el cliente sigue pidiendo.
  const [mesa, setMesa] = useState<{ numero: number; token: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const numero = Number(q.get("mesa"));
    const token = q.get("t") || "";
    try {
      if (numero > 0 && /^[\w-]{16}$/.test(token)) {
        sessionStorage.setItem(`mesa:${slug}`, JSON.stringify({ numero, token }));
        setMesa({ numero, token });
      } else {
        const guardada = JSON.parse(sessionStorage.getItem(`mesa:${slug}`) || "null");
        if (guardada?.numero > 0) setMesa(guardada);
      }
    } catch {
      if (numero > 0) setMesa({ numero, token });
    }
  }, [slug]);
  const [favoritos, setFavoritos] = useState<number[] | null>(null);
  useEffect(() => {
    if (!t.cuentasHabilitadas) return;
    const cargar = () => {
      if (!leerToken(slug)) return setFavoritos(null);
      solicitarTienda<{ favoritos: number[] }>(`/tiendas/${encodeURIComponent(slug)}/cuenta/extras`, { headers: encabezadoCuenta(slug) })
        .then((r) => setFavoritos(r.favoritos))
        .catch(() => setFavoritos(null));
    };
    cargar();
    window.addEventListener(EVENTO_CUENTA, cargar);
    return () => window.removeEventListener(EVENTO_CUENTA, cargar);
  }, [slug, t.cuentasHabilitadas]);
  const marcarFavorito = (productoId: number, favorito: boolean) =>
    solicitarTienda<{ favoritos: number[] }>(`/tiendas/${encodeURIComponent(slug)}/cuenta/favoritos`, {
      method: "POST",
      headers: encabezadoCuenta(slug),
      body: JSON.stringify({ productoId, favorito }),
    })
      .then((r) => setFavoritos(r.favoritos))
      .catch(() => undefined);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkout, setCheckout] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("pedido")) {
      setCartOpen(true);
      setCheckout(true);
    }
  }, []);
  const [toast, setToast] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMinimized, setChatMinimized] = useState(false);
  const [chatMessages, setChatMessages] = useState<
    { from: "user" | "bot"; text: string }[]
  >([]);
  const [chatProductos, setChatProductos] = useState<number[]>([]);
  const [chatInput, setChatInput] = useState("");
  const typing = false;
  const [chatFailed, setChatFailed] = useState(false);
  const [delivery, setDelivery] = useState("recogida");
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const active = selected || cartOpen;
    if (!active) return;
    const prev = document.activeElement as HTMLElement | null;
    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = el.querySelector<HTMLElement>(
      selected ? ".product-modal" : ".cart-drawer",
    );
    panel?.querySelector<HTMLElement>("button,input,a[href]")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelected(null);
        setCartOpen(false);
      }
      if (e.key === "Tab" && panel) {
        const nodes = [
          ...panel.querySelectorAll<HTMLElement>(
            "button:not(:disabled),a[href],input,select,textarea",
          ),
        ];
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.removeEventListener("keydown", key);
      prev?.focus();
    };
  }, [selected, cartOpen, checkout]);
  const [orderData, setOrderData] = useState({
    name: "",
    phone: "",
    address: "",
    notes: "",
  });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = products.filter(
      (p) =>
        (!term ||
          `${p.name} ${p.description} ${p.country} ${p.category}`
            .toLowerCase()
            .includes(term)) &&
        (category === "Todos" || p.category === category) &&
        (country === "Todos" || p.country === country),
    );
    return [...list].sort((a, b) =>
      sort === "menor"
        ? a.price - b.price
        : sort === "mayor"
          ? b.price - a.price
          : a.id - b.id,
    );
  }, [search, category, country, sort, products]);

  // Precio y disponibilidad con el catálogo vigente; las existencias se suman entre líneas del mismo producto.
  const currentCart = cart.map((item) => {
    const base = products.find((p) => p.id === item.id);
    const precio = precioLinea(publico(item.id), item.opciones);
    const unidades = cart
      .filter((x) => x.id === item.id)
      .reduce((s, x) => s + x.quantity, 0);
    const porReferencia = cart.filter(x=>x.id===item.id && x.opciones.codigoVarianteId===item.opciones.codigoVarianteId).reduce((s,x)=>s+x.quantity,0);
    return {
      ...item,
      ...base,
      quantity: item.quantity,
      linea: item.linea,
      opciones: item.opciones,
      price: precio ?? 0,
      stock: Math.min(base?.stock || 0, stockReferencia(publico(item.id), item.opciones)),
      image: publico(item.id)?.referencias?.find(r => r.id === item.opciones.codigoVarianteId)?.imagen || base?.image || item.image,
      etiqueta: etiquetaOpciones(publico(item.id), item.opciones),
      disponible:
        !!base &&
        precio !== null && porReferencia <= stockReferencia(publico(item.id), item.opciones) &&
        puedePedirProducto(base.stock, unidades, base.disponible),
    };
  });
  const totalCount = currentCart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = currentCart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );

  const addToCart = (
    product: Product,
    quantity = quantities[product.id] || 1,
    opciones: OpcionesLinea = sinOpciones(),
  ) => {
    if (!product.disponible || precioLinea(publico(product.id), opciones) === null) return;
    const o = normalizarOpciones(opciones);
    const linea = claveLinea(product.id, o);
    setCart((current) => {
      const found = current.find((item) => item.linea === linea);
      const otras = current
        .filter((item) => item.id === product.id && item.linea !== linea)
        .reduce((s, item) => s + item.quantity, 0);
      const otrasReferencia = current.filter(x=>x.id===product.id && x.opciones.codigoVarianteId===o.codigoVarianteId && x.linea!==linea).reduce((s,x)=>s+x.quantity,0);
      const max = Math.max(0, Math.min(product.stock - otras, stockReferencia(publico(product.id),o) - otrasReferencia));
      if (!found && max <= 0) return current;
      return found
        ? current.map((item) =>
            item.linea === linea
              ? { ...item, quantity: Math.min(max, item.quantity + quantity) }
              : item,
          )
        : [
            ...current,
            { ...product, quantity: Math.min(max, quantity), linea, opciones: o },
          ];
    });
    setToast(`${product.name} se agregó al carrito`);
    window.setTimeout(() => setToast(""), 2600);
  };

  const updateCart = (linea: string, quantity: number) =>
    setCart((current) => {
      const item = current.find((x) => x.linea === linea);
      if (!item) return current;
      const otras = current
        .filter((x) => x.id === item.id && x.linea !== linea)
        .reduce((s, x) => s + x.quantity, 0);
      const otrasReferencia = current.filter(x=>x.id===item.id && x.opciones.codigoVarianteId===item.opciones.codigoVarianteId && x.linea!==linea).reduce((s,x)=>s+x.quantity,0);
      const max = Math.min((products.find((p) => p.id === item.id)?.stock || 0) - otras, stockReferencia(publico(item.id),item.opciones) - otrasReferencia);
      return current.map((x) =>
        x.linea === linea
          ? { ...x, quantity: Math.max(1, Math.min(max, quantity)) }
          : x,
      );
    });
  const removeCart = (linea: string) =>
    setCart((current) => current.filter((item) => item.linea !== linea));

  const applyCategory = (name: string) => {
    setCategory(name);
    document
      .querySelector("#productos")
      ?.scrollIntoView({ behavior: "smooth" });
  };

  const quickChat = (label: string) => {
    setChatFailed(false);
    setChatMessages((c) => [...c, { from: "user", text: label }]);
    if (label === "Hablar con un asesor") {
      if (whatsappUrl)
        window.open(whatsappUrl, "_blank", "noopener,noreferrer");
      else
        setChatMessages((c) => [
          ...c,
          {
            from: "bot",
            text: tienda.telefono
              ? "Puedes comunicarte al " + tienda.telefono
              : "El negocio todavía no ha configurado un canal de contacto.",
          },
        ]);
      return;
    }
    let response =
      "Puedo ayudarte a buscar en el catálogo. Para entregas, pagos y otras consultas, contacta directamente con el negocio.";
    if (label === "Consultar mi carrito") {
      setCartOpen(true);
      setChatOpen(false);
      response = totalCount
        ? `Tienes ${totalCount} productos por ${money(subtotal)}.`
        : "Tu carrito está vacío.";
    } else if (label === "Cómo hacer un pedido")
      response =
        "Agrega productos al carrito, revisa cantidades y completa tus datos. Una solicitud no confirma el pago ni la entrega.";
    else if (label === "Buscar un producto") {
      document.querySelector<HTMLInputElement>("#buscador-tienda")?.focus();
      response = "Escribe el nombre en el buscador o en este chat.";
    } else {
      const resultado = responderTienda(
        label.replace(/^Ver /, "").replace(/^Quiero consultar /, ""),
        tienda,
        chatProductos,
      );
      response = resultado.texto;
      setChatFailed(resultado.derivar);
      setChatProductos(resultado.productoIds);
    }
    setChatMessages((c) => [...c, { from: "bot", text: response }]);
  };

  const submitChat = (event: FormEvent) => {
    event.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput;
    setChatInput("");
    quickChat(text);
  };

  const whatsappOrder = () => {
    const lines = currentCart
      .map((i) => `• ${i.name}${i.etiqueta ? ` (${i.etiqueta})` : ""} x${i.quantity} — ${money(i.price * i.quantity)}`)
      .join("\n");
    const deliveryText =
      delivery === "domicilio"
        ? `Domicilio${orderData.address ? `: ${orderData.address}` : ""}`
        : "Recogida (sujeta a confirmación)";
    const message = `Hola, ${tienda.nombre}. Quiero consultar este pedido:\n\n${lines}\n\nSubtotal productos: ${money(subtotal)}\nEnvío: Por confirmar\n\nNombre: ${orderData.name}\nTeléfono: ${orderData.phone}\nEntrega: ${deliveryText}\nNotas: ${orderData.notes || "Sin notas"}\n\nEntiendo que disponibilidad, envío y pago se confirman por WhatsApp.`;
    if (whatsappUrl)
      window.open(
        `${whatsappUrl}?text=${encodeURIComponent(message)}`,
        "_blank",
        "noopener,noreferrer",
      );
  };

  return (
    <Marca.Provider
      value={{
        nombre: tienda.nombre,
        logo: tienda.logo || "",
        inicio: rutas.inicio,
      }}
    >
      <div ref={panelRef} className={`figma-store app-shell${t.modoOscuro ? " oscuro-auto" : ""}`} style={style}>
        <ExperienciaVisual />
        {t.pantallaCarga && <PantallaCarga clave={slug} logo={tienda.logo} nombre={tienda.nombre} />}
        <PulidoTienda />
        <div className="announcement">
          {tienda.nombre} <span />{" "}
          <HorarioTienda
            horarios={t.horarios}
            anterior={t.horario}
            compacto
            href={`${rutas.contacto}#horarios`}
          />
        </div>
        <header className="site-header">
          <div className="nav-wrap">
            <button
              className="mobile-menu-button"
              onClick={() => setMobileMenu(!mobileMenu)}
              aria-label={mobileMenu ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={mobileMenu}
              aria-controls="navegacion-tienda"
            >
              <Icon name={mobileMenu ? "close" : "menu"} />
            </button>
            <Logo />
            <nav
              className={mobileMenu ? "open" : ""}
              id="navegacion-tienda"
              aria-label="Navegación principal"
            >
              <Link
                href={rutas.inicio}
                aria-current={vista === "inicio" ? "page" : undefined}
                onClick={() => setMobileMenu(false)}
              >
                Inicio
              </Link>
              <Link
                href={rutas.productos}
                aria-current={vista === "productos" ? "page" : undefined}
                onClick={() => setMobileMenu(false)}
              >
                Productos
              </Link>
              <Link
                href={rutas.nosotros}
                aria-current={vista === "nosotros" ? "page" : undefined}
                onClick={() => setMobileMenu(false)}
              >
                Nosotros
              </Link>
              <Link
                href={rutas.contacto}
                aria-current={vista === "contacto" ? "page" : undefined}
                onClick={() => setMobileMenu(false)}
              >
                Contacto
              </Link>
              {t.reservasHabilitadas && (
                <Link
                  href={rutas.reservas}
                  aria-current={vista === "reservas" ? "page" : undefined}
                  onClick={() => setMobileMenu(false)}
                >
                  Reservas
                </Link>
              )}
            </nav>
            <div className="header-actions">
              {whatsappUrl && (
                <a
                  className="whatsapp-link"
                  href={whatsappUrl || rutas.contacto}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="whatsapp" />
                  <span>WhatsApp</span>
                </a>
              )}
              {t.cuentasHabilitadas && (
                <Link
                  className="cart-button"
                  href={rutas.cuenta}
                  prefetch={false}
                  aria-label="Mi cuenta"
                  aria-current={vista === "cuenta" ? "page" : undefined}
                >
                  <Icon name="usuario" />
                </Link>
              )}
              <button
                className="cart-button"
                onClick={() => {
                  setCartOpen(true);
                  setCheckout(false);
                }}
                aria-label={`Carrito con ${totalCount} productos`}
              >
                <Icon name="cart" />
                <span>{totalCount}</span>
              </button>
            </div>
            <label className="header-search">
              <Icon name="search" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (seccion === "productos")
                      document
                        .querySelector("#productos")
                        ?.scrollIntoView({ behavior: "smooth" });
                    else navegar?.(rutas.productos);
                  }
                }}
                id="buscador-tienda"
                placeholder="¿Qué estás buscando?"
                aria-label="Buscar productos"
              />
            </label>
          </div>
        </header>

        <main>
          {vista === "inicio" && (
            <section className="hero" id="inicio">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span /> {t.antetitulo || "DESCUBRE NUESTRA SELECCIÓN"}
                </div>
                <h1>
                  {palabrasTitulo.join(" ")}{" "}
                  <em>
                    {acento?.split(/([/–—-])/).map((parte, i) => (
                      <span key={i}>
                        {parte}
                        {/^[\/–—-]$/.test(parte) && <wbr />}
                      </span>
                    ))}
                  </em>
                </h1>
                <p>
                  {t.descripcion ||
                    "Encuentra tus favoritos en nuestro catálogo y consulta directamente con nuestro equipo."}
                </p>
                <div className="hero-actions">
                  <Link
                    prefetch={false}
                    className="button primary"
                    href={rutas.productos}
                  >
                    Explorar productos <Icon name="arrow" />
                  </Link>
                  <a
                    className="button secondary"
                    href={whatsappUrl || rutas.contacto}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icon name="whatsapp" /> Pedir por WhatsApp
                  </a>
                </div>
                <div className="hero-notes">
                  <span>
                    <Icon name="check" size={16} /> {tienda.nombre}
                  </span>
                  <span>
                    <Icon name="check" size={16} />{" "}
                    {t.horario || "Atención directa"}
                  </span>
                </div>
              </div>
              <div className={`hero-visual${t.portada ? " custom-cover" : ""}`}>
                <div
                  className="hero-image"
                  role="img"
                  aria-label={`Portada de ${tienda.nombre}`}
                />
                <div className="floating-card fc-one">
                  <small>{t.portadaEtiqueta || "NUESTRA SELECCIÓN"}</small>
                  <strong>{t.portadaTexto || "Encuentra tus favoritos"}</strong>
                </div>
                {origins.length > 0 && (
                  <div
                    className="floating-card fc-two"
                    aria-label="Orígenes de nuestros productos"
                  >
                    <span>{origins.slice(0, 2).join(" · ")}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {vista === "inicio" && (
            <InicioComercial
              tienda={tienda}
              productosHref={rutas.productos}
              nosotrosHref={rutas.nosotros}
            />
          )}
          {vista === "productos" &&
            productoId &&
            (tienda.productos.find((p) => p.id === productoId) ? (
              <ProductoWeb
                key={productoId}
                producto={tienda.productos.find((p) => p.id === productoId)!}
                imagenes={
                  t.fichasProductos?.find((f) => f.productoId === productoId)
                    ?.imagenes || []
                }
                volver={rutas.productos}
                onAgregar={(opciones) => {
                  const p = products.find((p) => p.id === productoId);
                  if (p) addToCart(p, 1, opciones);
                }}
                resenas={tienda.resenas?.find((r) => r.productoId === productoId)}
                favorito={favoritos?.includes(productoId)}
                onFavorito={
                  favoritos ? (v) => void marcarFavorito(productoId, v) : undefined
                }
              />
            ) : (
              <section className="section">
                <h1>Producto no disponible</h1>
                <Link href={rutas.productos}>Volver al catálogo</Link>
              </section>
            ))}
          {vista === "productos" && !productoId && (
            <>
              {categoriaActual ? (
                <section className="section categories-section category-page">
                  <nav className="store-breadcrumb" aria-label="Ruta de navegación">
                    <Link href={rutas.productos}>Productos</Link>
                    <span aria-hidden="true">/</span>
                    <span aria-current="page">{categoriaActual}</span>
                  </nav>
                  <div className="section-heading">
                    <div>
                      <div className="eyebrow">
                        <span /> Categoría
                      </div>
                      <h1>{categoriaActual}</h1>
                    </div>
                    <p>
                      {tienda.productos.filter((p) => p.categoriaId === categoriaId).length}{" "}
                      productos de {categoriaActual} en {tienda.nombre}.
                    </p>
                  </div>
                </section>
              ) : (
              <section className="section categories-section">
                <div className="section-heading">
                  <div>
                    <div className="eyebrow">
                      <span /> Explora por categoría
                    </div>
                    <h1>
                      Encuentra tus próximos <em>favoritos</em>
                    </h1>
                  </div>
                  <p>
                    Explora nuestra selección y encuentra lo que estás buscando.
                  </p>
                </div>
                <div className="category-grid">
                  {categories.map((item, index) => (
                    <Link
                      key={item.name}
                      className={`category-card ${item.tone}`}
                      href={
                        item.id ? rutaCategoria(rutas, item.id) : rutas.productos
                      }
                      onClick={(e) => {
                        if (!item.id) {
                          e.preventDefault();
                          applyCategory(item.name);
                        }
                      }}
                    >
                      <div
                        className="category-image"
                        style={{
                          backgroundPosition: item.pos,
                          backgroundImage: item.image
                            ? `url(${JSON.stringify(foto(item.image, 160))})`
                            : "none",
                        }}
                      />
                      <span className="category-index">0{index + 1}</span>
                      <div>
                        <small>{item.kicker}</small>
                        <strong>{item.name}</strong>
                      </div>
                      <span className="round-arrow">
                        <Icon name="arrow" size={18} />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
              )}

              <section className="section products-section" id="productos">
                <div className="section-heading product-title">
                  <div>
                    <div className="eyebrow">
                      <span /> NUESTRO CATÁLOGO
                    </div>
                    <h2>
                      {categoriaActual ? (
                        <>
                          Todo en <em>{categoriaActual}</em>
                        </>
                      ) : (
                        <>
                          Productos <em>destacados</em>
                        </>
                      )}
                    </h2>
                  </div>
                  <p>
                    Consulta los productos de nuestro negocio. Confirma
                    disponibilidad y entrega con nuestro equipo.
                  </p>
                </div>
                <div className="catalog-toolbar">
                  <div
                    className="filter-row"
                    role="group"
                    aria-label="Filtrar por categoría"
                  >
                    {["Todos", ...categories.map((c) => c.name)].map((item) => (
                      <button
                        key={item}
                        className={category === item ? "active" : ""}
                        onClick={() => setCategory(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <div className="select-row">
                    {origins.length > 0 && (
                      <div
                        className="filter-row"
                        role="group"
                        aria-label="Filtrar por origen"
                      >
                        {["Todos", ...origins].map((origin) => (
                          <button
                            key={origin}
                            type="button"
                            aria-pressed={country === origin}
                            className={country === origin ? "active" : ""}
                            onClick={() => setCountry(origin)}
                          >
                            {origin === "Todos" ? "Todos los orígenes" : origin}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="catalogo-vista" role="group" aria-label="Forma de ver el catálogo">
                      <button type="button" aria-pressed={vistaCatalogo === "carta"} onClick={() => setVistaCatalogo("carta")}>Carta</button>
                      <button type="button" aria-pressed={vistaCatalogo === "tarjetas"} onClick={() => setVistaCatalogo("tarjetas")}>Tarjetas</button>
                    </div>
                    <label>
                      Ordenar
                      <select
                        value={sort}
                        onChange={(e) => setSort(e.target.value)}
                      >
                        <option value="destacados">Destacados</option>
                        <option value="menor">Menor precio</option>
                        <option value="mayor">Mayor precio</option>
                      </select>
                    </label>
                  </div>
                </div>
                {(search || category !== "Todos" || country !== "Todos") && (
                  <div className="results-bar">
                    <span>
                      <strong>{filtered.length}</strong> resultado
                      {filtered.length === 1 ? "" : "s"}{" "}
                      {search && <>para “{search}”</>}
                    </span>
                    <button
                      onClick={() => {
                        setSearch("");
                        setCategory("Todos");
                        setCountry("Todos");
                      }}
                    >
                      Limpiar filtros <Icon name="close" size={15} />
                    </button>
                  </div>
                )}
                {filtered.length ? (vistaCatalogo === "carta" ? (
                  <CartaInteractiva
                    productos={filtered}
                    href={(p) => `${rutas.productos}/${p.id}`}
                    dinero={money}
                    onAgregar={(p) => (tieneOpciones(publico(p.id)) ? setSelected(p) : addToCart(p))}
                    textoAgregar={(p) => (tieneOpciones(publico(p.id)) ? "Elegir opciones" : "Agregar al carrito")}
                  />
                ) : (
                  <div className="product-grid">
                    {filtered.map((product) => {
                      const quantity = quantities[product.id] || 1;
                      return (
                        <article className="product-card" key={product.id}>
                          <Link
                            prefetch={false}
                            href={`${rutas.productos}/${product.id}`}
                            className="image-button"
                            aria-label={`Ver detalle de ${product.name}`}
                          >
                            <ProductImage product={product} />
                            <span className="view-label">
                              Ver detalle <Icon name="arrow" size={16} />
                            </span>
                          </Link>
                          <div className="product-info">
                            <div className="product-meta">
                              <span>{product.category}</span>
                              <small>
                                {product.disponible ? "" : "Agotado"}
                              </small>
                            </div>
                            <Link
                              prefetch={false}
                              href={`${rutas.productos}/${product.id}`}
                              className="product-name"
                            >
                              {product.name}
                            </Link>
                            <p>{product.description}</p>
                            <p>
                              Existencias:{" "}
                              <strong>
                                {product.stock} {product.unidad}
                              </strong>
                            </p>
                            <div className="product-bottom">
                              <strong>{money(product.price)}</strong>
                              <Quantity
                                compact
                                max={product.stock}
                                disabled={!product.disponible}
                                value={quantity}
                                onChange={(n) =>
                                  setQuantities((q) => ({
                                    ...q,
                                    [product.id]: n,
                                  }))
                                }
                              />
                            </div>
                            <button
                              className="add-button"
                              disabled={!product.disponible}
                              onClick={() =>
                                tieneOpciones(publico(product.id))
                                  ? setSelected(product)
                                  : addToCart(product)
                              }
                            >
                              <Icon name="cart" size={18} />{" "}
                              {tieneOpciones(publico(product.id))
                                ? "Elegir opciones"
                                : "Agregar al carrito"}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )) : (
                  <div className="empty-results">
                    <div className="empty-icon">
                      <Icon name="search" size={30} />
                    </div>
                    <h3>No encontramos ese producto</h3>
                    <p>
                      Prueba con otro término o consulta con nuestro equipo.
                    </p>
                    <button
                      className="button primary"
                      onClick={() => setChatOpen(true)}
                    >
                      <Icon name="chat" /> Consultar por chat
                    </button>
                  </div>
                )}
              </section>
            </>
          )}

          {vista === "nosotros" && (
            <>
              <section className="about-section" id="nosotros">
                <div className="about-image">
                  <div className="about-stamp">
                    {tienda.nombre}
                    <br />
                    <strong>CO</strong>
                  </div>
                </div>
                <div className="about-copy">
                  <div className="eyebrow light">
                    <span /> Sobre {tienda.nombre}
                  </div>
                  <h1>
                    Conoce nuestra
                    <br />
                    <em>historia.</em>
                  </h1>
                  <p>
                    {t.sobreNosotros ||
                      t.descripcion ||
                      `En ${tienda.nombre} estamos para ayudarte a encontrar tus favoritos.`}
                  </p>
                  <p>
                    Explora nuestro catálogo y consulta directamente con el
                    negocio para confirmar disponibilidad, presentación y
                    opciones de entrega.
                  </p>
                  {(t.mision?.trim() || t.vision?.trim()) && (
                    <div className="about-purpose">
                      {[
                        ["Nuestra misión", t.mision],
                        ["Nuestra visión", t.vision],
                      ].map(([titulo, contenido]) =>
                        contenido?.trim() ? (
                          <article key={titulo}>
                            <h2>{titulo}</h2>
                            <p>{contenido}</p>
                          </article>
                        ) : null,
                      )}
                    </div>
                  )}
                  <Link
                    prefetch={false}
                    href={rutas.contacto}
                    className="text-link"
                  >
                    Conoce cómo contactarnos <Icon name="arrow" />
                  </Link>
                </div>
              </section>
              {!!t.galeria?.length && (
                <section
                  className="section store-gallery"
                  aria-labelledby="titulo-galeria"
                >
                  <div className="section-heading">
                    <div>
                      <div className="eyebrow">
                        <span /> Nuestro negocio
                      </div>
                      <h2 id="titulo-galeria">
                        Conoce nuestro espacio <em>y nuestro equipo</em>
                      </h2>
                    </div>
                  </div>
                  <div className="store-gallery-grid">
                    {t.galeria.map((foto, i) => (
                      <figure key={foto.imagen + i}>
                        <img
                          src={fotoAncho(foto.imagen, 800)}
                          alt={
                            foto.descripcion ||
                            `${tienda.nombre}: foto ${i + 1}`
                          }
                          loading="lazy"
                        />
                        {foto.descripcion && (
                          <figcaption>{foto.descripcion}</figcaption>
                        )}
                      </figure>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {vista === "contacto" && (
            <section className="contact-section section" id="contacto">
              <div className="contact-card">
                <div>
                  <div className="eyebrow">
                    <span /> ¿Buscas algo especial?
                  </div>
                  <h1>
                    Hablemos de <em>lo que buscas</em>
                  </h1>
                  <p>
                    Cuéntanos qué tienes en mente y consulta productos,
                    disponibilidad y entrega directamente con el negocio.
                  </p>
                </div>
                {whatsappUrl && (
                  <a
                    className="button dark"
                    href={whatsappUrl || rutas.contacto}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icon name="whatsapp" />{" "}
                    {whatsappNumero
                      ? `Escribir al ${tienda.telefono || whatsappNumero}`
                      : "Ver contacto"}
                  </a>
                )}
              </div>
              {(whatsappUrl || instagram || tienda.direccion) && (
                <div className="contact-links">
                  {whatsappUrl && (
                    <a href={whatsappUrl} target="_blank" rel="noreferrer">
                      <span>
                        <Icon name="whatsapp" />
                      </span>
                      <div>
                        <small>WhatsApp</small>
                        <strong>{tienda.telefono || whatsappNumero}</strong>
                      </div>
                      <Icon name="arrow" />
                    </a>
                  )}
                  {instagram && (
                    <a href={instagram} target="_blank" rel="noreferrer">
                      <span>
                        <Icon name="instagram" />
                      </span>
                      <div>
                        <small>Instagram</small>
                        <strong>{t.instagram}</strong>
                      </div>
                      <Icon name="arrow" />
                    </a>
                  )}
                  {tienda.direccion && (
                    <div>
                      <span>
                        <Icon name="pin" />
                      </span>
                      <div>
                        <small>Ubicación</small>
                        <strong>{tienda.direccion}</strong>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <MapaEmpresa
                nombre={tienda.nombre}
                direccion={tienda.direccion}
              />
              <HorarioTienda horarios={t.horarios} anterior={t.horario} />
              {(t.envios || t.pagos || t.ciudadesEntrega?.length) && (
                <div className="store-info-grid">
                  {[
                    ["Entregas y domicilios", t.envios],
                    ["Medios y condiciones de pago", t.pagos],
                    ["Ciudades de entrega", t.ciudadesEntrega?.join(", ")],
                  ].map(([titulo, contenido]) =>
                    contenido?.trim() ? (
                      <article key={titulo}>
                        <h2>{titulo}</h2>
                        <p>{contenido}</p>
                      </article>
                    ) : null,
                  )}
                </div>
              )}
              {!!t.preguntasFrecuentes?.length && (
                <div className="store-faq" aria-labelledby="titulo-preguntas">
                  <h2 id="titulo-preguntas">Preguntas frecuentes</h2>
                  {t.preguntasFrecuentes.map((p, i) => (
                    <details key={i}>
                      <summary>{p.pregunta}</summary>
                      <p>{p.respuesta}</p>
                    </details>
                  ))}
                </div>
              )}
            </section>
          )}
          {vista === "no-encontrada" && (
            <section className="section store-not-found" role="alert">
              <div className="eyebrow">
                <span /> Error 404
              </div>
              <h1>No encontramos esta página</h1>
              <p>
                El enlace puede haber cambiado o el producto ya no está
                publicado en {tienda.nombre}.
              </p>
              <div className="store-not-found-actions">
                <Link className="button primary" href={rutas.productos}>
                  Ver productos
                </Link>
                <Link className="button text" href={rutas.inicio}>
                  Ir al inicio
                </Link>
              </div>
            </section>
          )}
          {vista === "reservas" && (
            <ReservaTienda
              slug={slug}
              nombreTienda={tienda.nombre}
              habilitadas={!!t.reservasHabilitadas}
              maxPersonas={t.reservaMaxPersonas}
              diasMax={t.reservaDiasMax}
              avisosWhatsapp={!!t.avisosClientes && !!tienda.avisos?.whatsapp}
              terminosHref={`${rutas.politicas}#politica-terminos`}
              privacidadHref={`${rutas.politicas}#politica-privacidad`}
            />
          )}
          {vista === "cuenta" && (
            <CuentaTienda
              slug={slug}
              nombreTienda={tienda.nombre}
              habilitadas={!!t.cuentasHabilitadas}
              inicioHref={rutas.inicio}
              productos={tienda.productos.map((x) => ({ id: x.id, nombre: x.nombre }))}
              productoHref={(id) => `${rutas.productos}/${id}`}
              resenasHabilitadas={!!t.resenasHabilitadas}
              terminosHref={`${rutas.politicas}#politica-terminos`}
              privacidadHref={`${rutas.politicas}#politica-privacidad`}
              onRepetir={(items) => {
                for (const item of items) {
                  const p = products.find((x) => x.id === item.productoId);
                  if (p)
                    addToCart(p, item.cantidad, {
                      codigoVarianteId: item.codigoVarianteId,
                      presentacionId: item.presentacionId,
                      adicionales: (item.adicionales || []).map((a) => ({ adicionalId: a.adicionalId, cantidad: a.cantidad })),
                      observacion: item.observacion,
                    });
                }
                setCartOpen(true);
                setCheckout(false);
              }}
            />
          )}
          {vista === "politicas" && (
            <section className="section store-policies">
              <h1>Políticas de compra</h1>
              <p>Condiciones publicadas por {tienda.nombre}.</p>
              {politicasPublicadas(t.politicas)
                .map(([campo, texto]) => (
                  <article key={campo} id={`politica-${campo}`}>
                    <h2>{nombresPoliticas[campo]?.[0] || campo}</h2>
                    {bloquesLegales(texto).map((b, i) =>
                      b.tipo === "ul" ? (
                        <ul key={i}>{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>
                      ) : b.tipo === "p" ? (
                        <p key={i}>{b.texto}</p>
                      ) : (
                        <h3 key={i}>{b.texto}</h3>
                      ),
                    )}
                  </article>
                ))}
              <article id="cookies-tecnicas"><h2>Cookies y almacenamiento</h2><p>El carrito, la seguridad, el seguimiento de pedidos y las preferencias utilizan almacenamiento necesario. Google Analytics y Meta Pixel, si la tienda los configura, solo se cargan después de aceptar la medición opcional. Rechazarla permite seguir comprando. Puedes cambiar tu decisión en Preferencias de cookies; al retirarla se recarga la página para detener la medición. Las cookies de terceros se administran desde esos servicios o el navegador. El mapa solo se carga cuando lo solicitas. Bold procesa los pagos que eliges realizar.</p></article>
              <article id="derechos-datos"><h2>Tus datos y autorizaciones</h2><p>Puedes solicitar acceso, corrección, prueba de autorización, retiro de publicidad o supresión al responsable de esta tienda. No envíes contraseñas ni códigos. La supresión se evalúa según las obligaciones de conservación, facturación y reclamaciones; no borra automáticamente ventas ni soportes laborales.</p><a className="button secondary" href={tienda.legal?.correo ? `mailto:${tienda.legal.correo}?subject=Solicitud%20sobre%20mis%20datos` : rutas.contacto}>Contactar al responsable de {tienda.nombre}</a><p>Este servicio no está dirigido a menores. Si la solicitud corresponde a un menor, debe atenderla el responsable con las verificaciones y garantías especiales aplicables; una casilla no acredita autorización parental.</p></article>
              {!politicasPublicadas(t.politicas).length && (
                <p>
                  Consulta con la empresa las condiciones aplicables a tu
                  compra.
                </p>
              )}
            </section>
          )}
        </main>

        <footer>
          <div className="footer-main">
            <div>
              <Logo light />
              <p>{t.titulo || tienda.nombre}</p>
            </div>
            <nav>
              <strong>Explora</strong>
              <Link prefetch={false} href={rutas.inicio}>
                Inicio
              </Link>
              <Link prefetch={false} href={rutas.productos}>
                Productos
              </Link>
              <Link prefetch={false} href={rutas.nosotros}>
                Nosotros
              </Link>
            </nav>
            <nav>
              <strong>Conversemos</strong>
              {redesTienda(t)
                .filter((r) => r.nombre !== "Instagram")
                .map((r) => (
                  <a
                    key={r.nombre}
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {r.nombre}
                  </a>
                ))}
              {politicasPublicadas(t.politicas).map(([campo]) => (
                <Link
                  key={campo}
                  prefetch={false}
                  href={`${rutas.politicas}#politica-${campo}`}
                >
                  {nombresPoliticas[campo]?.[1] || campo}
                </Link>
              ))}
              <Link prefetch={false} href={`${rutas.politicas}#cookies-tecnicas`}>Cookies y almacenamiento</Link>
              <button type="button" className="store-link-button" onClick={() => window.dispatchEvent(new Event('powerpos:preferencias-cookies'))}>Preferencias de cookies</button>
              <Link prefetch={false} href={`${rutas.politicas}#derechos-datos`}>Solicitar acceso o eliminación de datos</Link>
              <a href={whatsappUrl || rutas.contacto}>WhatsApp</a>
              {instagram && (
                <a href={instagram} target="_blank" rel="noreferrer">
                  Instagram
                </a>
              )}
              <Link prefetch={false} href={rutas.contacto}>
                Contacto
              </Link>
            </nav>
            {t.boletinHabilitado ? (
              <BoletinTienda
                slug={slug}
                nombreTienda={tienda.nombre}
                terminosHref={`${rutas.politicas}#politica-terminos`}
                privacidadHref={`${rutas.politicas}#politica-privacidad`}
              />
            ) : (
              <div className="footer-note">
                <strong>Antes de pedir</strong>
                <p>
                  Disponibilidad, envío y pago se confirman directamente por
                  WhatsApp.
                </p>
              </div>
            )}
          </div>
          <address className="footer-legal">
            {tienda.legal?.razonSocial && (
              <span>{tienda.legal.razonSocial}</span>
            )}
            {tienda.legal?.nit && <span>NIT {tienda.legal.nit}</span>}
            {tienda.direccion && <span>{tienda.direccion}</span>}
            {tienda.telefono && (
              <a href={`tel:${tienda.telefono.replace(/[^\d+]/g, "")}`}>
                {tienda.telefono}
              </a>
            )}
            {tienda.legal?.correo && (
              <a href={`mailto:${tienda.legal.correo}`}>{tienda.legal.correo}</a>
            )}
          </address>
          <div className="footer-bottom">
            <span>
              © {new Date().getFullYear()}{" "}
              {tienda.legal?.razonSocial || tienda.nombre}
            </span>
            <span>Tienda conectada con PowerPOS</span>
          </div>
        </footer>
        <AnaliticaTienda
          slug={slug}
          googleAnalyticsId={t.googleAnalyticsId}
          metaPixelId={t.metaPixelId}
          privacidadHref={`${rutas.politicas}#politica-privacidad`}
        />

        {selected && (
          <div
            className="modal-backdrop"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSelected(null);
            }}
          >
            <div
              className="product-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="product-modal-title"
            >
              <button
                className="close-button"
                onClick={() => setSelected(null)}
                aria-label="Cerrar detalle"
              >
                <Icon name="close" />
              </button>
              <ProductImage product={{ ...selected, image: publico(selected.id)?.referencias?.find(r => r.id === opcionesSel.codigoVarianteId)?.imagen || selected.image }} className="detail-photo" />
              <div className="detail-content">
                <div className="eyebrow">
                  <span /> {selected.country || selected.category}
                </div>
                <h2 id="product-modal-title">{selected.name}</h2>
                <strong className="detail-price">
                  {money(precioLinea(publico(selected.id), opcionesSel) ?? selected.price)}
                </strong>
                <p>
                  {selected.description} La información de disponibilidad y
                  características se confirma con el negocio.
                </p>
                <div className="detail-specs">
                  <div>
                    <small>Presentación</small>
                    <strong>{selected.size}</strong>
                  </div>
                  <div>
                    <small>Disponibilidad</small>
                    <strong>{selected.heat}</strong>
                  </div>
                </div>
                {tieneOpciones(publico(selected.id)) && selected.disponible && (
                  <OpcionesProducto
                    producto={publico(selected.id)!}
                    valor={opcionesSel}
                    onChange={setOpcionesSel}
                  />
                )}
                <div className="detail-add">
                  <p>
                    Existencias:{" "}
                    <strong>
                      {selected.stock} {selected.unidad}
                    </strong>
                  </p>
                  <Quantity
                    max={Math.min(selected.stock, stockReferencia(publico(selected.id),opcionesSel))}
                    disabled={!selected.disponible}
                    value={quantities[selected.id] || 1}
                    onChange={(n) =>
                      setQuantities((q) => ({ ...q, [selected.id]: n }))
                    }
                  />
                  <button
                    className="button primary"
                    disabled={!selected.disponible || precioLinea(publico(selected.id), opcionesSel) === null}
                    onClick={() => {
                      addToCart(selected, quantities[selected.id] || 1, opcionesSel);
                      setOpcionesSel(sinOpciones());
                    }}
                  >
                    Agregar al carrito
                  </button>
                </div>
                <button
                  className="consult-button"
                  onClick={() => {
                    setChatOpen(true);
                    setChatMinimized(false);
                    quickChat(`Quiero consultar ${selected.name}`);
                    setSelected(null);
                  }}
                >
                  <Icon name="chat" /> Consultar este producto
                </button>
                {products.length > 1 && (
                  <div className="related">
                    <small>También te puede gustar</small>
                    <button
                      onClick={() =>
                        setSelected(products[selected.id % products.length])
                      }
                    >
                      {products[selected.id % products.length].name}{" "}
                      <Icon name="arrow" size={15} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {totalCount > 0 && !cartOpen && !selected && (
          <button
            type="button"
            className="barra-carrito"
            onClick={() => {
              setCartOpen(true);
              setCheckout(false);
            }}
          >
            <span>Ver carrito · {totalCount}</span>
            <b>{money(subtotal)}</b>
          </button>
        )}
        <div
          className={`drawer-backdrop ${cartOpen ? "visible" : ""}`}
          onClick={() => setCartOpen(false)}
        />
        <aside
          className={`cart-drawer ${cartOpen ? "open" : ""}`}
          aria-hidden={!cartOpen}
          inert={!cartOpen}
        >
          <div className="drawer-header">
            <div>
              <small>{checkout ? "Último paso" : "Tu selección"}</small>
              <h2>
                {checkout ? "Finalizar pedido" : `Carrito (${totalCount})`}
              </h2>
            </div>
            <button
              onClick={() => setCartOpen(false)}
              aria-label="Cerrar carrito"
            >
              <Icon name="close" />
            </button>
          </div>
          {!checkout ? (
            <>
              <div className="cart-content">
                {cart.length ? (
                  currentCart.map((item) => (
                    <div className="cart-item" key={item.linea}>
                      <ProductImage product={item} />
                      <div>
                        <strong>{item.name}</strong>
                        {item.etiqueta && <small>{item.etiqueta}</small>}
                        <small>{money(item.price)} c/u</small>
                        <div className="cart-controls">
                          <Quantity
                            max={item.stock}
                            disabled={item.stock <= 0}
                            compact
                            value={item.quantity}
                            onChange={(n) => updateCart(item.linea, n)}
                          />
                          <button
                            onClick={() => removeCart(item.linea)}
                            aria-label={`Eliminar ${item.name}`}
                          >
                            <Icon name="trash" size={17} />
                          </button>
                        </div>
                      </div>
                      <b>{money(item.price * item.quantity)}</b>
                    </div>
                  ))
                ) : (
                  <div className="empty-cart">
                    <div>
                      <Icon name="cart" size={34} />
                    </div>
                    <h3>Tu carrito está esperando</h3>
                    <p>Explora nuestro catálogo y agrega tus favoritos.</p>
                    <button
                      className="button primary"
                      onClick={() => setCartOpen(false)}
                    >
                      Explorar productos
                    </button>
                  </div>
                )}
              </div>
              {cart.length > 0 && (
                <div className="cart-summary">
                  <div>
                    <span>Subtotal productos</span>
                    <strong>{money(subtotal)}</strong>
                  </div>
                  <div>
                    <span>Envío</span>
                    <strong>Por confirmar</strong>
                  </div>
                  <p>
                    El importe corresponde a los productos. El envío aún no está
                    incluido.
                  </p>
                  <button
                    className="button primary full"
                    onClick={() => {
                      const url = new URL(window.location.href);
                      for (const key of [
                        "pedido",
                        "bold-order-id",
                        "bold-tx-status",
                      ])
                        url.searchParams.delete(key);
                      window.history.replaceState(null, "", url);
                      setCheckout(true);
                    }}
                  >
                    Finalizar pedido <Icon name="arrow" />
                  </button>
                  <button
                    className="button text full"
                    onClick={() => setCartOpen(false)}
                  >
                    Seguir comprando
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="checkout-content">
              <button className="back-link" onClick={() => setCheckout(false)}>
                ← Volver al carrito
              </button>
              {!t.pedidosHabilitados && (
                <div className="order-mini-summary">
                  <div>
                    <span>{totalCount} productos</span>
                    <strong>{money(subtotal)}</strong>
                  </div>
                  <small>Envío: Por confirmar</small>
                </div>
              )}
              {t.pedidosHabilitados ? (
                <PedidoTienda
                  tienda={tienda}
                  slug={slug}
                  items={currentCart}
                  mesa={mesa}
                  terminosHref={`${rutas.politicas}#politica-terminos`}
                  privacidadHref={`${rutas.politicas}#politica-privacidad`}
                  onRecibido={() => {
                    setCart([]);
                  }}
                />
              ) : (
                <>
                  {" "}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      whatsappOrder();
                    }}
                  >
                    <label>
                      Nombre
                      <input
                        required
                        value={orderData.name}
                        onChange={(e) =>
                          setOrderData({ ...orderData, name: e.target.value })
                        }
                        placeholder="Tu nombre"
                      />
                    </label>
                    <label>
                      Teléfono
                      <input
                        required
                        type="tel"
                        value={orderData.phone}
                        onChange={(e) =>
                          setOrderData({ ...orderData, phone: e.target.value })
                        }
                        placeholder="Tu número de contacto"
                      />
                    </label>
                    <fieldset>
                      <legend>Método de entrega</legend>
                      <div className="radio-grid">
                        <label
                          className={delivery === "domicilio" ? "checked" : ""}
                        >
                          <input
                            type="radio"
                            name="delivery"
                            value="domicilio"
                            checked={delivery === "domicilio"}
                            onChange={(e) => setDelivery(e.target.value)}
                          />
                          Domicilio
                        </label>
                        <label
                          className={delivery === "recogida" ? "checked" : ""}
                        >
                          <input
                            type="radio"
                            name="delivery"
                            value="recogida"
                            checked={delivery === "recogida"}
                            onChange={(e) => setDelivery(e.target.value)}
                          />
                          Recogida
                        </label>
                      </div>
                      <small>Sujeto a confirmación del negocio.</small>
                    </fieldset>
                    {delivery === "domicilio" && (
                      <label>
                        Dirección
                        <input
                          required
                          value={orderData.address}
                          onChange={(e) =>
                            setOrderData({
                              ...orderData,
                              address: e.target.value,
                            })
                          }
                          placeholder="Dirección para consultar entrega"
                        />
                      </label>
                    )}
                    <label>
                      Notas adicionales
                      <textarea
                        value={orderData.notes}
                        onChange={(e) =>
                          setOrderData({ ...orderData, notes: e.target.value })
                        }
                        placeholder="Indicaciones o preguntas"
                        rows={3}
                      />
                    </label>
                    <div className="confirmation-note">
                      <Icon name="chat" />
                      <p>
                        Este paso{" "}
                        <strong>
                          no realiza un pago ni confirma el pedido.
                        </strong>{" "}
                        La disponibilidad, el envío y el pago se coordinan por
                        WhatsApp.
                      </p>
                    </div>
                    <button
                      className="button primary full"
                      type="submit"
                      disabled={
                        !whatsappUrl || currentCart.some((p) => !p.disponible)
                      }
                    >
                      <Icon name="whatsapp" /> Enviar pedido por WhatsApp
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </aside>

        {toast && (
          <div className="toast">
            <span>
              <Icon name="check" size={16} />
            </span>
            <div>
              <strong>¡Listo!</strong>
              <small>{toast}</small>
            </div>
            <button
              onClick={() => {
                setCartOpen(true);
                setToast("");
                setCheckout(false);
              }}
            >
              Ver carrito
            </button>
          </div>
        )}

        {chatOpen && !chatMinimized && (
          <section
            className="chat-window"
            aria-label={`Chat de ${tienda.nombre}`}
          >
            <header>
              <div className="chat-avatar">
                <Logo />
              </div>
              <div>
                <strong>Asistente {tienda.nombre}</strong>
                <small>
                  <span /> Atención virtual
                </small>
              </div>
              <button
                onClick={() => setChatMinimized(true)}
                aria-label="Minimizar chat"
              >
                <Icon name="minus" />
              </button>
              <button
                onClick={() => setChatOpen(false)}
                aria-label="Cerrar chat"
              >
                <Icon name="close" />
              </button>
            </header>
            <div
              className="chat-body"
              role="log"
              aria-live="polite"
              style={{ whiteSpace: "pre-line" }}
            >
              <div className="bot-message">
                ¡Hola! Bienvenido a {tienda.nombre}. ¿Qué estás buscando hoy?
              </div>
              {chatMessages.map((message, index) => (
                <div key={index} className={`${message.from}-message`}>
                  {message.text}
                </div>
              ))}
              {typing && (
                <div className="typing" aria-label="Escribiendo">
                  <i />
                  <i />
                  <i />
                </div>
              )}
              {chatFailed && (
                <div className="chat-failed">
                  <strong>No pudimos consultar esa información</strong>
                  <span>
                    Inventario, entrega y pagos requieren confirmación del
                    negocio.
                  </span>
                  <button
                    onClick={() => {
                      setChatFailed(false);
                      quickChat("Buscar un producto");
                    }}
                  >
                    Reintentar otra consulta
                  </button>
                </div>
              )}
              {!chatMessages.length && (
                <div className="quick-options">
                  {[
                    "Buscar un producto",
                    ...categories.slice(0, 2).map((c) => `Ver ${c.name}`),
                    "Consultar mi carrito",
                    "Cómo hacer un pedido",
                    "Hablar con un asesor",
                  ].map((label) => (
                    <button key={label} onClick={() => quickChat(label)}>
                      {label}
                      <Icon name="arrow" size={14} />
                    </button>
                  ))}
                </div>
              )}
              {chatMessages.length > 0 &&
                chatProductos.length > 0 &&
                products.some((p) => p.id === chatProductos[0]) && (
                  <div className="chat-recommendation">
                    <ProductImage
                      product={products.find((p) => p.id === chatProductos[0])!}
                    />
                    <div>
                      <small>Producto consultado</small>
                      <strong>
                        {products.find((p) => p.id === chatProductos[0])?.name}
                      </strong>
                      <button
                        onClick={() => {
                          setSelected(
                            products.find((p) => p.id === chatProductos[0]) ||
                              null,
                          );
                          setChatOpen(false);
                        }}
                      >
                        Ver producto
                      </button>
                    </div>
                  </div>
                )}
            </div>
            <a
              className="chat-whatsapp"
              href={whatsappUrl || rutas.contacto}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="whatsapp" /> Continuar con un asesor por WhatsApp
            </a>
            <form onSubmit={submitChat}>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Escribe tu pregunta..."
                aria-label="Mensaje para el chat"
                maxLength={500}
              />
              <button type="submit" aria-label="Enviar mensaje">
                <Icon name="send" />
              </button>
            </form>
            <small className="chat-disclaimer">
              La información de inventario, entrega y pagos se confirma con un
              asesor.
            </small>
          </section>
        )}
        <button
          className={`chat-fab ${chatOpen && !chatMinimized ? "hidden" : ""}`}
          onClick={() => {
            setChatOpen(true);
            setChatMinimized(false);
          }}
          aria-label="Abrir chat de atención"
        >
          <Icon name="chat" size={25} />
          <span>¿Te ayudamos?</span>
        </button>
      </div>
    </Marca.Provider>
  );
}

export default App;
