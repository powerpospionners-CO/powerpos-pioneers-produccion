'use client';
import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';
import EscritorioEstado from './EscritorioEstado';
export default function EstadoImpresion() {
  const [datos, setDatos] = useState<{ alcance: string; registros: { id: string; estado: string; fecha: string; motivo?: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cargar = useCallback(async () => { setBusy(true); try { const { data } = await api.get('/impresion/estado'); setDatos(data); setError(''); } catch { setError('No se pudo consultar el estado del agente.'); } finally { setBusy(false); } }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  return <section className="rounded-xl border border-gray-700 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold">Trabajos del agente de impresión</h2><div className="pp-actions"><EscritorioEstado /><button type="button" className="pp-button" disabled={busy} onClick={() => void cargar()}>{busy ? 'Consultando…' : 'Actualizar'}</button></div></div><p className="my-3 text-xs text-gray-400">{datos?.alcance || 'Consulta de trabajos enviados al agente.'}</p><p className="mb-3 text-xs text-amber-300">Una confirmación del agente indica que envió el trabajo a la impresora; no garantiza que salió papel. Si no hay confirmación, comprueba la impresora antes de reimprimir desde la venta original.</p>{error && <p role="alert" className="text-sm text-red-300">{error}</p>}<div className="max-h-72 space-y-2 overflow-auto">{datos?.registros.map(r => <article key={r.id} className="rounded-lg border border-gray-700 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{({ CONFIRMADO: 'Confirmado por el agente', PENDIENTE: 'Esperando respuesta', FALLO: 'Fallo informado', SIN_CONFIRMAR: 'Sin confirmación' } as Record<string, string>)[r.estado] || r.estado}</strong><span>{new Date(r.fecha).toLocaleString('es-CO')}</span></div><small className="text-gray-400">Referencia {r.id}</small>{r.motivo && <p className="mt-1 text-amber-300">{r.motivo}</p>}</article>)}{datos && !datos.registros.length && <p className="text-sm text-gray-400">No hay trabajos en el historial disponible. Esto no confirma que la impresora esté conectada.</p>}</div></section>;
}
