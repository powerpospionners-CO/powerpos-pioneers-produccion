"use client";
import { useEffect, useRef, useState } from "react";
import axios from "axios";
import CantidadReferencia from "@/components/CantidadReferencia";
import api from "@/lib/api";
import { conGuardado } from "@/lib/cargas";
type Referencia = { id: number; sabor: string; imagen: string | null; cantidad: number | null; reservada: number; stockActual: number };
const boton = "rounded-lg border border-gray-600 px-4 py-2 disabled:opacity-50";
export default function ReferenciasProductoImagenes({ productoId }: { productoId: number }) {
  const [referencias, setReferencias] = useState<Referencia[]>([]);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const bloqueo = useRef(false);
  useEffect(() => {
    let vigente = true;
    api.get<Referencia[]>(`/productos/${productoId}/referencias`)
      .then(r => { if (vigente) setReferencias(r.data); })
      .catch(() => { if (vigente) setMensaje("No se pudieron cargar las referencias. Cierra y abre este producto para reintentar."); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [productoId]);
  async function guardar(r: Referencia, archivo: File | null) {
    if (bloqueo.current) return;
    if (archivo && (!/^image\/(jpeg|png|gif|webp)$/.test(archivo.type) || archivo.size > 8 * 1024 * 1024)) {
      setMensaje("Selecciona una imagen JPG, PNG, GIF o WebP de hasta 8 MB."); return;
    }
    bloqueo.current = true; setOcupado(true); setMensaje("");
    try {
      let imagen: string | null = null;
      if (archivo) {
        const datos = new FormData(); datos.append("imagen", archivo);
        imagen = (await api.post<{ imagen: string }>(`/productos/${productoId}/imagen?referenciaId=${r.id}`, datos)).data.imagen;
      } else {
        await conGuardado(() => api.patch(`/productos/${productoId}/referencias/${r.id}/imagen`, { imagen: null }));
      }
      setReferencias(actuales => actuales.map(x => x.id === r.id ? { ...x, imagen } : x));
      setMensaje(`Imagen de ${r.sabor} guardada.`);
    } catch (error) {
      const detalle = axios.isAxiosError(error) ? error.response?.data?.message : null;
      setMensaje(typeof detalle === "string" ? detalle : "No se pudo guardar la imagen. Intenta de nuevo.");
    } finally { bloqueo.current = false; setOcupado(false); }
  }
  return <section className="my-5 rounded-xl border border-gray-700 p-4" aria-labelledby={`referencias-${productoId}`}>
    <h4 id={`referencias-${productoId}`} className="text-lg font-semibold">Referencias y sabores de este producto</h4>
    <p className="mt-1 text-sm text-gray-400">Cada referencia puede tener su propia imagen en la tienda web. Se guarda al seleccionar el archivo.</p>
    {mensaje && <p role="status" className="my-3">{mensaje}</p>}
    {cargando ? <p>Cargando referencias…</p> : !referencias.length ? <p className="mt-3 text-gray-400">Este producto aún no tiene referencias. Puedes crearlas dentro de Productos, en sus códigos de barras por sabor.</p> :
      <fieldset disabled={ocupado} className="mt-4 grid gap-4 sm:grid-cols-2">
        {referencias.map(r => <div key={r.id} className="rounded-lg border border-gray-700 p-3">
          <strong>{r.sabor}</strong>
          <CantidadReferencia productoId={productoId} referenciaId={r.id} sabor={r.sabor} cantidad={r.cantidad} reservada={r.reservada} onGuardado={saldo=>setReferencias(actual=>actual.map(x=>x.id===r.id?{...x,...saldo}:x))} />
          {r.imagen ? <img src={r.imagen} alt={r.sabor} className="my-3 h-32 w-full rounded-lg bg-white object-contain" /> : <p className="my-3 text-sm text-gray-400">Sin imagen propia; se mostrará la del producto.</p>}
          <label className="block text-sm" htmlFor={`imagen-referencia-${r.id}`}>Seleccionar imagen de {r.sabor}</label>
          <input id={`imagen-referencia-${r.id}`} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="my-2 block w-full text-sm" onChange={e => {
            const archivo = e.currentTarget.files?.[0]; e.currentTarget.value = "";
            if (archivo) void guardar(r, archivo);
          }} />
          {r.imagen && <button type="button" className={boton} onClick={() => void guardar(r, null)}>Quitar imagen</button>}
        </div>)}
      </fieldset>}
  </section>;
}
