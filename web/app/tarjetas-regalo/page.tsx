'use client';

import { useCallback, useEffect, useState } from 'react';
import { Gift, Printer, Search } from 'lucide-react';
import api from '@/lib/api';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import { useAuthStore } from '@/store/authStore';
import { moneda } from '@/lib/formato';
import { generarClaveVenta } from '@/lib/colaOfflineVentas';

type Tarjeta = { codigo: string; saldo: number; saldoInicial: number; estado: string; vence: string | null; vencida: boolean; para: string; de: string; mensaje: string; emitidaEn: string; emitidaPor: string };
type Listado = { tarjetas: Tarjeta[]; saldoPendiente: number; vendidas: number };

const MEDIOS = [['EFECTIVO', 'Efectivo'], ['TARJETA', 'Tarjeta'], ['TRANSFERENCIA', 'Transferencia'], ['NEQUI', 'Nequi'], ['DAVIPLATA', 'Daviplata']] as const;
const VALORES = [20000, 50000, 100000, 200000];
const campo = 'w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none';
const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const mensajeError = (e: any, def: string) => { const m = e?.response?.data?.message; return Array.isArray(m) ? m.join('. ') : m || def; };
const estadoTexto = (t: Tarjeta) => (t.estado === 'ANULADA' ? 'Anulada' : t.vencida ? 'Vencida' : t.saldo <= 0 ? 'Agotada' : t.saldo < t.saldoInicial ? 'En uso' : 'Sin usar');

function Comprobante({ t, empresa }: { t: Tarjeta; empresa: string }) {
  return <div id="comprobante-tarjeta" className="rounded-2xl border-2 border-dashed border-fuchsia-400/60 bg-gray-950 p-5 text-center">
    <p className="text-xs uppercase tracking-widest text-gray-400">{empresa} · Tarjeta de regalo</p>
    <p className="mt-2 text-4xl font-bold tabular-nums text-fuchsia-300">{moneda(t.saldoInicial)}</p>
    {t.para && <p className="mt-2 text-sm text-gray-200">Para: <b>{t.para}</b></p>}
    {t.de && <p className="text-sm text-gray-200">De: <b>{t.de}</b></p>}
    {t.mensaje && <p className="mt-2 text-sm italic text-gray-300">“{t.mensaje}”</p>}
    <p className="mt-4 text-xs text-gray-400">Código</p>
    <p className="font-mono text-3xl font-bold tracking-[0.3em] text-white">{t.codigo}</p>
    <p className="mt-3 text-xs text-gray-400">Válida hasta el {fecha(t.vence)}. Se usa en esta sede, en una o varias compras. No se cambia por dinero.</p>
  </div>;
}

