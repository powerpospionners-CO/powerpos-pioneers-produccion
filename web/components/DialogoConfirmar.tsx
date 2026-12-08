'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import DialogoSistema from '@/components/DialogoSistema';

type Pedido = { titulo: string; texto: string; aceptar: string; motivo: boolean; peligro: boolean };
type Opciones = { titulo?: string; aceptar?: string; peligro?: boolean };

// Reemplazo de window.confirm / window.prompt con el diálogo del sistema:
// `await confirmar('¿…?')` devuelve true o false; `await pedirMotivo('…')` devuelve el texto o null.
export function useDialogo(): { confirmar: (texto: string, o?: Opciones) => Promise<boolean>; pedirMotivo: (texto: string, o?: Opciones) => Promise<string | null>; dialogo: ReactNode } {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [motivo, setMotivo] = useState('');
  const resolver = useRef<((v: string | boolean | null) => void) | null>(null);

  const abrir = useCallback((p: Pedido) => new Promise<string | boolean | null>((r) => {
    resolver.current?.(p.motivo ? null : false);
    resolver.current = r;
    setMotivo('');
    setPedido(p);
  }), []);
  const cerrar = (v: string | boolean | null) => { resolver.current?.(v); resolver.current = null; setPedido(null); };

  const confirmar = useCallback(async (texto: string, o: Opciones = {}) => (await abrir({ titulo: o.titulo || 'Confirmar', texto, aceptar: o.aceptar || 'Sí, continuar', motivo: false, peligro: !!o.peligro })) === true, [abrir]);
  const pedirMotivo = useCallback(async (texto: string, o: Opciones = {}) => {
    const r = await abrir({ titulo: o.titulo || 'Motivo', texto, aceptar: o.aceptar || 'Continuar', motivo: true, peligro: !!o.peligro });
    return typeof r === 'string' ? r : null;
  }, [abrir]);

  const listo = !pedido?.motivo || motivo.trim().length >= 5;
  const dialogo = pedido ? <DialogoSistema titulo={pedido.titulo} onCancelar={() => cerrar(pedido.motivo ? null : false)}>
    <form onSubmit={(e) => { e.preventDefault(); if (listo) cerrar(pedido.motivo ? motivo.trim() : true); }} className="space-y-4">
      <p className="whitespace-pre-line text-sm text-gray-300">{pedido.texto}</p>
      {pedido.motivo && <label className="block text-sm text-gray-300">Motivo
        <textarea autoFocus rows={2} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-base text-white focus:border-orange-500 focus:outline-none" />
        <span className="text-xs text-gray-500">Mínimo 5 caracteres.</span>
      </label>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => cerrar(pedido.motivo ? null : false)} className="rounded-lg border border-gray-600 px-4 py-2 text-sm">Cancelar</button>
        <button type="submit" autoFocus={!pedido.motivo} disabled={!listo} className={`rounded-lg px-4 py-2 text-sm font-bold text-white disabled:opacity-40 ${pedido.peligro ? 'bg-red-600 hover:bg-red-700' : 'bg-orange-500 hover:bg-orange-600'}`}>{pedido.aceptar}</button>
      </div>
    </form>
  </DialogoSistema> : null;

  return { confirmar, pedirMotivo, dialogo };
}
