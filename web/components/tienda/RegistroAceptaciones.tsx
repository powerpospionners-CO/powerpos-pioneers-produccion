"use client";
import { useState } from "react";
import api from "@/lib/api";

type Aceptacion = {
  id: string;
  aceptadoEn: string;
  formulario: string;
  version: string;
  ip?: string;
  userAgent?: string;
  terminos: { huella: string; textoBase: boolean };
  privacidad: { huella: string; textoBase: boolean };
  referencia: { tipo: string; id: string };
};

const formularios: Record<string, string> = {
  pedido: "Pedido",
  reserva: "Reserva",
  boletin: "Boletín",
  cuenta: "Cuenta de cliente",
  "registro-qr": "Registro por QR",
};
const fecha = (v: string) => new Date(v).toLocaleString("es-CO", { timeZone: "America/Bogota" });
const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

// Evidencia de cada autorización: cuándo, desde qué formulario, IP, navegador y versión exacta del texto.
export default function RegistroAceptaciones() {
  const [filas, setFilas] = useState<Aceptacion[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [texto, setTexto] = useState<{ titulo: string; texto: string } | null>(null);

  async function cargar() {
    setBusy(true);
    setError("");
    try {
      setFilas((await api.get("/tienda-admin/aceptaciones", { params: { limite: 1000 } })).data);
    } catch (e: any) {
      setError(e.response?.data?.message || "No se pudo consultar el registro");
    } finally {
      setBusy(false);
    }
  }
  async function verTexto(huella: string, titulo: string) {
    try {
      const d = (await api.get(`/tienda-admin/aceptaciones/textos/${huella}`)).data;
      setTexto(d ? { titulo, texto: d.texto } : { titulo, texto: "No se encontró la copia de este texto." });
    } catch {
      setError("No se pudo abrir el texto aceptado");
    }
  }
  function descargar() {
    if (!filas) return;
    const csv = [
      ["Fecha (Colombia)", "Formulario", "Referencia", "Términos (SHA-256)", "Términos texto base", "Privacidad (SHA-256)", "Privacidad texto base", "IP", "Navegador", "Versión formulario"].map(celda).join(","),
      ...filas.map((f) => [fecha(f.aceptadoEn), formularios[f.formulario] || f.formulario, `${f.referencia.tipo} ${f.referencia.id}`, f.terminos.huella, f.terminos.textoBase ? "sí" : "no", f.privacidad.huella, f.privacidad.textoBase ? "sí" : "no", f.ip, f.userAgent, f.version].map(celda).join(",")),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `autorizaciones-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-xl border border-gray-800 bg-gray-900/60 p-6 space-y-4">
      <h2 className="text-xl font-bold">Registro de autorizaciones</h2>
      <p className="text-gray-400">
        Cada pedido, reserva, suscripción, cuenta y registro por QR guarda por separado la aceptación de los términos y de la política de privacidad: fecha y hora, formulario, IP, navegador y la huella del texto exacto que la persona aceptó. Úsalo como prueba ante una reclamación o ante la SIC. Contiene datos personales: no lo compartas sin necesidad.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="rounded-lg border border-gray-600 px-4 py-2 disabled:opacity-50" disabled={busy} onClick={cargar}>
          {busy ? "Consultando…" : filas ? "Actualizar" : "Consultar autorizaciones"}
        </button>
        {!!filas?.length && (
          <button type="button" className="rounded-lg border border-gray-600 px-4 py-2" onClick={descargar}>
            Descargar CSV
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {filas && !filas.length && <p className="text-gray-400">Todavía no hay autorizaciones registradas con el formulario actual.</p>}
      {!!filas?.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Autorizaciones registradas, de la más reciente a la más antigua</caption>
            <thead className="text-left text-gray-400">
              <tr><th className="py-2 pr-3">Fecha</th><th className="pr-3">Formulario</th><th className="pr-3">Referencia</th><th className="pr-3">Textos aceptados</th><th className="pr-3">IP</th></tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className="border-t border-gray-800 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{fecha(f.aceptadoEn)}</td>
                  <td className="pr-3">{formularios[f.formulario] || f.formulario}</td>
                  <td className="pr-3 break-all">{f.referencia.tipo} {f.referencia.id}</td>
                  <td className="pr-3">
                    <button type="button" className="underline" onClick={() => verTexto(f.terminos.huella, "Términos aceptados")}>Términos</button>
                    {" · "}
                    <button type="button" className="underline" onClick={() => verTexto(f.privacidad.huella, "Privacidad aceptada")}>Privacidad</button>
                    {(f.terminos.textoBase || f.privacidad.textoBase) && <span className="block text-xs text-amber-300">Incluye texto base</span>}
                  </td>
                  <td className="pr-3" title={f.userAgent}>{f.ip || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {texto && (
        <div className="rounded-lg border border-gray-700 p-4">
          <div className="flex justify-between gap-3"><h3 className="font-semibold">{texto.titulo}</h3><button type="button" className="underline" onClick={() => setTexto(null)}>Cerrar</button></div>
          <p className="mt-3 whitespace-pre-line text-sm text-gray-300 max-h-80 overflow-y-auto">{texto.texto}</p>
        </div>
      )}
    </section>
  );
}
