"use client";
import { useEffect, useState } from "react";
import api from "@/lib/api";
import DialogoSistema from "../DialogoSistema";
import CasillasLegales, { casillasVacias } from "./CasillasLegales";

type Estado = { requerida: boolean; version?: string; responsable?: string };

// Cada usuario del panel acepta por separado los términos y la privacidad de PowerPOS
// cuando el operador los publica o los cambia. La evidencia queda en el servidor.
export default function AceptacionPlataforma({ rol, soporte, salir }: { rol: string; soporte: boolean; salir: () => void }) {
  const [estado, setEstado] = useState<Estado | null>(null),
    [casillas, setCasillas] = useState(casillasVacias),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const omitir = !rol || rol === "SUPERADMIN" || soporte;
  useEffect(() => {
    if (omitir) return;
    let activo = true;
    // Si la consulta falla no se bloquea la operación del negocio; se vuelve a pedir en el siguiente ingreso.
    api.get("/legal-plataforma/aceptacion").then((r) => activo && setEstado(r.data)).catch(() => undefined);
    return () => { activo = false; };
  }, [omitir]);
  if (omitir || !estado?.requerida) return null;
  async function aceptar() {
    if (busy || !estado?.version) return;
    setBusy(true);
    setError("");
    try {
      setEstado((await api.post("/legal-plataforma/aceptacion", { ...casillas, version: estado.version })).data);
    } catch (e: any) {
      setError(e.response?.data?.message || "No se pudo registrar tu aceptación");
    } finally {
      setBusy(false);
    }
  }
  return (
    <DialogoSistema titulo="Términos y privacidad de PowerPOS" ocupado={busy}>
      <div className="space-y-4 text-sm text-gray-300">
        <p>
          {estado.responsable || "El operador de PowerPOS"} publicó o actualizó los documentos que rigen el uso de la plataforma. Léelos y acepta cada uno para continuar.
        </p>
        {rol === "ADMIN_EMPRESA" && (
          <p>
            Como administrador, los términos incluyen el <a className="text-orange-400 underline" href="/legal#encargo" target="_blank" rel="noopener noreferrer">acuerdo de tratamiento de datos para empresas</a>, que regula cómo PowerPOS guarda los datos de tus clientes y trabajadores.
          </p>
        )}
        <CasillasLegales
          valor={casillas}
          onChange={setCasillas}
          terminosHref="/legal#terminos"
          privacidadHref="/legal#privacidad"
          responsable={estado.responsable || "PowerPOS"}
          finalidad="administrar mi cuenta, prestar el servicio y proteger la seguridad de la plataforma"
          claseEtiqueta="flex items-start gap-3"
          claseEnlace="text-orange-400 underline"
        />
        <p className="text-xs text-gray-400">Se guardará la fecha, la hora, tu IP y tu navegador como prueba de esta aceptación.</p>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="rounded-xl border border-gray-600 px-4 py-2" onClick={salir} disabled={busy}>Cerrar sesión</button>
          <button type="button" className="rounded-xl bg-orange-600 px-4 py-2 font-bold disabled:opacity-50" disabled={busy || !casillas.aceptaTerminos || !casillas.aceptaPrivacidad} onClick={aceptar}>
            {busy ? "Guardando…" : "Aceptar y continuar"}
          </button>
        </div>
      </div>
    </DialogoSistema>
  );
}
