"use client";

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { iniciarCarga, terminarCarga } from '@/lib/cargas';

export default function InventarioPendienteConfig() {
  const [activo, setActivo] = useState<boolean | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/pedidos/inventario-pendiente').then(({ data }) => setActivo(data.activo === true))
      .catch(() => setError('No se pudo consultar esta configuración. Recarga la página.'));
  }, []);
  const guardar = async () => {
    if (activo === null || guardando) return;
    setGuardando(true); setMensaje(''); setError('');
    const carga = iniciarCarga(700, 'guardado');
    let fallo = false;
    try {
      const { data } = await api.patch('/pedidos/inventario-pendiente', { activo: !activo });
      setActivo(data.activo === true);
      setMensaje(data.activo ? 'Ventas con existencias pendientes habilitadas en esta sede.' : 'La caja volverá a exigir existencias para las nuevas ventas.');
    } catch (e: unknown) {
      fallo = true;
      const detalle = e as { response?: { data?: { message?: string } } };
      setError(detalle.response?.data?.message || 'No se pudo guardar la configuración.');
    } finally { terminarCarga(carga, fallo); setGuardando(false); }
  };
  return <section className="mt-4 space-y-3 rounded-xl border border-gray-800 bg-gray-900 p-6">
    <h3 className="font-semibold text-white">Ventas con inventario pendiente</h3>
    <p className="text-sm text-gray-300">Permite vender productos en caja aunque todavía no se hayan cargado sus existencias. Aplica únicamente a esta sede.</p>
    <p className="text-sm text-amber-200">La existencia puede quedar negativa. Si vendes 3 unidades desde cero y después registras una entrada de 10, quedarán 7 disponibles. Usa Entrada o Compras para registrar lo recibido; Ajuste establece una cantidad final y no suma mercancía.</p>
    <p className="text-xs text-gray-400">La web y los distribuidores siguen exigiendo existencias. Al desactivar esta opción se conservan los saldos pendientes hasta registrar las entradas.</p>
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm text-gray-200">{activo === null ? 'Consultando…' : activo ? 'Habilitado' : 'Deshabilitado'}</span>
      <button type="button" onClick={() => void guardar()} disabled={activo === null || guardando}
        className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500 disabled:opacity-50">
        {guardando ? 'Guardando…' : activo ? 'Desactivar' : 'Habilitar ventas con inventario pendiente'}
      </button>
    </div>
    {mensaje && <p role="status" className="text-sm text-emerald-300">{mensaje}</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
