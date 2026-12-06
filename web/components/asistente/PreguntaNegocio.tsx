'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, RotateCcw, Sparkles } from 'lucide-react';
import api from '@/lib/api';
import { Aviso } from '@/components/ui/Panel';
import TextoAsistente from './TextoAsistente';
import { useAsistenteDisponible } from './useAsistente';

type Turno = { rol: 'usuario' | 'asistente'; texto: string; consultas?: string[]; error?: boolean };

const SUGERENCIAS = [
  '¿Cómo me fue ayer comparado con la semana pasada?',
  '¿Qué productos me dejan más ganancia este mes?',
  '¿Qué tengo que comprar para la próxima semana?',
  '¿Hay algo raro en las cajas o en el personal esta semana?',
  '¿Qué productos se vencen pronto?',
  '¿Cuál fue mi utilidad del mes pasado?',
];

const NOMBRE_CONSULTA: Record<string, string> = {
  resumen_dia: 'resumen del día',
  ventas_periodo: 'ventas',
  margen_productos: 'margen por producto',
  control_personal: 'control del personal',
  compra_sugerida: 'compra sugerida',
  finanzas_periodo: 'finanzas',
  productos_por_vencer: 'vencimientos',
};

const GUARDADO = 'powerpos-asistente';

export default function PreguntaNegocio() {
  const disponible = useAsistenteDisponible();
  const [turnos, setTurnos] = useState<Turno[]>([]);
  const [pregunta, setPregunta] = useState('');
  const [cargando, setCargando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);

  // La conversación dura mientras la pestaña esté abierta.
  const [leida, setLeida] = useState(false);
  useEffect(() => {
    try { const g = sessionStorage.getItem(GUARDADO); if (g) setTurnos(JSON.parse(g)); } catch { /* sin conversación previa */ }
    setLeida(true);
  }, []);
  useEffect(() => {
    // No se guarda nada hasta haber leído lo anterior, para no borrarlo.
    if (!leida) return;
    try { sessionStorage.setItem(GUARDADO, JSON.stringify(turnos.slice(-20))); } catch { /* almacenamiento lleno o bloqueado */ }
    if (turnos.length || cargando) fin.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turnos, cargando, leida]);

  const enviar = async (texto: string) => {
    const q = texto.trim();
    if (!q || cargando) return;
    const historial = turnos.filter((t) => !t.error).map(({ rol, texto }) => ({ rol, texto }));
    setTurnos((t) => [...t, { rol: 'usuario', texto: q }]);
    setPregunta('');
    setCargando(true);
    try {
      const { data } = await api.post('/asistente/preguntar', { pregunta: q, historial }, { timeout: 150000 });
      setTurnos((t) => [...t, { rol: 'asistente', texto: data.respuesta, consultas: data.consultas }]);
    } catch (e: any) {
      setTurnos((t) => [...t, { rol: 'asistente', texto: e?.response?.data?.message || 'No se pudo responder. Revisa tu conexión e intenta de nuevo.', error: true }]);
    } finally {
      setCargando(false);
    }
  };
  const alEnviar = (e: FormEvent) => { e.preventDefault(); void enviar(pregunta); };

  if (disponible === null) return <div className="h-40 animate-pulse rounded-xl bg-gray-900" />;
  if (!disponible) return (
    <Aviso tipo="alerta">
      El asistente todavía no está activado. Para encenderlo hay que configurar la clave de la IA (<code>ANTHROPIC_API_KEY</code>) en el servidor de la API.
    </Aviso>
  );

  return (
    <section className="flex min-h-[60vh] flex-col rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex items-center justify-between gap-3 border-b border-gray-800 p-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-white"><Sparkles size={16} className="text-orange-400" />Pregúntale a tu negocio</h2>
          <p className="mt-0.5 text-xs text-gray-500">Responde con los datos reales de tus ventas, inventario, finanzas y personal. Solo consulta, nunca cambia nada.</p>
        </div>
        {turnos.length > 0 && (
          <button type="button" onClick={() => setTurnos([])} disabled={cargando} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-gray-400 hover:bg-gray-800 hover:text-white active:scale-[0.97] transition disabled:opacity-40">
            <RotateCcw size={13} /> Nueva conversación
          </button>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {!turnos.length && (
          <div className="grid gap-2 sm:grid-cols-2">
            {SUGERENCIAS.map((s) => (
              <button key={s} type="button" onClick={() => void enviar(s)} className="rounded-xl border border-gray-800 bg-gray-950/40 px-4 py-3 text-left text-sm text-gray-300 hover:border-orange-500/40 hover:text-white active:scale-[0.99] transition">
                {s}
              </button>
            ))}
          </div>
        )}
        {turnos.map((t, i) => t.rol === 'usuario' ? (
          <div key={i} className="flex justify-end">
            <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-orange-500 px-4 py-2 text-sm text-white">{t.texto}</p>
          </div>
        ) : (
          <div key={i} className="max-w-[95%]">
            <div className={`rounded-2xl rounded-bl-md px-4 py-3 ${t.error ? 'border border-red-500/30 bg-red-500/10' : 'bg-gray-800/60'}`}>
              {t.error ? <p className="text-sm text-red-300">{t.texto}</p> : <TextoAsistente texto={t.texto} />}
            </div>
            {!!t.consultas?.length && (
              <p className="mt-1 pl-2 text-[11px] text-gray-500">Revisé: {[...new Set(t.consultas)].map((c) => NOMBRE_CONSULTA[c] || c).join(', ')}</p>
            )}
          </div>
        ))}
        {cargando && (
          <div className="flex items-center gap-2 pl-2 text-sm text-gray-400">
            <Sparkles size={14} className="animate-pulse text-orange-400" /> Revisando tus datos…
          </div>
        )}
        <div ref={fin} />
      </div>

      <form onSubmit={alEnviar} className="flex items-end gap-2 border-t border-gray-800 p-3">
        <textarea
          value={pregunta}
          onChange={(e) => setPregunta(e.target.value.slice(0, 600))}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void enviar(pregunta); } }}
          rows={1}
          placeholder="Ej: ¿cuánto vendí este mes en cada sede?"
          aria-label="Tu pregunta"
          className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-gray-700 bg-gray-800 px-4 py-3 text-base text-white placeholder:text-gray-500 focus:border-orange-500 focus:outline-none sm:text-sm"
        />
        <button type="submit" disabled={cargando || !pregunta.trim()} aria-label="Enviar pregunta" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white hover:bg-orange-600 active:scale-[0.95] transition disabled:opacity-40">
          <ArrowUp size={18} />
        </button>
      </form>
      <p className="px-4 pb-3 text-[11px] text-gray-600">La IA puede equivocarse: confirma las cifras importantes en los reportes.</p>
    </section>
  );
}
