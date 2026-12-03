"use client";
import { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { conGuardado } from "@/lib/cargas";
export default function CantidadReferencia({
  productoId,
  referenciaId,
  sabor,
  cantidad,
  reservada = 0,
  onGuardado,
}: {
  productoId: number;
  referenciaId: number;
  sabor: string;
  cantidad: number | null;
  reservada?: number;
  onGuardado: (saldo: {
    cantidad: number;
    reservada: number;
    stockActual: number;
  }) => void;
}) {
  const [valor, setValor] = useState(cantidad === null ? "" : String(cantidad));
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const bloqueo = useRef(false);
  useEffect(() => {
    setValor(cantidad === null ? "" : String(cantidad));
  }, [cantidad]);
  async function guardar() {
    if (bloqueo.current) return;
    const n = Number(valor);
    if (!valor.trim() || !Number.isSafeInteger(n) || n < 0 || n > 9999999) {
      setMensaje("Escribe una cantidad entera válida.");
      return;
    }
    bloqueo.current = true;
    setOcupado(true);
    setMensaje("");
    try {
      const r = await conGuardado(() =>
        api.patch(
          `/productos/${productoId}/referencias/${referenciaId}/existencias`,
          { cantidad: n, anterior: cantidad },
        ),
      );
      onGuardado(r.data);
      setMensaje("Cantidad guardada.");
    } catch (e: unknown) {
      const error = e as {
        response?: { status?: number; data?: { message?: string } };
      };
      if (error.response?.status === 409) {
        try {
          const r = await api.get(`/productos/${productoId}/referencias`);
          const actual = r.data.find(
            (x: { id: number }) => x.id === referenciaId,
          );
          if (actual) onGuardado(actual);
        } catch {
          /* El mensaje conserva la indicación de recargar el producto. */
        }
      }
      setMensaje(
        error.response?.data?.message || "No se pudo guardar la cantidad.",
      );
    } finally {
      bloqueo.current = false;
      setOcupado(false);
    }
  }
  return (
    <div className="my-2 space-y-2">
      <label
        className="block text-sm"
        htmlFor={`cantidad-referencia-${referenciaId}`}
      >
        Cantidad física de {sabor}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={`cantidad-referencia-${referenciaId}`}
          type="number"
          min={reservada}
          max={9999999}
          step={1}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          disabled={ocupado}
          placeholder="Sin asignar"
          className="w-28 rounded-lg border border-gray-600 bg-gray-950 p-2 text-white"
        />
        <button
          type="button"
          disabled={ocupado}
          onClick={() => void guardar()}
          className="rounded-lg border border-gray-600 px-3 py-2 text-sm disabled:opacity-50"
        >
          {ocupado ? "Guardando…" : "Guardar cantidad"}
        </button>
      </div>
      <p className="text-xs text-gray-400">
        {cantidad === null
          ? "Asigna existencias para habilitar esta referencia en la web."
          : `${Math.max(0, cantidad - reservada)} disponibles · ${reservada} reservadas en pedidos web`}
      </p>
      {mensaje && (
        <p role="status" className="text-sm">
          {mensaje}
        </p>
      )}
    </div>
  );
}