export default function TarjetasRegaloPage() {
  const { usuario } = useAuthStore();
  const supervisor = usuario?.rol === 'ADMIN_EMPRESA' || usuario?.rol === 'GERENTE';
  const [datos, setDatos] = useState<Listado | null>(null);
  const [form, setForm] = useState({ monto: '50000', metodoPago: 'EFECTIVO', para: '', de: '', mensaje: '' });
  const [clave, setClave] = useState(() => generarClaveVenta());
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [emitida, setEmitida] = useState<Tarjeta | null>(null);
  const [buscar, setBuscar] = useState('');
  const [consultada, setConsultada] = useState<Tarjeta | null>(null);

  const cargar = useCallback(() => api.get('/tarjetas-regalo').then((r) => setDatos(r.data)).catch((e) => setError(mensajeError(e, 'No se pudieron cargar las tarjetas'))), []);
  useEffect(() => { void cargar(); }, [cargar]);

  const vender = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true); setError(''); setAviso('');
    try {
      const { data } = await api.post('/tarjetas-regalo', { ...form, monto: Number(form.monto), claveIdempotencia: clave });
      setEmitida(data);
      setClave(generarClaveVenta());
      setForm({ monto: '50000', metodoPago: 'EFECTIVO', para: '', de: '', mensaje: '' });
      if (form.metodoPago === 'EFECTIVO') void api.post('/impresion/abrir-cajon').catch(() => undefined);
      void cargar();
    } catch (err) { setError(mensajeError(err, 'No se pudo vender la tarjeta')); }
    finally { setOcupado(false); }
  };

  const consultar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setConsultada(null);
    try { const { data } = await api.get(`/tarjetas-regalo/${encodeURIComponent(buscar.trim())}`); setConsultada(data); }
    catch (err) { setError(mensajeError(err, 'No se encontró la tarjeta')); }
  };

  const anular = async (t: Tarjeta) => {
    const motivo = window.prompt(`Anular la tarjeta ${t.codigo} y devolver ${moneda(t.saldo)} al cliente. Motivo:`);
    if (motivo === null) return;
    setOcupado(true); setError(''); setAviso('');
    try { await api.post(`/tarjetas-regalo/${t.codigo}/anular`, { motivo }); setAviso(`Tarjeta ${t.codigo} anulada. Devuelve ${moneda(t.saldo)} al cliente.`); setConsultada(null); void cargar(); }
    catch (err) { setError(mensajeError(err, 'No se pudo anular la tarjeta')); }
    finally { setOcupado(false); }
  };

  // Imprime el comprobante en una ventana aparte, armada con nodos de texto (sin HTML del usuario).
  const imprimir = () => {
    const nodo = document.getElementById('comprobante-tarjeta');
    const v = window.open('', '_blank', 'width=420,height=600');
    if (!nodo || !v) return;
    v.document.title = 'Tarjeta de regalo';
    const estilo = v.document.createElement('style');
    estilo.textContent = 'body{font-family:system-ui,sans-serif;text-align:center;padding:16px;color:#000}p{margin:6px 0}.c{font:700 28px monospace;letter-spacing:4px}';
    v.document.head.appendChild(estilo);
    for (const linea of nodo.innerText.split('\n').filter(Boolean)) {
      const p = v.document.createElement('p');
      p.textContent = linea;
      if (/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(linea)) p.className = 'c';
      v.document.body.appendChild(p);
    }
    v.focus(); v.print();
  };

  return <AuthGuard>
    <Navbar />
    <main className="mx-auto max-w-6xl space-y-5 p-4 text-white">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold"><Gift className="text-fuchsia-300" /> Tarjetas de regalo</h1>
          <p className="text-sm text-gray-400">El dinero entra a la caja al venderla, pero la venta se registra cuando el cliente la usa.</p>
        </div>
        {datos && <div className="flex gap-3 text-right">
          <div className="rounded-xl border border-gray-700 px-4 py-2"><p className="text-xs text-gray-400">Saldo por redimir</p><p className="text-lg font-bold tabular-nums text-fuchsia-300">{moneda(datos.saldoPendiente)}</p></div>
          <div className="rounded-xl border border-gray-700 px-4 py-2"><p className="text-xs text-gray-400">Vendidas</p><p className="text-lg font-bold tabular-nums">{datos.vendidas}</p></div>
        </div>}
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {aviso && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">{aviso}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={vender} className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <h2 className="font-semibold">Vender una tarjeta</h2>
          <div className="flex flex-wrap gap-2">
            {VALORES.map((v) => <button key={v} type="button" aria-pressed={Number(form.monto) === v} onClick={() => setForm({ ...form, monto: String(v) })} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${Number(form.monto) === v ? 'border-fuchsia-400 bg-fuchsia-500/15 text-fuchsia-200' : 'border-gray-700 text-gray-200'}`}>{moneda(v)}</button>)}
          </div>
          <label className="block text-sm text-gray-300">Valor
            <input aria-label="Valor de la tarjeta" type="number" min={5000} max={2000000} step={1000} required value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} className={`${campo} mt-1`} />
          </label>
          <label className="block text-sm text-gray-300">El cliente paga con
            <select aria-label="Medio de pago de la tarjeta" value={form.metodoPago} onChange={(e) => setForm({ ...form, metodoPago: e.target.value })} className={`${campo} mt-1`}>
              {MEDIOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <input aria-label="Para (opcional)" placeholder="Para (opcional)" maxLength={60} value={form.para} onChange={(e) => setForm({ ...form, para: e.target.value })} className={campo} />
            <input aria-label="De (opcional)" placeholder="De (opcional)" maxLength={60} value={form.de} onChange={(e) => setForm({ ...form, de: e.target.value })} className={campo} />
          </div>
          <input aria-label="Mensaje (opcional)" placeholder="Mensaje (opcional)" maxLength={160} value={form.mensaje} onChange={(e) => setForm({ ...form, mensaje: e.target.value })} className={campo} />
          <button type="submit" disabled={ocupado || !(Number(form.monto) >= 5000)} className="w-full rounded-xl bg-fuchsia-600 py-3 font-bold text-white disabled:opacity-40">{ocupado ? 'Procesando…' : `Cobrar ${moneda(Number(form.monto) || 0)} y generar código`}</button>
          <p className="text-xs text-gray-500">Necesitas tu caja abierta. La tarjeta vale un año y solo se usa en esta sede.</p>
        </form>

        <section className="space-y-3">
          {emitida ? <div className="space-y-3 rounded-2xl border border-fuchsia-500/40 bg-gray-900 p-4">
            <h2 className="font-semibold text-fuchsia-200">Tarjeta lista: entrégale el código al cliente</h2>
            <Comprobante t={emitida} empresa={usuario?.empresa || ''} />
            <div className="flex gap-2">
              <button type="button" onClick={imprimir} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-gray-600 py-2 text-sm"><Printer size={16} /> Imprimir</button>
              <button type="button" onClick={() => setEmitida(null)} className="flex-1 rounded-xl border border-gray-600 py-2 text-sm">Listo</button>
            </div>
          </div> : <form onSubmit={consultar} className="space-y-3 rounded-2xl border border-gray-800 bg-gray-900 p-4">
            <h2 className="font-semibold">Consultar saldo</h2>
            <div className="flex gap-2">
              <input aria-label="Código de la tarjeta" placeholder="XXXX-XXXX" maxLength={9} value={buscar} onChange={(e) => setBuscar(e.target.value.toUpperCase())} className={`${campo} font-mono tracking-widest`} />
              <button type="submit" disabled={buscar.replace(/[^A-Z0-9]/gi, '').length !== 8} className="flex items-center gap-1 rounded-lg bg-orange-500 px-4 text-sm font-bold disabled:opacity-40"><Search size={16} /> Ver</button>
            </div>
            {consultada && <div className="rounded-xl bg-gray-950 p-3 text-sm">
              <p className="font-mono text-lg font-bold">{consultada.codigo} · <span className="text-fuchsia-300">{moneda(consultada.saldo)}</span></p>
              <p className="text-gray-400">{estadoTexto(consultada)} · de {moneda(consultada.saldoInicial)} · vence {fecha(consultada.vence)}</p>
              {supervisor && consultada.estado === 'ACTIVA' && consultada.saldo === consultada.saldoInicial && <button type="button" disabled={ocupado} onClick={() => void anular(consultada)} className="mt-2 rounded-lg border border-red-500/50 px-3 py-1 text-xs text-red-200">Anular y devolver el dinero</button>}
            </div>}
          </form>}
        </section>
      </div>

      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h2 className="mb-3 font-semibold">Tarjetas de esta sede</h2>
        {!datos ? <p className="text-sm text-gray-400">Cargando…</p> : datos.tarjetas.length === 0 ? <p className="text-sm text-gray-400">Aún no se ha vendido ninguna tarjeta.</p> :
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-400"><tr><th className="py-2">Código</th><th>Para</th><th className="text-right">Valor</th><th className="text-right">Saldo</th><th>Estado</th><th>Vence</th><th>Vendida</th></tr></thead>
            <tbody className="divide-y divide-gray-800">
              {datos.tarjetas.map((t) => <tr key={t.codigo}>
                <td className="py-2 font-mono">{t.codigo}</td>
                <td>{t.para || '—'}</td>
                <td className="text-right tabular-nums">{moneda(t.saldoInicial)}</td>
                <td className="text-right font-semibold tabular-nums">{moneda(t.saldo)}</td>
                <td className={t.estado === 'ANULADA' || t.vencida ? 'text-red-300' : t.saldo <= 0 ? 'text-gray-500' : 'text-emerald-300'}>{estadoTexto(t)}</td>
                <td>{fecha(t.vence)}</td>
                <td className="text-gray-400">{fecha(t.emitidaEn)}{t.emitidaPor ? ` · ${t.emitidaPor}` : ''}</td>
              </tr>)}
            </tbody>
          </table></div>}
      </section>
    </main>
  </AuthGuard>;
}
