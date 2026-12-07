'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

// Avisos para las pantallas del piso (cocina, mesas): un tono generado en el navegador,
// sin archivos de audio, y vibración en los celulares que la permiten.

type Tono = 'nuevo' | 'listo' | 'atraso';
const NOTAS: Record<Tono, number[]> = {
  nuevo: [880, 1175, 880],
  listo: [660, 990],
  // Grave y descendente: se distingue de un pedido nuevo.
  atraso: [523, 392, 523, 392],
};

let contexto: AudioContext | null = null;

function audio() {
  if (typeof window === 'undefined') return null;
  const Clase = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Clase) return null;
  contexto ||= new Clase();
  return contexto;
}

// Los navegadores solo dejan sonar después de un toque del usuario: se llama en un clic.
export async function habilitarSonido() {
  const c = audio();
  if (c && c.state === 'suspended') await c.resume().catch(() => undefined);
  return !!c && c.state === 'running';
}

export function sonar(tono: Tono) {
  const c = audio();
  if (c && c.state === 'running') {
    const inicio = c.currentTime;
    NOTAS[tono].forEach((frecuencia, i) => {
      const osc = c.createOscillator();
      const vol = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = frecuencia;
      const t = inicio + i * 0.18;
      vol.gain.setValueAtTime(0.0001, t);
      vol.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(vol).connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(tono === 'nuevo' ? [200, 100, 200] : [150, 80, 150, 80, 150]);
}

// Preferencia por dispositivo: activar el sonido requiere un clic, y se recuerda.
export function useAvisoSonoro(clave: string) {
  const [activo, setActivo] = useState(false);
  const [pendiente, setPendiente] = useState(false);
  useEffect(() => {
    let guardado = false;
    try { guardado = localStorage.getItem(clave) === '1'; } catch { /* sin almacenamiento */ }
    if (!guardado) return;
    // Quedó activado antes: se reanuda con el primer toque en la pantalla.
    setPendiente(true);
    const reanudar = () => { void habilitarSonido().then((ok) => { setActivo(ok); setPendiente(!ok); }); };
    reanudar();
    window.addEventListener('pointerdown', reanudar, { once: true });
    return () => window.removeEventListener('pointerdown', reanudar);
  }, [clave]);
  const alternar = useCallback(async () => {
    if (activo) {
      setActivo(false); setPendiente(false);
      try { localStorage.setItem(clave, '0'); } catch { /* sin almacenamiento */ }
      return;
    }
    const ok = await habilitarSonido();
    setActivo(ok); setPendiente(false);
    try { localStorage.setItem(clave, ok ? '1' : '0'); } catch { /* sin almacenamiento */ }
    if (ok) sonar('listo');
  }, [activo, clave]);
  return { activo, pendiente, alternar };
}

// Avisa una sola vez por cada elemento nuevo que aparece después de la primera carga.
export function useAvisarNuevos(ids: Array<string | number> | null, avisar: () => void) {
  const vistos = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!ids) return;
    const actuales = new Set(ids.map(String));
    if (vistos.current) {
      for (const id of actuales) if (!vistos.current.has(id)) { avisar(); break; }
    }
    vistos.current = actuales;
  }, [ids, avisar]);
}

// Mantiene la pantalla encendida mientras la página está visible (tablets de cocina).
export function usePantallaEncendida(activa = true) {
  useEffect(() => {
    if (!activa || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let bloqueo: WakeLockSentinel | null = null;
    let cerrado = false;
    const pedir = async () => {
      if (document.visibilityState !== 'visible') return;
      try { bloqueo = await navigator.wakeLock.request('screen'); if (cerrado) void bloqueo.release(); } catch { /* el navegador lo negó */ }
    };
    void pedir();
    const alVolver = () => { if (document.visibilityState === 'visible') void pedir(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { cerrado = true; document.removeEventListener('visibilitychange', alVolver); void bloqueo?.release().catch(() => undefined); };
  }, [activa]);
}
