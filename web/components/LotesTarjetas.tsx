'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Layers, Printer } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { generarClaveVenta } from '@/lib/colaOfflineVentas';
import { useDialogo } from '@/components/DialogoConfirmar';

type Lote = { id: string; numero: number | null; nombre: string; cantidad: number; valorFijo: number | null; creadoEn: string; creadoPor: string; sinActivar: number; activas: number; agotadas: number; bloqueadas: number; vencidas: number; anuladas: number };
type CodigoLote = { consecutivo: number; codigo: string; estado: string; saldo: number };

const campo = 'w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none';
const mensajeError = (e: any, def: string) => { const m = e?.response?.data?.message; return Array.isArray(m) ? m.join('. ') : m || def; };
// Lo que lleva el código de barras o el QR: sin guion, para que ningún lector lo cambie por otro símbolo.
export const codigoBarras = (codigo: string) => codigo.replace('-', '');
const nombreArchivo = (l: Lote) => `tarjetas-${(l.nombre || `lote-${l.numero}`).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;

// Archivo para la imprenta: una fila por tarjeta, con el consecutivo, el código visible y el del código de barras.
export function csvLote(l: Lote, codigos: CodigoLote[]) {
  const filas = [['consecutivo', 'codigo', 'codigo_barras', 'valor'], ...codigos.map((c) => [String(c.consecutivo), c.codigo, codigoBarras(c.codigo), l.valorFijo ? String(l.valorFijo) : ''])];
  return '﻿' + filas.map((f) => f.join(';')).join('\r\n') + '\r\n';
}

export default function LotesTarjetas({ empresa }: { empresa: string }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [lotes, setLotes] = useState<Lote[] | null>(null);
  const [form, setForm] = useState({ cantidad: '100', valorFijo: '', nombre: '' });
  const [clave, setClave] = useState(() => generarClaveVenta());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(() => api.get('/tarjetas-regalo/lotes').then((r) => setLotes(r.data)).catch((e) => setError(mensajeError(e, 'No se pudieron cargar los lotes'))), []);
  useEffect(() => { void cargar(); }, [cargar]);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    const cantidad = Number(form.cantidad);
    if (!(await confirmar(`¿Crear ${cantidad} tarjetas ${form.valorFijo ? `de ${moneda(Number(form.valorFijo))}` : 'de valor libre'}? Quedan en blanco: no valen nada hasta que se activen en la caja.`, { aceptar: 'Crear lote' }))) return;
    setOcupado(true); setError(''); setAviso('');
    try {
      const { data } = await api.post('/tarjetas-regalo/lotes', { cantidad, valorFijo: form.valorFijo ? Number(form.valorFijo) : null, nombre: form.nombre, claveIdempotencia: clave });
      setClave(generarClaveVenta());
      setForm({ cantidad: '100', valorFijo: '', nombre: '' });
      setAviso(`${data.nombre} creado con ${data.cantidad} tarjetas. Descarga el archivo para la imprenta.`);
      void cargar();
    } catch (err) { setError(mensajeError(err, 'No se pudo crear el lote')); }
    finally { setOcupado(false); }
  };

  const codigosDe = async (l: Lote) => (await api.get(`/tarjetas-regalo/lotes/${l.id}`)).data.codigos as CodigoLote[];

  const descargar = async (l: Lote) => {
    setError('');
    try {
      const url = URL.createObjectURL(new Blob([csvLote(l, await codigosDe(l))], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `${nombreArchivo(l)}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError(mensajeError(err, 'No se pudo descargar el lote')); }
  };

  // Hoja con las tarjetas a tamaño real (8,5 × 5,4 cm) y su QR, para imprimir en cartulina y recortar.
  const imprimir = async (l: Lote) => {
    const v = window.open('', '_blank', 'width=900,height=900');
    if (!v) return;
    setError('');
    try {
      const codigos = (await codigosDe(l)).filter((c) => c.estado === 'SIN_ACTIVAR');
      const qrs = await Promise.all(codigos.map((c) => QRCode.toDataURL(codigoBarras(c.codigo), { margin: 0, width: 220, errorCorrectionLevel: 'M' })));
      v.document.title = `Tarjetas ${l.nombre}`;
      const estilo = v.document.createElement('style');
      estilo.textContent = '@page{margin:10mm}body{font-family:system-ui,sans-serif;margin:0;color:#000}.g{display:grid;grid-template-columns:repeat(2,85.6mm);gap:4mm}.t{width:85.6mm;height:54mm;box-sizing:border-box;border:1px dashed #999;border-radius:3mm;padding:4mm;display:flex;gap:4mm;align-items:center;break-inside:avoid}.t img{width:26mm;height:26mm}.e{font-size:10pt;font-weight:700;margin:0}.k{font-size:8pt;margin:1mm 0;color:#444}.v{font-size:16pt;font-weight:800;margin:1mm 0}.c{font:700 13pt monospace;letter-spacing:1px;margin:2mm 0 0}.n{font-size:7pt;color:#666;margin:1mm 0 0}';
      v.document.head.appendChild(estilo);
      const g = v.document.createElement('div'); g.className = 'g';
      codigos.forEach((c, i) => {
        const t = v.document.createElement('div'); t.className = 't';
        const img = v.document.createElement('img'); img.src = qrs[i]; img.alt = '';
        const info = v.document.createElement('div');
        const p = (clase: string, texto: string) => { const e = v.document.createElement('p'); e.className = clase; e.textContent = texto; info.appendChild(e); };
        p('e', empresa); p('k', 'Tarjeta de regalo');
        if (l.valorFijo) p('v', moneda(l.valorFijo));
        p('c', c.codigo); p('n', `N.º ${c.consecutivo} · Válida al activarla en caja`);
        t.append(img, info); g.appendChild(t);
      });
      v.document.body.appendChild(g);
      setTimeout(() => { v.focus(); v.print(); }, 300);
    } catch (err) { v.close(); setError(mensajeError(err, 'No se pudo preparar la hoja')); }
  };

  return <section className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">{dialogo}
    <div>
      <h2 className="flex items-center gap-2 font-semibold"><Layers size={18} className="text-fuchsia-300" /> Tarjetas impresas</h2>
      <p className="text-sm text-gray-400">Crea un lote de tarjetas en blanco y mándalas a imprimir. No valen nada hasta que la cajera las escanee y las cobre, así que se pueden dejar en un exhibidor.</p>
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
    {aviso && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">{aviso}</p>}
    <form onSubmit={crear} className="grid gap-3 sm:grid-cols-4 sm:items-end">
      <label className="block text-sm text-gray-300">Cantidad
        <input aria-label="Cantidad de tarjetas" type="number" min={1} max={1000} required value={form.cantidad} onChange={(e) => setForm({ ...form, cantidad: e.target.value })} className={`${campo} mt-1`} />
      </label>
      <label className="block text-sm text-gray-300">Valor impreso
        <input aria-label="Valor impreso" type="number" min={5000} max={2000000} step={1000} placeholder="Libre" value={form.valorFijo} onChange={(e) => setForm({ ...form, valorFijo: e.target.value })} className={`${campo} mt-1`} />
      </label>
      <label className="block text-sm text-gray-300">Nombre (opcional)
        <input aria-label="Nombre del lote" maxLength={60} placeholder="Ej. Navidad 2026" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={`${campo} mt-1`} />
      </label>
      <button type="submit" disabled={ocupado || !(Number(form.cantidad) >= 1 && Number(form.cantidad) <= 1000)} className="rounded-xl bg-fuchsia-600 py-2.5 font-bold text-white disabled:opacity-40">{ocupado ? 'Creando…' : 'Crear lote'}</button>
    </form>
    <p className="text-xs text-gray-500">Deja el valor vacío para tarjetas recargables con cualquier valor. A la imprenta pídele código de barras <b>Code 128</b> con la columna <i>codigo_barras</i> y el código visible debajo; el lector de la caja lo lee como un producto.</p>
    {!lotes ? <p className="text-sm text-gray-400">Cargando…</p> : lotes.length === 0 ? <p className="text-sm text-gray-400">Aún no hay lotes.</p> :
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs uppercase text-gray-400"><tr><th className="py-2">Lote</th><th>Valor</th><th className="text-right">Total</th><th className="text-right">En blanco</th><th className="text-right">Con saldo</th><th className="text-right">Agotadas</th><th className="text-right">Bloqueadas</th><th /></tr></thead>
        <tbody className="divide-y divide-gray-800 tabular-nums">{lotes.map((l) => <tr key={l.id}>
          <td className="py-2"><b>{l.nombre}</b><span className="block text-xs text-gray-500">{new Date(l.creadoEn).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}{l.creadoPor ? ` · ${l.creadoPor}` : ''}</span></td>
          <td>{l.valorFijo ? moneda(l.valorFijo) : 'Libre'}</td>
          <td className="text-right">{l.cantidad}</td>
          <td className="text-right">{l.sinActivar}</td>
          <td className="text-right text-emerald-300">{l.activas}</td>
          <td className="text-right text-gray-400">{l.agotadas + l.vencidas}</td>
          <td className={`text-right ${l.bloqueadas ? 'text-red-300' : 'text-gray-500'}`}>{l.bloqueadas}</td>
          <td className="py-2 text-right"><div className="flex justify-end gap-2">
            <button type="button" onClick={() => void descargar(l)} className="flex items-center gap-1 rounded-lg border border-gray-600 px-2 py-1 text-xs"><Download size={14} /> Archivo imprenta</button>
            <button type="button" disabled={!l.sinActivar} onClick={() => void imprimir(l)} className="flex items-center gap-1 rounded-lg border border-gray-600 px-2 py-1 text-xs disabled:opacity-40"><Printer size={14} /> Hoja con QR</button>
          </div></td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
