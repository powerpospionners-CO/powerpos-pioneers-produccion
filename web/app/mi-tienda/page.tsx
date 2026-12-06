"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import AlertaSistema from "@/components/AlertaSistema";
import { iniciarGuardado, terminarCarga } from "@/lib/cargas";
import api from "@/lib/api";
import AuthGuard from "@/components/AuthGuard";
import Navbar from "@/components/Navbar";
import { useAuthStore } from "@/store/authStore";
import ProductosTienda from "./ProductosTienda";
import OrigenesProductos from "@/components/OrigenesProductos";
import BoldConfiguracion from "./BoldConfiguracion";
import HorariosAtencion from "./HorariosAtencion";
import CoberturaEntrega from "./CoberturaEntrega";
import ContenidoWeb from "./ContenidoWeb";
import ComercioWeb from "./ComercioWeb";
import RegistroAceptaciones from "@/components/tienda/RegistroAceptaciones";
import FuncionesTienda from "./FuncionesTienda";
import ExperienciaTienda from "./ExperienciaTienda";
import CampanasCorreo from "./CampanasCorreo";
const input =
  "w-full rounded-lg border border-gray-700 bg-gray-900 p-3 text-white";
const card = "rounded-xl border border-gray-800 bg-gray-900/60 p-6 space-y-4";
const ROOT_DOMAIN =
  process.env.NEXT_PUBLIC_ROOT_DOMAIN || "powerpospioneers.com";
