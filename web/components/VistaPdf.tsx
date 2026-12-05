"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight } from "lucide-react";

export default function VistaPdf({ url }: { url: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null),
    [pagina, setPagina] = useState(1),
    [cargando, setCargando] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let activo = true;
    let tarea: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    setPdf(null);
    setPagina(1);
    setCargando(true);
    setError("");
    void (async () => {
      try {
        const motor = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const base = "/vendor/pdfjs/" + motor.version + "/";
        motor.GlobalWorkerOptions.workerSrc =
          base + "pdf.worker.legacy.min.js";
        if (!activo) return;
        const carga = motor.getDocument({
          url,
          standardFontDataUrl: base + "standard_fonts/",
        });
        tarea = carga;
        const documento = await carga.promise;
        if (activo) setPdf(documento);
      } catch (e) {
        if (process.env.NODE_ENV === "development")
          console.error("Vista PDF:", e);
        if (activo) {
          setError(
            "No se pudo mostrar la vista previa. Puedes descargar el PDF o volver a generarlo.",
          );
          setCargando(false);
        }
      }
    })();
    return () => {
      activo = false;
      void tarea?.destroy();
    };
  }, [url]);
  useEffect(() => {
    if (!pdf) return;
    let activo = true,
      render: RenderTask | undefined;
    setCargando(true);
    setError("");
    void (async () => {
      try {
        const p = await pdf.getPage(pagina);
        if (!activo) return;
        const vista = p.getViewport({ scale: 1.6 });
        // Dibuja fuera de pantalla y reemplaza la página completa al terminar.
        const temporal = document.createElement("canvas");
        temporal.width = Math.ceil(vista.width);
        temporal.height = Math.ceil(vista.height);
        const ctx = temporal.getContext("2d");
        if (!ctx) throw Error("Canvas no disponible");
        render = p.render({
          canvas: temporal,
          canvasContext: ctx,
          viewport: vista,
        });
        await render.promise;
        if (activo && canvas.current) {
          canvas.current.width = temporal.width;
          canvas.current.height = temporal.height;
          canvas.current.getContext("2d")?.drawImage(temporal, 0, 0);
        }
      } catch {
        if (activo)
          setError(
            "No se pudo dibujar esta página. Puedes descargar el documento completo.",
          );
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
      render?.cancel();
    };
  }, [pdf, pagina]);
  return (
    <div className="rounded-xl border border-gray-700 bg-gray-950 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          className="pp-button"
          aria-label="Página anterior del catálogo"
          disabled={!pdf || pagina <= 1 || cargando}
          onClick={() => setPagina((p) => p - 1)}
        >
          <ChevronLeft size={17} />
        </button>
        <p className="text-sm" role="status">
          {error ? "Vista previa no disponible" : pdf ? `Página ${pagina} de ${pdf.numPages}` : "Abriendo PDF…"}
        </p>
        <button
          type="button"
          className="pp-button"
          aria-label="Página siguiente del catálogo"
          disabled={!pdf || pagina >= pdf.numPages || cargando}
          onClick={() => setPagina((p) => p + 1)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-amber-600 p-3 text-sm text-amber-200"
        >
          {error}
        </p>
      )}
      <div
        aria-busy={cargando}
        className="max-h-[60dvh] min-h-80 overflow-auto rounded-lg bg-white"
      >
        {cargando && (
          <p className="p-5 text-center text-sm text-gray-600">
            Preparando página…
          </p>
        )}
        <canvas
          ref={canvas}
          aria-label={`Vista previa de la página ${pagina} del catálogo`}
          className="h-auto w-full"
          style={{ display: pdf ? "block" : "none" }}
        >
          Vista previa del catálogo. Descarga el PDF para leerlo con tu
          aplicación habitual.
        </canvas>
      </div>
    </div>
  );
}
