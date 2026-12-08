'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Printer, QrCode, RefreshCw, X } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { useDialogo } from '@/components/DialogoConfirmar';

export type SolicitudQr = { id: string; mesa: number; nombre: string; nota: string; total: number; creadaEn: string; items: { productoId: number; nombre: string; cantidad: number; observacion: string }[] };
type ConfigQr = { activo: boolean; modo: 'CONFIRMAR' | 'DIRECTO'; version: number; empresaId: number; sucursalId: number; mesas: { numero: number; nombre: string; zona: string; codigo: string }[] };

const boton = 'rounded-lg border border-gray-600 px-3 py-2 text-sm text-gray-200 hover:border-gray-400 disabled:opacity-40';
const primario = 'rounded-lg bg-orange-500 px-3 py-2 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-40';
const hace = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 1 ? 'ahora' : `hace ${m} min`; };
export const enlaceMesa = (c: { empresaId: number; sucursalId: number }, numero: number, codigo: string) =>
  `${window.location.origin}/mesa-qr/${c.empresaId}/${c.sucursalId}/${numero}?c=${encodeURIComponent(codigo)}`;

// Pedidos que hicieron los clientes desde el QR de la mesa y esperan al mesero.
export function SolicitudesQr({ solicitudes, ocupado, onAceptar, onRechazar }: { solicitudes: SolicitudQr[]; ocupado: boolean; onAceptar: (s: SolicitudQr) => void; onRechazar: (s: SolicitudQr) => void }) {
  if (!solicitudes.length) return null;
  return <section aria-label="Pedidos desde el QR" className="space-y-2 rounded-xl border border-orange-500/50 bg-orange-500/10 p-3">
    <h2 className="flex items-center gap-2 font-bold text-orange-200"><QrCode size={18} /> {solicitudes.length === 1 ? 'Un pedido desde el QR espera confirmación' : `${solicitudes.length} pedidos desde el QR esperan confirmación`}</h2>
    <ul className="grid gap-2 md:grid-cols-2">{solicitudes.map((s) => <li key={s.id} className="rounded-lg border border-gray-700 bg-gray-900 p-3 text-sm">
      <p className="flex justify-between gap-2"><b>Mesa {s.mesa}{s.nombre ? ` · ${s.nombre}` : ''}</b><span className="text-xs text-gray-400">{hace(s.creadaEn)}</span></p>
      <ul className="mt-1 text-gray-200">{s.items.map((i, n) => <li key={n}>{i.cantidad} × {i.nombre}{i.observacion ? <span className="text-gray-400"> · {i.observacion}</span> : null}</li>)}</ul>
      {s.nota && <p className="mt-1 text-amber-200">Nota: {s.nota}</p>}
      <div className="mt-2 flex items-center gap-2">
        <span className="flex-1 font-semibold">{moneda(s.total)}</span>
        <button type="button" disabled={ocupado} onClick={() => onRechazar(s)} className={`${boton} flex items-center gap-1`}><X size={14} /> Rechazar</button>
        <button type="button" disabled={ocupado} onClick={() => onAceptar(s)} className={`${primario} flex items-center gap-1`}><Check size={14} /> Confirmar y enviar a cocina</button>
      </div>
    </li>)}</ul>
  </section>;
}

