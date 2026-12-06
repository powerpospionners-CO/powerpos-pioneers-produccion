'use client';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import api from '@/lib/api';
import { useAsistenteDisponible } from './useAsistente';

// Propone una descripción para la tienda en línea; el usuario la puede editar antes de guardar.
export default function BotonDescripcionIA({ productoId, nombre, categoriaId, onDescripcion }: { productoId?: number; nombre: string; categoriaId?: string; onDescripcion: (texto: string) => void }) {
  const disponible = useAsistenteDisponible();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  if (!disponible) return null;
  const escribir = async () => {
    setCargando(true);
    setError('');
    try {
      const { data } = await api.post('/asistente/descripcion-producto', productoId ? { productoId } : { nombre, categoriaId });
      onDescripcion(data.descripcion);
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudo escribir la descripción');
    } finally {
      setCargando(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={escribir} disabled={cargando || (!productoId && nombre.trim().length < 3)}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-orange-300 hover:bg-orange-500/10 active:scale-[0.97] disabled:opacity-40 transition">
        <Sparkles size={13} className={cargando ? 'animate-pulse' : ''} />
        {cargando ? 'Escribiendo…' : 'Escribir con IA'}
      </button>
      {error && <span role="alert" className="text-xs text-red-400">{error}</span>}
    </span>
  );
}
