"use client";
import { useEffect, useRef, useState } from "react";
import { Download, FileText, RefreshCw } from "lucide-react";
import api from "@/lib/api";
import DialogoSistema from "./DialogoSistema";
import AlertaSistema from "./AlertaSistema";
import VistaPdf from "./VistaPdf";

export default function CatalogoPdf() {
  const [abierto, setAbierto] = useState(false),
    [ocupado, setOcupado] = useState(false),
    [error, setError] = useState("");
  const [precios, setPrecios] = useState(true),
    [existencias, setExistencias] = useState(false),
    [columnas, setColumnas] = useState("2");
  const [url, setUrl] = useState("");
  const recurso = useRef("");
  const solicitud = useRef<AbortController | null>(null);
  const limpiar = () => {
    if (recurso.current) URL.revokeObjectURL(recurso.current);
    recurso.current = "";
    setUrl("");
  };
  useEffect(
    () => () => {
      solicitud.current?.abort();
      if (recurso.current) URL.revokeObjectURL(recurso.current);
    },
    [],
  );
  const generar = async () => {
    if (ocupado) return;
    setOcupado(true);
    setError("");
    limpiar();
    const controller = new AbortController();
    solicitud.current = controller;
    try {
      const r = await api.get("/catalogo/pdf", {
        responseType: "blob",
        signal: controller.signal,
        timeout: 180000,
        params: {
          precios: precios ? "1" : "0",
          existencias: existencias ? "1" : "0",
          columnas,
          vista: "1",
        },
      });
      if (controller.signal.aborted) return;
      recurso.current = URL.createObjectURL(
        new Blob([r.data], { type: "application/pdf" }),
      );
      setUrl(recurso.current);
    } catch (e: any) {
      if (!controller.signal.aborted)
        setError(
          "No se pudo generar el catálogo. Revisa tu conexión e inténtalo de nuevo.",
        );
    } finally {
      if (!controller.signal.aborted) setOcupado(false);
    }
  };
  const cerrar = () => {
    setAbierto(false);
    limpiar();
    setError("");
  };
  return (
    <>
      <button
        type="button"
        className="pp-button"
        onClick={() => setAbierto(true)}
      >
        <FileText size={17} />
        Vista previa y PDF
      </button>
      {abierto && (
        <DialogoSistema
          titulo="Tu catálogo, listo para compartir"
          ancho="amplio"
          ocupado={ocupado}
          onCancelar={cerrar}
        >
          <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
            <div className="space-y-4">
              <p className="text-sm text-gray-400">
                Portada con tu marca, productos por categoría y QR de tu tienda.
                Genera una vista previa antes de descargar.
              </p>
              <fieldset disabled={ocupado} className="space-y-4">
                <label className="flex items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={precios}
                    onChange={(e) => {
                      setPrecios(e.target.checked);
                      limpiar();
                    }}
                  />
                  Incluir precios
                </label>
                <label className="flex items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={existencias}
                    onChange={(e) => {
                      setExistencias(e.target.checked);
                      limpiar();
                    }}
                  />
                  Incluir existencias físicas
                </label>
                <label className="block text-sm">
                  Distribución
                  <select
                    className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-800 p-3"
                    value={columnas}
                    onChange={(e) => {
                      setColumnas(e.target.value);
                      limpiar();
                    }}
                  >
                    <option value="2">2 columnas · más detalle</option>
                    <option value="3">3 columnas · compacto</option>
                  </select>
                </label>
              </fieldset>
              {existencias && (
                <p className="text-xs text-gray-400">
                  Solo se muestran cantidades cuando existe una coincidencia
                  exacta y única con un producto del inventario. Los demás
                  indican «consultar». El PDF incluye fecha y hora; las
                  existencias pueden cambiar.
                </p>
              )}
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void generar()}
                className="pp-button pp-button-primary w-full"
              >
                <RefreshCw
                  size={16}
                  className={
                    ocupado ? "animate-spin motion-reduce:animate-none" : ""
                  }
                />
                {ocupado
                  ? "Generando catálogo…"
                  : url
                    ? "Actualizar vista previa"
                    : "Generar vista previa"}
              </button>
              {url && (
                <a
                  className="pp-button w-full"
                  href={url}
                  download="catalogo-productos.pdf"
                >
                  <Download size={16} />
                  Descargar PDF
                </a>
              )}
            </div>
            <div className="min-w-0">
              {error && <AlertaSistema tipo="error">{error}</AlertaSistema>}
              {url ? (
                <VistaPdf url={url} />
              ) : (
                <div
                  role="status"
                  className="flex min-h-80 flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-gray-700 bg-gray-950 p-8 text-center text-gray-400"
                >
                  <FileText size={44} />
                  <p>
                    {ocupado
                      ? "Estamos preparando las fotografías y páginas del catálogo…"
                      : "Selecciona las opciones y genera tu vista previa."}
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="pp-dialog-actions">
            <button
              type="button"
              className="pp-button"
              disabled={ocupado}
              onClick={cerrar}
            >
              Cerrar
            </button>
          </div>
        </DialogoSistema>
      )}
    </>
  );
}
