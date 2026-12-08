'use client';

import { useMemo, useState } from 'react';
import { Copy, Mail, Printer, Truck } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { Aviso, Tarjeta, ui } from '@/components/ui/Panel';
import { useDialogo } from '@/components/DialogoConfirmar';

export type Proveedor = { id: number; nombre: string; email: string | null; telefono: string | null };
export type ItemCompra = { tipo: 'INGREDIENTE' | 'PRODUCTO'; id: number; nombre: string; unidad: string; sugerido: number; enUnidadCompra: number | null; unidadCompra: string | null; costoEstimado: number; proveedorId: number | null };

const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
// Lo que se le pide al proveedor: en su unidad de compra cuando existe (p. ej. 2 kg en vez de 1.800 g).
const cantidadPedido = (x: ItemCompra) => (x.enUnidadCompra && x.unidadCompra ? { cantidad: x.enUnidadCompra, unidad: x.unidadCompra } : { cantidad: x.sugerido, unidad: x.unidad });
const textoPedido = (p: Proveedor | null, items: ItemCompra[], nota: string) => [
  p ? `Pedido para ${p.nombre}` : 'Pedido',
  '',
  ...items.map((x) => { const c = cantidadPedido(x); return `• ${num(c.cantidad)} ${c.unidad} · ${x.nombre}`; }),
  ...(nota.trim() ? ['', `Nota: ${nota.trim()}`] : []),
].join('\n');