// Configuración y hoja imprimible con el QR de cada mesa.
export function ConfigQrMesas({ onCerrar, avisar }: { onCerrar: () => void; avisar: (t: string, tipo: 'exito' | 'error') => void }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [cfg, setCfg] = useState<ConfigQr | null>(null);
  const [imagenes, setImagenes] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const cargar = useCallback(() => api.get('/mesas/qr').then((r) => setCfg(r.data)).catch((e) => avisar(e?.response?.data?.message || 'No se pudo cargar', 'error')), [avisar]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    if (!cfg) return;
    let vivo = true;
    void Promise.all(cfg.mesas.map(async (m) => [m.numero, await QRCode.toDataURL(enlaceMesa(cfg, m.numero, m.codigo), { margin: 1, width: 320, errorCorrectionLevel: 'M' })] as const))
      .then((xs) => { if (vivo) setImagenes(Object.fromEntries(xs)); });
    return () => { vivo = false; };
  }, [cfg]);

  const guardar = async (cambio: Partial<{ activo: boolean; modo: string; renovar: boolean }>, texto: string) => {
    setOcupado(true);
    try { setCfg((await api.put('/mesas/qr', cambio)).data); avisar(texto, 'exito'); } catch (e: any) { avisar(e?.response?.data?.message || 'No se pudo guardar', 'error'); }
    finally { setOcupado(false); }
  };
  const renovar = async () => { if (await confirmar('Los QR impresos dejarán de funcionar y tendrás que imprimir los nuevos. ¿Continuar?')) void guardar({ renovar: true }, 'Códigos renovados. Imprime los nuevos QR.'); };

  const imprimir = () => {
    if (!cfg) return;
    const v = window.open('', '_blank', 'width=800,height=900');
    if (!v) return;
    v.document.title = 'QR de las mesas';
    const estilo = v.document.createElement('style');
    estilo.textContent = 'body{font-family:system-ui,sans-serif;margin:0;color:#000}.g{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;padding:12px}.t{border:2px dashed #999;border-radius:12px;padding:16px;text-align:center;break-inside:avoid}.t img{width:62%}.m{font:800 28px system-ui;margin:4px 0}.i{font-size:14px;margin:4px 0}';
    v.document.head.appendChild(estilo);
    const g = v.document.createElement('div'); g.className = 'g';
    for (const m of cfg.mesas) {
      const t = v.document.createElement('div'); t.className = 't';
      const a = v.document.createElement('p'); a.className = 'i'; a.textContent = 'Escanea para ver el menú y pedir';
      const img = v.document.createElement('img'); img.src = imagenes[m.numero] || ''; img.alt = '';
      const n = v.document.createElement('p'); n.className = 'm'; n.textContent = m.nombre;
      t.append(a, img, n); g.appendChild(t);
    }
    v.document.body.appendChild(g);
    setTimeout(() => { v.focus(); v.print(); }, 300);
  };

  return <main className="mx-auto max-w-4xl space-y-4 p-4 text-white">{dialogo}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><QrCode className="text-orange-300" /> Pedir desde la mesa</h1>
      <button type="button" className={boton} onClick={onCerrar}>Volver a las mesas</button>
    </div>
    <p className="text-sm text-gray-400">Cada mesa tiene su QR. El cliente lo escanea, ve el menú con precios y pide desde su celular. El pedido llega a esta pantalla y a la cuenta de la mesa.</p>
    {!cfg ? <p className="text-gray-400">Cargando…</p> : <>
      <div className="space-y-3 rounded-xl border border-gray-800 bg-gray-900 p-4">
        <label className="flex items-center gap-3"><input type="checkbox" checked={cfg.activo} disabled={ocupado} onChange={(e) => void guardar({ activo: e.target.checked }, e.target.checked ? 'Pedido desde la mesa activado' : 'Pedido desde la mesa desactivado')} className="h-5 w-5" />
          <span><b>Permitir pedir desde el QR</b><span className="block text-xs text-gray-400">Si lo apagas, el QR solo dice que pidan al mesero.</span></span></label>
        <fieldset className="space-y-2" disabled={ocupado}>
          <legend className="text-sm text-gray-300">Cuando llega un pedido</legend>
          <label className="flex items-start gap-3"><input type="radio" name="modo-qr" checked={cfg.modo === 'CONFIRMAR'} onChange={() => void guardar({ modo: 'CONFIRMAR' }, 'Los pedidos esperarán al mesero')} className="mt-1" />
            <span><b>El mesero lo confirma</b> (recomendado)<span className="block text-xs text-gray-400">Aparece arriba de las mesas con sonido; al confirmarlo entra a la cuenta y va a cocina.</span></span></label>
          <label className="flex items-start gap-3"><input type="radio" name="modo-qr" checked={cfg.modo === 'DIRECTO'} onChange={() => void guardar({ modo: 'DIRECTO' }, 'Los pedidos irán directo a cocina')} className="mt-1" />
            <span><b>Directo a cocina</b><span className="block text-xs text-gray-400">Más rápido, pero cualquiera con el QR de la mesa podría pedir.</span></span></label>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${primario} flex items-center gap-2`} disabled={!cfg.mesas.length} onClick={imprimir}><Printer size={16} /> Imprimir los QR</button>
          <button type="button" className={`${boton} flex items-center gap-2`} disabled={ocupado} onClick={renovar}><RefreshCw size={16} /> Renovar códigos</button>
        </div>
      </div>
      {!cfg.mesas.length ? <p className="rounded-xl border border-gray-800 p-6 text-center text-gray-400">Primero crea las mesas en «Configurar mesas».</p> :
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">{cfg.mesas.map((m) => <li key={m.numero} className="rounded-xl border border-gray-800 bg-white p-3 text-center text-black">
          {imagenes[m.numero] ? <img src={imagenes[m.numero]} alt={`QR de ${m.nombre}`} className="mx-auto w-full max-w-40" /> : <div className="aspect-square" />}
          <p className="mt-1 font-bold">{m.nombre}</p>
          <a href={enlaceMesa(cfg, m.numero, m.codigo)} target="_blank" rel="noreferrer" className="text-xs text-blue-700 underline">Probar</a>
        </li>)}</ul>}
    </>}
  </main>;
}
