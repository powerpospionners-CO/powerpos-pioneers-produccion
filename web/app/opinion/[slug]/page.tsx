'use client';

import { use, useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
type Datos = { nombre: string; resenaGoogle: string | null };
const ETIQUETAS = ['', 'Muy mala', 'Mala', 'Regular', 'Buena', '¡Excelente!'];

export default function OpinionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState('');
  const [estrellas, setEstrellas] = useState(0);
  const [comentario, setComentario] = useState('');
  const [contacto, setContacto] = useState('');
  const [sitio, setSitio] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<{ resenaGoogle: string | null } | null>(null);

  useEffect(() => {
    fetch(`${API}/tiendas/${encodeURIComponent(slug)}/opinion`)
      .then(async (r) => { if (!r.ok) throw new Error(); setDatos(await r.json()); })
      .catch(() => setFalla('Esta página no está disponible.'));
  }, [slug]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!estrellas) return;
    setEnviando(true);
    setFalla('');
    try {
      const r = await fetch(`${API}/tiendas/${encodeURIComponent(slug)}/opinion`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estrellas, comentario, contacto, sitio }),
      });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(cuerpo?.message || 'No se pudo enviar');
      setListo({ resenaGoogle: cuerpo.resenaGoogle || null });
    } catch (err: any) {
      setFalla(err?.message === 'Failed to fetch' ? 'Sin conexión. Inténtalo de nuevo.' : err?.message || 'No se pudo enviar');
    } finally {
      setEnviando(false);
    }
  };

  const feliz = estrellas >= 4;
  return (
    <main className="min-h-screen bg-gray-950 px-4 py-10 text-white">
      <div className="mx-auto w-full max-w-md space-y-6">
        {!datos && !falla && <p role="status" className="text-center text-gray-400">Cargando…</p>}
        {!datos && falla && <p role="alert" className="text-center text-gray-300">{falla}</p>}
        {datos && !listo && (
          <form onSubmit={enviar} className="space-y-6 rounded-2xl border border-gray-800 bg-gray-900 p-6">
            <header className="text-center">
              <p className="text-sm font-semibold uppercase tracking-wide text-orange-400">{datos.nombre}</p>
              <h1 className="mt-2 text-2xl font-bold">¿Cómo estuvo tu visita?</h1>
            </header>
            <fieldset>
              <legend className="sr-only">Calificación de 1 a 5 estrellas</legend>
              <div className="flex justify-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" aria-label={`${n} estrella${n > 1 ? 's' : ''}: ${ETIQUETAS[n]}`} aria-pressed={estrellas === n}
                    onClick={() => setEstrellas(n)}
                    className={`h-12 w-12 rounded-full text-3xl transition-transform active:scale-90 ${n <= estrellas ? 'text-amber-400' : 'text-gray-600'}`}>
                    ★
                  </button>
                ))}
              </div>
              <p aria-live="polite" className="mt-2 h-5 text-center text-sm text-gray-400">{ETIQUETAS[estrellas]}</p>
            </fieldset>
            {estrellas > 0 && (
              <>
                <label className="block text-sm text-gray-300">
                  {feliz ? '¿Qué fue lo que más te gustó? (opcional)' : '¿Qué podemos mejorar? Lo lee directamente el dueño.'}
                  <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} maxLength={600} rows={3}
                    className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none" />
                </label>
                {!feliz && (
                  <label className="block text-sm text-gray-300">
                    Tu WhatsApp o correo, si quieres que te contactemos (opcional)
                    <input value={contacto} onChange={(e) => setContacto(e.target.value)} maxLength={120}
                      className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none" />
                  </label>
                )}
                <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={sitio} onChange={(e) => setSitio(e.target.value)} />
                {falla && <p role="alert" className="text-sm text-red-400">{falla}</p>}
                <button type="submit" disabled={enviando}
                  className="w-full rounded-lg bg-orange-500 px-4 py-3 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">
                  {enviando ? 'Enviando…' : 'Enviar'}
                </button>
              </>
            )}
          </form>
        )}
        {datos && listo && (
          <section className="space-y-4 rounded-2xl border border-gray-800 bg-gray-900 p-6 text-center">
            <p className="text-4xl" aria-hidden>{feliz ? '🙌' : '🙏'}</p>
            <h1 className="text-2xl font-bold">{feliz ? '¡Gracias por tu calificación!' : 'Gracias por contarnos'}</h1>
            <p className="text-gray-300">{feliz ? 'Nos ayudarías mucho contándolo en Google.' : 'El dueño de ' + datos.nombre + ' ya recibió tu comentario.'}</p>
            {listo.resenaGoogle && (
              <a href={listo.resenaGoogle} target="_blank" rel="noopener noreferrer"
                className={feliz ? 'block w-full rounded-lg bg-orange-500 px-4 py-3 font-semibold text-white hover:bg-orange-600' : 'block text-sm text-gray-400 underline'}>
                {feliz ? 'Dejar reseña en Google' : 'También puedes dejar tu reseña en Google'}
              </a>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
