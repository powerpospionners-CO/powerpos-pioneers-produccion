"use client";
import { useEffect, useState, type FormEvent } from "react";
import { solicitarTienda } from "../../lib/tiendaPublica";
import CampoTrampa from "./CampoTrampa";
import CasillasLegales, { casillasVacias } from "../legal/CasillasLegales";

export default function BoletinTienda({
  slug,
  nombreTienda,
  terminosHref,
  privacidadHref,
}: {
  slug: string;
  nombreTienda: string;
  terminosHref: string;
  privacidadHref: string;
}) {
  const [contacto, setContacto] = useState(""),
    [casillas, setCasillas] = useState(casillasVacias),
    [trampa, setTrampa] = useState(""),
    [baja, setBaja] = useState(false),
    [mensaje, setMensaje] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  // Enlace "Darme de baja" de un correo de campaña: ?baja=correo abre el formulario en modo baja con el correo escrito.
  useEffect(() => {
    const correo = new URLSearchParams(window.location.search).get("baja");
    if (correo && correo.includes("@") && correo.length <= 150) {
      setBaja(true);
      setContacto(correo);
    }
  }, []);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMensaje("");
    const valor = contacto.trim();
    const canal = valor.includes("@") ? { correo: valor } : { whatsapp: valor };
    try {
      await solicitarTienda(`/tiendas/${encodeURIComponent(slug)}/boletin${baja ? "/baja" : ""}`, {
        method: "POST",
        body: JSON.stringify({ ...canal, sitio: trampa, ...(baja ? {} : casillas) }),
      });
      setMensaje(baja ? "Listo. Ya no recibirás novedades." : "¡Gracias! Te contaremos nuestras novedades.");
      setContacto("");
      setCasillas(casillasVacias);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar la solicitud");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form id="boletin" className="store-newsletter" onSubmit={enviar}>
      <strong>{baja ? "Dejar de recibir novedades" : "Recibe nuestras novedades"}</strong>
      <label>
        <span className="sr-only">Correo o WhatsApp</span>
        <input required maxLength={200} placeholder="Correo o número de WhatsApp" value={contacto} onChange={(e) => setContacto(e.target.value)} disabled={busy} />
      </label>
      <CampoTrampa valor={trampa} onChange={setTrampa} />
      {!baja && (
        <CasillasLegales
          valor={casillas}
          onChange={setCasillas}
          terminosHref={terminosHref}
          privacidadHref={privacidadHref}
          responsable={nombreTienda}
          finalidad="enviarme novedades y promociones por el correo o WhatsApp que indiqué; puedo darme de baja cuando quiera"
        />
      )}
      <button className="button primary" disabled={busy}>
        {busy ? "Enviando…" : baja ? "Darme de baja" : "Suscribirme"}
      </button>
      {mensaje && <p role="status">{mensaje}</p>}
      {error && <p role="alert">{error}</p>}
      <button type="button" className="store-link-button" onClick={() => { setBaja(!baja); setMensaje(""); setError(""); }}>
        {baja ? "Volver a suscribirme" : "Darme de baja"}
      </button>
    </form>
  );
}
