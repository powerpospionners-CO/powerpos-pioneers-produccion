'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

// El asistente es solo para el dueño y el gerente, y solo si el servidor tiene la IA configurada.
let consulta: Promise<boolean> | null = null;
export function useAsistenteDisponible() {
  const rol = useAuthStore((s) => s.usuario?.rol);
  const permitido = rol === 'ADMIN_EMPRESA' || rol === 'GERENTE';
  const [disponible, setDisponible] = useState<boolean | null>(null);
  useEffect(() => {
    if (!permitido) return;
    consulta ??= api.get('/asistente/estado').then(({ data }) => Boolean(data?.disponible)).catch(() => { consulta = null; return false; });
    let vivo = true;
    void consulta.then((v) => { if (vivo) setDisponible(v); });
    return () => { vivo = false; };
  }, [permitido]);
  return permitido ? disponible : false;
}
