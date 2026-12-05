'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
export default function ResumenCartera() {
  const [datos, setDatos] = useState<any>(null), [error, setError] = useState('');
  const cargar = async () => { try { const { data } = await api.get('/financiero/creditos/resumen'); setDatos(data); setError(''); } catch { setError('No se pudo actualizar el resumen global de cartera.'); } };
  useEffect(() => { void cargar(); }, []);
  return <section><div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Toda la cartera pendiente de esta empresa</h2><button type="button" className="pp-button" onClick={() => void cargar()}>Actualizar resumen</button></div>{error && <p role="alert" className="mb-3 text-sm text-amber-300">{error}</p>}<div className="grid gap-3 sm:grid-cols-3">{[['Saldo total',datos?.saldo,datos?.cantidad],['Vencido',datos?.saldoVencido,datos?.vencidos],['Vence hoy',datos?.saldoVenceHoy,datos?.vencenHoy]].map(([nombre,saldo,cantidad])=><article key={String(nombre)} className="rounded-xl border border-gray-700 bg-gray-900 p-4"><h3 className="text-sm text-gray-400">{nombre}</h3><strong className="my-2 block text-2xl">{saldo == null ? '—' : moneda(Number(saldo))}</strong><small className="text-gray-400">{cantidad ?? '—'} créditos</small></article>)}</div><p className="mt-2 text-xs text-gray-400">Resumen de todos los créditos pendientes; los filtros y la descarga de esta pantalla se aplican a la página consultada.</p></section>;
}