export default function MiTienda() {
  const { usuario } = useAuthStore();
  const [config, setConfig] = useState<any>(null),
    [sucursales, setSucursales] = useState<any[]>([]),
    [categorias, setCategorias] = useState<{id: number; nombre: string}[]>([]),
    [mensaje, setMensaje] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [origin, setOrigin] = useState(""),
    [esProduccion, setEsProduccion] = useState(false);
  useEffect(() => {
    setOrigin(window.location.origin);
    setEsProduccion(window.location.hostname.endsWith(ROOT_DOMAIN));
    if (usuario?.rol !== "ADMIN_EMPRESA") return;
    Promise.all([
      api.get("/tienda-admin/configuracion"),
      api.get("/sucursales"),
      api.get("/categorias"),
    ])
      .then(([c, s, cats]) => {
        setConfig(c.data);
        setSucursales(s.data);
        setCategorias(cats.data);
      })
      .catch((e) =>
        setError(
          e.response?.data?.message || "No fue posible cargar la tienda",
        ),
      );
  }, [usuario?.rol]);
  const cambiar = (k: string, v: unknown) =>
    setConfig((c: any) => ({ ...c, tienda: { ...c.tienda, [k]: v } }));
  async function subirLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    setMensaje("Analizando los colores del logo…");
    try {
      const form = new FormData();
      form.append("logo", file);
      const { data } = await api.post("/empresa/logo", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setConfig((c: any) => ({
        ...c,
        tienda: {
          ...c.tienda,
          paletaLogo: data.paleta,
          ...(c.tienda.coloresAutomaticos !== false
            ? { color: data.paleta.principal }
            : {}),
        },
      }));
      setMensaje(
        "Logo guardado. Sus colores ya están disponibles en tu tienda.",
      );
    } catch (error: any) {
      setMensaje("");
      setError(error.response?.data?.message || "No se pudo analizar el logo");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }
  async function subirPortada(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    setMensaje("Subiendo imagen de portada…");
    try {
      const form = new FormData();
      form.append("imagen", file);
      const { data } = await api.post("/empresa/anuncios/imagen", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      cambiar("portada", data.imagen);
      setMensaje(
        "Portada cargada. Guarda los cambios para publicarla en tu tienda.",
      );
    } catch (error: any) {
      setMensaje("");
      setError(error.response?.data?.message || "No se pudo subir la portada");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }
  async function subirCategoria(e: React.ChangeEvent<HTMLInputElement>, categoriaId: number) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true); setError(""); setMensaje("Subiendo imagen de categoría…");
    try {
      const form = new FormData(); form.append("imagen", file);
      const { data } = await api.post("/empresa/anuncios/imagen", form, { headers: { "Content-Type": "multipart/form-data" } });
      setConfig((c: any) => ({ ...c, tienda: { ...c.tienda, imagenesCategorias: [...(c.tienda.imagenesCategorias || []).filter((i: {categoriaId: number}) => i.categoriaId !== categoriaId), {categoriaId, imagen: data.imagen}] } }));
      setMensaje("Imagen cargada. Guarda los cambios para publicarla.");
    } catch (error: any) {
      setMensaje(""); setError(error.response?.data?.message || "No se pudo subir la imagen de categoría");
    } finally { setBusy(false); e.target.value = ""; }
  }
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const proceso = iniciarGuardado();
    setBusy(true);
    setError("");
    setMensaje("");
    try {
      const { data } = await api.patch("/tienda-admin/configuracion", {
        slug: config.slug,
        tienda: config.tienda,
      });
      setConfig(data);
      setMensaje("Cambios guardados. La tienda ya usa esta información.");
    } catch (e: any) {
      setError(e.response?.data?.message || "No fue posible guardar");
    } finally {
      terminarCarga(proceso);
      setBusy(false);
    }
  }
  return (
    <AuthGuard>
      <div className="min-h-screen bg-gray-950 text-white">
        <Navbar />
        <main className="mx-auto max-w-5xl p-5 md:p-10">
          <h1 className="text-3xl font-bold">Tu tienda web</h1>
          <p className="my-3 text-gray-400">
            Tu marca, tus productos y tus pedidos, conectados con PowerPOS.
          </p>
          {error && <AlertaSistema tipo="error">{error}</AlertaSistema>}
          {mensaje && (
            <AlertaSistema tipo={busy ? "info" : "exito"}>
              {mensaje}
            </AlertaSistema>
          )}
          {usuario?.rol !== "ADMIN_EMPRESA" ? (
            <p>
              Esta configuración corresponde al administrador de la empresa.
            </p>
          ) : (
            config && (
              <form onSubmit={guardar} className="space-y-6">
                <fieldset disabled={busy} className="space-y-6">
                  <section className={card}>
                    <h2 className="text-xl font-bold">Enlace de tu empresa</h2>
                    <p className="text-gray-400">
                      Se crea automáticamente al registrar la empresa. Puedes
                      personalizar su dirección.
                    </p>
                    <label className="block">
                      Nombre del enlace
                      <input
                        className={input}
                        required
                        pattern="[a-z0-9]+(-[a-z0-9]+)*"
                        value={config.slug}
                        onChange={(e) =>
                          setConfig({ ...config, slug: e.target.value })
                        }
                      />
                    </label>
                    <a
                      className="block break-all text-teal-300 underline"
                      href={
                        esProduccion
                          ? `https://${config.slug}.${ROOT_DOMAIN}`
                          : `/tienda/${config.slug}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {esProduccion
                        ? `${config.slug}.${ROOT_DOMAIN}`
                        : `${origin}/tienda/${config.slug}`}{" "}
                      ↗
                    </a>
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={config.tienda.publicada}
                        onChange={(e) => cambiar("publicada", e.target.checked)}
                      />
                      Mostrar tienda al público
                    </label>
                    <p className="text-sm text-gray-400">
                      El enlace funciona en el dominio donde esté desplegado
                      PowerPOS. Cambiarlo invalida el enlace anterior.
                    </p>
                  </section>
                  <section className={card}>
                    <h2 className="text-xl font-bold">Diseño e información</h2>
                    <p className="text-sm text-gray-400">
                      Todas las tiendas conservan la misma plantilla. Aquí
                      personalizas sus textos, imágenes y colores.
                    </p>
                    <label className="block">
                      Imagen de portada
                      <input
                        className={input}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={subirPortada}
                        disabled={busy}
                      />
                      {config.tienda.portada && (
                        <Image
                          src={config.tienda.portada}
                          width={1600}
                          height={600}
                          unoptimized
                          alt="Vista previa de la portada de tu tienda"
                          className="my-3 max-h-56 w-full rounded-lg border border-gray-700 object-cover"
                        />
                      )}
                      <span className="text-sm text-gray-400">
                        Usa una fotografía horizontal con espacio libre a la
                        izquierda para el título. Máximo 8 MB.
                      </span>
                    </label>
                    <label className="block">
                      Logo de tu empresa
                      <input
                        className={input}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={subirLogo}
                      />
                      <span className="text-sm text-gray-400">
                        Sube tu logo para obtener los colores de tu marca.
                        Máximo 8 MB.
                      </span>
                    </label>
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={config.tienda.coloresAutomaticos !== false}
                        onChange={(e) => {
                          cambiar("coloresAutomaticos", e.target.checked);
                          if (e.target.checked && config.tienda.paletaLogo)
                            cambiar(
                              "color",
                              config.tienda.paletaLogo.principal,
                            );
                        }}
                      />
                      Usar automáticamente los colores de mi logo
                    </label>
                    {config.tienda.paletaLogo && (
                      <div className="flex gap-3">
                        {Object.values(
                          config.tienda.paletaLogo as Record<string, string>,
                        ).map((color, i) => (
                          <span
                            key={i}
                            className="rounded-lg border border-gray-600 px-4 py-2"
                            style={{ borderLeft: `20px solid ${color}` }}
                          >
                            {color}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="text-gray-400">
                      El nombre, logo, contacto y la dirección del mapa se toman de{" "}
                      <a
                        href="/configuracion"
                        className="text-teal-300 underline"
                      >
                        Configuración de empresa
                      </a>
                      .
                    </p>
                    <p className="text-gray-400">Personaliza las tarjetas de Productos en «Imágenes de las categorías». Sus imágenes son independientes de las fotos de los productos.</p>
                    {[
                      ["titulo", "Título principal"],
                      ["antetitulo", "Frase sobre el título principal"],
                      ["portadaEtiqueta", "Etiqueta sobre la portada"],
                      ["portadaTexto", "Texto sobre la portada"],
                      ["descripcion", "Descripción del negocio"],
                      [
                        "sobreNosotros",
                        "Sobre nosotros (historia, qué los hace diferentes, etc.)",
                      ],
                      ["mision", "Nuestra misión (Nosotros)"],
                      ["vision", "Nuestra visión (Nosotros)"],
                      [
                        "pagos",
                        "Medios y condiciones de pago (Contacto y asistente)",
                      ],
                      [
                        "envios",
                        "Condiciones y plazos de entrega (Contacto y asistente)",
                      ],
                      [
                        "whatsapp",
                        "WhatsApp con indicativo de país, sin + (ej. 573001234567)",
                      ],
                    ].map(([k, label]) => (
                      <label key={k} className="block">
                        {label}
                        {["descripcion", "sobreNosotros", "mision", "vision"].includes(k) ? (
                          <textarea
                            maxLength={2000}
                            className={input}
                            rows={k === "sobreNosotros" ? 6 : 4}
                            value={config.tienda[k] || ""}
                            onChange={(e) => cambiar(k, e.target.value)}
                          />
                        ) : (
                          <input
                            maxLength={500}
                            className={input}
                            type="text"
                            value={config.tienda[k] || ""}
                            onChange={(e) => cambiar(k, e.target.value)}
                          />
                        )}
                      </label>
                    ))}
                    <label className="flex items-center gap-4">
                      Color de marca
                      <input
                        type="color"
                        disabled={config.tienda.coloresAutomaticos !== false}
                        value={config.tienda.color}
                        onChange={(e) => cambiar("color", e.target.value)}
                      />
                    </label>
                  </section>
                  <section className={card}>
                    <h2 className="text-xl font-bold">Cómo apareces en Google</h2>
                    <p className="text-gray-400">
                      Escribe lo que vendes y dónde, con las palabras que usarían tus clientes al buscar
                      (ej. «Productos mexicanos y peruanos en La Dorada»). Si lo dejas vacío, se arma solo con
                      tus categorías principales y tu ciudad de entrega. Tus preguntas frecuentes también se
                      marcan para que Google las entienda.
                    </p>
                    <label className="block">
                      Título para buscadores ({(config.tienda.seoTitulo || "").length}/70)
                      <input
                        maxLength={70}
                        className={input}
                        type="text"
                        placeholder="Lo que vendes en tu ciudad | Nombre del negocio"
                        value={config.tienda.seoTitulo || ""}
                        onChange={(e) => cambiar("seoTitulo", e.target.value)}
                      />
                    </label>
                    <label className="block">
                      Descripción para buscadores ({(config.tienda.seoDescripcion || "").length}/160)
                      <textarea
                        maxLength={160}
                        rows={3}
                        className={input}
                        placeholder="Si la dejas vacía se usa la descripción del negocio."
                        value={config.tienda.seoDescripcion || ""}
                        onChange={(e) => cambiar("seoDescripcion", e.target.value)}
                      />
                    </label>
                    <p className="text-gray-400">
                      Para salir en Google Maps y en búsquedas «cerca de mí», crea también tu Perfil de Empresa en
                      Google con el enlace de tu tienda.
                    </p>
                  </section>
                  <HorariosAtencion
                    value={config.tienda.horarios || null}
                    anterior={config.tienda.horario || ""}
                    onChange={(v) => cambiar("horarios", v)}
                  />
                  <section className={card}>
                    <h2 className="text-xl font-bold">Redes sociales</h2>
                    <p className="text-gray-400">
                      Pega el usuario o el enlace completo de cada red — se
                      muestran como iconos en tu tienda.
                    </p>
                    {[
                      ["facebook", "Facebook (usuario o enlace)"],
                      ["instagram", "Instagram (usuario o enlace)"],
                      ["tiktok", "TikTok (usuario o enlace)"],
                    ].map(([k, label]) => (
                      <label key={k} className="block">
                        {label}
                        <input
                          maxLength={500}
                          className={input}
                          type="text"
                          placeholder="ej. mi.negocio"
                          value={config.tienda[k]}
                          onChange={(e) => cambiar(k, e.target.value)}
                        />
                      </label>
                    ))}
                  </section>
                  <section className={card}>
                    <h2 className="text-xl font-bold">Imágenes de las categorías</h2>
                    <p className="text-gray-400">Selecciona una imagen para cada tarjeta de la página Productos. Guarda los cambios para publicarlas. Si no seleccionas una, se usará una foto de producto de esa categoría, excluyendo el logo y la portada.</p>
                    <div className="grid gap-5 sm:grid-cols-2">
                      {categorias.map(categoria => {
                        const imagen = config.tienda.imagenesCategorias?.find((c: {categoriaId: number}) => c.categoriaId === categoria.id)?.imagen;
                        return <div key={categoria.id} className="rounded-lg border border-gray-700 p-4 space-y-3">
                          <label className="block font-semibold">{categoria.nombre}
                            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className={`${input} mt-2`} onChange={e => subirCategoria(e, categoria.id)} />
                          </label>
                          {imagen && <><Image src={imagen} alt={`Imagen de ${categoria.nombre}`} width={320} height={200} unoptimized className="h-40 w-full rounded-lg object-contain" /><button type="button" disabled={busy} className="rounded-lg border border-gray-600 px-4 py-2" onClick={() => cambiar("imagenesCategorias", config.tienda.imagenesCategorias.filter((c: {categoriaId: number}) => c.categoriaId !== categoria.id))}>Usar imagen automática</button></>}
                        </div>;
                      })}
                    </div>
                    {!categorias.length && <p>Crea tus categorías en Productos para personalizar sus imágenes.</p>}
                  </section>
                  <ComercioWeb config={config.tienda} busy={busy} onChange={cambiar} onBusy={setBusy} onMensaje={setMensaje} onError={setError} />
                  <RegistroAceptaciones />
                  <FuncionesTienda config={config.tienda} busy={busy} onChange={cambiar} />
                  {config.tienda.boletinHabilitado && <CampanasCorreo />}
                  <ExperienciaTienda canalesAvisos={config.canalesAvisos} config={config.tienda} busy={busy} nombre={config.tienda.titulo || "Mi tienda"} onChange={cambiar} />
                  <ContenidoWeb galeria={config.tienda.galeria || []} preguntas={config.tienda.preguntasFrecuentes || []} busy={busy} onChange={cambiar} onBusy={setBusy} onMensaje={setMensaje} onError={setError} />
                  <section className={card}>
                    <h2 className="text-xl font-bold">Productos y precios</h2>
                    <p className="text-gray-400">
                      La tienda utiliza el mismo catálogo del POS. Actualiza
                      nombres, imágenes, descripciones, precios y disponibilidad
                      en Productos.
                    </p>
                    <a
                      className="inline-block rounded-lg bg-teal-800 px-5 py-3"
                      href="/productos"
                    >
                      Administrar catálogo →
                    </a>
                  </section>
                  <section className={card}>
                    <h2 className="text-xl font-bold">Pedidos y domicilios</h2>
                    <label className="flex gap-3 items-center">
                      <input
                        type="checkbox"
                        checked={config.tienda.pedidosHabilitados}
                        onChange={(e) =>
                          cambiar("pedidosHabilitados", e.target.checked)
                        }
                      />
                      Recibir pedidos desde la web
                    </label>
                    <label className="block">
                      Sucursal que recibe los pedidos
                      <select
                        className={input}
                        value={config.tienda.sucursalId}
                        onChange={(e) =>
                          cambiar("sucursalId", Number(e.target.value))
                        }
                      >
                        <option value={0}>Selecciona una sucursal</option>
                        {sucursales.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      Compra mínima de productos (COP)
                      <input
                        className={input}
                        type="number"
                        min={0}
                        step="0.01"
                        value={config.tienda.minimo}
                        onChange={(e) =>
                          cambiar("minimo", Number(e.target.value))
                        }
                      />
                    </label>
                    <p className="text-sm text-gray-400">
                      Cada pedido queda pendiente de revisión en Domicilios.
                      WhatsApp abre una conversación con tu empresa y no crea
                      una venta automáticamente.
                    </p>
                  </section>
                  <CoberturaEntrega
                    ciudades={config.tienda.ciudadesEntrega || []}
                    zonas={config.tienda.zonas}
                    onChange={(ciudades, zonas) =>
                      setConfig((c: any) => ({
                        ...c,
                        tienda: {
                          ...c.tienda,
                          ciudadesEntrega: ciudades,
                          zonas,
                        },
                      }))
                    }
                  />
                  <button
                    className="rounded-lg bg-orange-600 px-7 py-3 font-bold"
                    disabled={busy}
                  >
                    {busy ? "Guardando…" : "Guardar tienda"}
                  </button>
                </fieldset>
              </form>
            )
          )}
          {usuario?.rol === "ADMIN_EMPRESA" && (
            <div className="mt-8 space-y-6">
              {config && (
                <BoldConfiguracion sucursalTienda={config.tienda.sucursalId} />
              )}
              <OrigenesProductos />
              <ProductosTienda />
            </div>
          )}
        </main>
      </div>
    </AuthGuard>
  );
}
