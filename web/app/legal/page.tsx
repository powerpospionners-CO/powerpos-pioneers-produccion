'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { documentosLegales } from '@/lib/legalPowerpos';
import DocumentoLegalVista, { SolicitudesDatos } from '@/components/legal/DocumentoLegalVista';

function DocumentoLegal({ id, titulo, texto, datos }: { id: string; titulo: string; texto: string; datos: Record<string, any> }) {
  return <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-6 space-y-4 border-t border-slate-600/50 pt-8">
    <h2 id={`${id}-titulo`} className="text-2xl font-bold">{titulo}</h2>
    <DocumentoLegalVista texto={texto} datos={datos} />
  </section>;
}

export default function LegalPage() {
  const [datos, setDatos] = useState<Record<string, any> | null>(null), [error, setError] = useState(false);
  useEffect(() => { api.get('/legal-plataforma').then(r => setDatos(r.data)).catch(() => setError(true)); }, []);
  const documentos = datos?.publicado ? documentosLegales.filter(([k]) => typeof datos[k] === 'string' && datos[k].trim()) : [];
  return <main id="contenido-legal" className="mx-auto w-full max-w-4xl p-6 md:p-10 space-y-7">
    <Link href="/" className="underline print:hidden">Volver a PowerPOS</Link>
    <header><p className="text-orange-400 font-bold">POWERPOS</p><h1 className="text-3xl font-bold mt-2">Privacidad y condiciones</h1></header>
    {error ? <p role="alert">No fue posible consultar los documentos. Intenta actualizar esta página.</p>
      : !datos ? <p role="status">Consultando documentos…</p>
      : !datos.publicado ? <p>El operador todavía no ha publicado sus documentos e identidad de atención. Las políticas de las tiendas se consultan en la página de cada empresa.</p>
      : <>
        <address className="not-italic rounded-xl border border-slate-600 p-5 space-y-2">
          <strong>{datos.responsable}</strong>
          <p>Identificación: {datos.identificacion}</p>
          <p>{datos.direccion}</p>
          <p><a className="underline" href={`mailto:${datos.correo}`}>{datos.correo}</a> · {datos.telefono}</p>
          <p className="text-sm">Versión publicada: {new Date(datos.actualizadoEn).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
        </address>
        <nav aria-label="Documentos legales" className="flex flex-wrap gap-x-5 gap-y-2 print:hidden">
          {documentos.map(([k, t]) => <a className="underline" key={k} href={`#${k}`}>{t}</a>)}
          <a className="underline" href="#derechos">Solicitudes sobre tus datos</a>
          <button type="button" className="underline" onClick={() => window.print()}>Imprimir o guardar en PDF</button>
        </nav>
        {documentos.map(([k, t]) => <DocumentoLegal key={k} id={k} titulo={t} texto={datos[k]} datos={datos} />)}
        <section id="derechos" className="scroll-mt-6 border-t border-slate-600/50 pt-8">
          <h2 className="text-xl font-bold">Solicitudes sobre tus datos</h2>
          <SolicitudesDatos correo={datos.correo} />
        </section>
      </>}
  </main>;
}