export function SelectorProveedor({ item, proveedores, onCambio }: { item: ItemCompra; proveedores: Proveedor[]; onCambio: (proveedorId: number | null) => void }) {
  return <select aria-label={`Proveedor de ${item.nombre}`} className={`${ui.input} w-44 py-1 text-xs`} value={item.proveedorId ?? ''} onChange={(e) => onCambio(e.target.value ? Number(e.target.value) : null)}>
    <option value="">Sin proveedor</option>
    {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
  </select>;
}

// Pedidos agrupados por proveedor habitual, listos para imprimir, copiar o enviar por correo.
export default function PedidosProveedor({ items, proveedores }: { items: ItemCompra[]; proveedores: Proveedor[] }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const grupos = useMemo(() => {
    const m = new Map<number | null, ItemCompra[]>();
    for (const x of items.filter((i) => i.sugerido > 0)) m.set(x.proveedorId, [...(m.get(x.proveedorId) ?? []), x]);
    return [...m].map(([id, lista]) => ({ proveedor: proveedores.find((p) => p.id === id) ?? null, lista }))
      .sort((a, b) => (a.proveedor ? 0 : 1) - (b.proveedor ? 0 : 1) || (a.proveedor?.nombre ?? '').localeCompare(b.proveedor?.nombre ?? '', 'es'));
  }, [items, proveedores]);
  const [notas, setNotas] = useState<Record<string, string>>({});
  const [estado, setEstado] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState<number | null>(null);

  if (!grupos.length) return null;

  const imprimir = (p: Proveedor | null, lista: ItemCompra[], nota: string) => {
    const v = window.open('', '_blank', 'width=640,height=720');
    if (!v) return;
    v.document.title = p ? `Pedido ${p.nombre}` : 'Pedido';
    const estilo = v.document.createElement('style');
    estilo.textContent = 'body{font-family:system-ui,sans-serif;padding:24px;color:#000}h1{font-size:20px;margin:0 0 4px}p{margin:4px 0}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border-bottom:1px solid #ccc;padding:8px;text-align:left}td.n{text-align:right;white-space:nowrap}';
    v.document.head.appendChild(estilo);
    const h = v.document.createElement('h1'); h.textContent = p ? `Pedido para ${p.nombre}` : 'Pedido'; v.document.body.appendChild(h);
    const f = v.document.createElement('p'); f.textContent = `Fecha: ${new Date().toLocaleDateString('es-CO', { dateStyle: 'long', timeZone: 'America/Bogota' })}`; v.document.body.appendChild(f);
    const t = v.document.createElement('table');
    const cab = t.insertRow(); for (const x of ['Producto', 'Cantidad']) { const th = v.document.createElement('th'); th.textContent = x; cab.appendChild(th); }
    for (const x of lista) { const fila = t.insertRow(); const c = cantidadPedido(x); fila.insertCell().textContent = x.nombre; const n = fila.insertCell(); n.className = 'n'; n.textContent = `${num(c.cantidad)} ${c.unidad}`; }
    v.document.body.appendChild(t);
    if (nota.trim()) { const n = v.document.createElement('p'); n.style.marginTop = '16px'; n.textContent = `Nota: ${nota.trim()}`; v.document.body.appendChild(n); }
    v.focus(); v.print();
  };

  const copiar = async (p: Proveedor | null, lista: ItemCompra[], nota: string) => {
    try { await navigator.clipboard.writeText(textoPedido(p, lista, nota)); setEstado({ tipo: 'exito', texto: 'Pedido copiado. Pégalo en el chat o el correo del proveedor.' }); }
    catch { setEstado({ tipo: 'error', texto: 'No se pudo copiar. Usa Imprimir.' }); }
  };

  const enviar = async (p: Proveedor, lista: ItemCompra[], nota: string) => {
    if (!(await confirmar(`¿Enviar este pedido por correo a ${p.nombre} (${p.email})?`, { aceptar: 'Enviar' }))) return;
    setEnviando(p.id);
    try {
      const { data } = await api.post('/costos/pedido-proveedor', { proveedorId: p.id, nota, items: lista.map((x) => ({ nombre: x.nombre, ...cantidadPedido(x) })) });
      setEstado({ tipo: 'exito', texto: `Pedido enviado a ${data.correo}.` });
    } catch (e: any) { setEstado({ tipo: 'error', texto: e?.response?.data?.message || 'No se pudo enviar el pedido' }); }
    finally { setEnviando(null); }
  };

  return <Tarjeta titulo="Pedidos por proveedor">{dialogo}
    <p className="mb-3 text-xs text-gray-500">Asigna el proveedor habitual de cada producto en la tabla de arriba y aquí se arma un pedido por proveedor. Los proveedores se crean en Administración › Proveedores.</p>
    {estado && <div className="mb-3"><Aviso tipo={estado.tipo}>{estado.texto}</Aviso></div>}
    <div className="grid gap-4 lg:grid-cols-2">
      {grupos.map(({ proveedor: p, lista }) => {
        const clave = String(p?.id ?? 'sin');
        const nota = notas[clave] ?? '';
        return <div key={clave} className="rounded-xl border border-gray-800 bg-gray-900/60 p-4">
          <div className="flex items-start gap-2">
            <Truck size={18} className="mt-0.5 text-orange-300" />
            <div className="flex-1"><p className="font-semibold text-white">{p?.nombre ?? 'Sin proveedor asignado'}</p>{p && <p className="text-xs text-gray-500">{[p.email, p.telefono].filter(Boolean).join(' · ') || 'Sin correo ni teléfono'}</p>}</div>
            <p className="text-sm font-semibold tabular-nums text-orange-300">{moneda(lista.reduce((s, x) => s + x.costoEstimado, 0))}</p>
          </div>
          <ul className="mt-3 space-y-1 text-sm">{lista.map((x) => { const c = cantidadPedido(x); return <li key={`${x.tipo}-${x.id}`} className="flex justify-between gap-2 border-b border-gray-800/60 pb-1"><span className="text-gray-200">{x.nombre}</span><span className="tabular-nums text-gray-300">{num(c.cantidad)} {c.unidad}</span></li>; })}</ul>
          <textarea aria-label={`Nota para ${p?.nombre ?? 'el pedido'}`} placeholder="Nota para el proveedor (opcional): hora de entrega, forma de pago…" maxLength={500} rows={2} value={nota} onChange={(e) => setNotas({ ...notas, [clave]: e.target.value })} className={`${ui.input} mt-3 w-full text-sm`} />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={ui.secundario} onClick={() => imprimir(p, lista, nota)}><Printer size={15} className="mr-1 inline" />Imprimir</button>
            <button type="button" className={ui.secundario} onClick={() => void copiar(p, lista, nota)}><Copy size={15} className="mr-1 inline" />Copiar texto</button>
            {p?.email && <button type="button" disabled={enviando === p.id} className={ui.primario} onClick={() => void enviar(p, lista, nota)}><Mail size={15} className="mr-1 inline" />{enviando === p.id ? 'Enviando…' : 'Enviar por correo'}</button>}
          </div>
        </div>;
      })}
    </div>
  </Tarjeta>;
}
