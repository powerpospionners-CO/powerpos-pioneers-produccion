'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

export function useFotoPerfil(usuarioId?: number) {
  const u = useAuthStore(s => s.usuario);
  const scope = `${u?.id}:${u?.empresaId}:${u?.sucursalId}:${usuarioId || u?.id}`;
  const [datos, setDatos] = useState<{ scope: string; foto: string | null }>({ scope: '', foto: null });
  const [error, setError] = useState('');
  const ruta = '/auth/foto-perfil' + (usuarioId ? `/usuarios/${usuarioId}` : '');
  const cargar = useCallback(async () => { const { data } = await api.get(ruta); setDatos({ scope, foto: data.foto }); setError(''); }, [ruta, scope]);
  useEffect(() => {
    let activo = true;
    const actualizar = () => { if (u?.id) api.get(ruta).then(r => { if (activo) { setDatos({ scope, foto: r.data.foto }); setError(''); } }).catch(() => { if (activo) setError('No se pudo consultar la foto.'); }); };
    actualizar(); window.addEventListener('powerpos:foto-perfil', actualizar);
    return () => { activo = false; window.removeEventListener('powerpos:foto-perfil', actualizar); };
  }, [ruta, scope, u?.id]);
  return { foto: datos.scope === scope ? datos.foto : null, cargar, error, ruta };
}
export default function FotoPerfil({ usuarioId, nombre }: { usuarioId?: number; nombre: string }) {
  const { foto, cargar, error: errorLectura, ruta } = useFotoPerfil(usuarioId);
  const [archivo, setArchivo] = useState<File | null>(null), [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [mensaje, setMensaje] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!archivo) { setPreview(''); return; } const url = URL.createObjectURL(archivo); setPreview(url); return () => URL.revokeObjectURL(url); }, [archivo]);
  const guardar = async (quitar = false) => {
    if (busy || (!quitar && !archivo)) return;
    setBusy(true); setError(''); setMensaje('');
    try {
      if (quitar) await api.delete(ruta); else { const f = new FormData(); f.append('foto', archivo!); await api.post(ruta, f, { headers: { 'Content-Type': 'multipart/form-data' } }); }
      setArchivo(null); if (input.current) input.current.value = '';
      await cargar(); window.dispatchEvent(new Event('powerpos:foto-perfil'));
      setMensaje(quitar ? 'Foto retirada. Se mostrarán las iniciales.' : 'Foto de perfil guardada.');
    } catch (e: any) { setError(String(e.response?.data?.message || 'No se confirmó el cambio. Actualiza para comprobarlo antes de repetirlo.')); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4"><div className="flex items-center gap-4"><div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-500 text-2xl font-bold text-black">{preview || foto ? <img src={preview || foto!} alt={`Foto de ${nombre}`} className="h-full w-full object-cover"/> : nombre.trim().split(/\s+/).slice(0,2).map(n => n[0]).join('')}</div><div><h2 className="font-bold">Foto de perfil</h2><p className="text-sm text-gray-400">{nombre}</p><p className="mt-1 text-xs text-gray-400">JPG, PNG o WebP · hasta 5 MB. La imagen se recorta al centro y se guarda sin metadatos.</p></div></div><label className="block text-sm">Seleccionar foto<input ref={input} disabled={busy} type="file" accept="image/jpeg,image/png,image/webp" className="mt-2 block w-full rounded-lg border border-gray-700 p-3" onChange={e => { const f = e.target.files?.[0]; setError(''); setMensaje(''); setArchivo(null); if (!f) return; if (f.size > 5 * 1024 * 1024 || !['image/jpeg','image/png','image/webp'].includes(f.type)) { setError('Selecciona JPG, PNG o WebP de hasta 5 MB.'); e.target.value = ''; return; } setArchivo(f); }}/></label>{(error || errorLectura) && <p role="alert" className="text-sm text-red-300">{error || errorLectura}</p>}{mensaje && <p role="status" className="text-sm text-teal-300">{mensaje}</p>}<div className="flex flex-wrap gap-2"><button type="button" disabled={busy || !archivo} onClick={() => void guardar()} className="pp-button pp-button-primary">{busy ? 'Procesando…' : 'Guardar foto'}</button>{foto && <button type="button" disabled={busy} onClick={() => void guardar(true)} className="pp-button">Quitar foto</button>}</div><p className="text-xs text-gray-400">La foto es privada y se consulta con sesión iniciada. No se publica en la tienda web.</p></section>;
}
