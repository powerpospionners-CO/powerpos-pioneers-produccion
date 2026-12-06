'use client';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import api from '@/lib/api';
import { documentosLegales, type ClaveDocumentoLegal } from '@/lib/legalPowerpos';
import DialogoSistema from './DialogoSistema';
import DocumentoLegalVista, { SolicitudesDatos } from './legal/DocumentoLegalVista';

type Enlace = { clave: ClaveDocumentoLegal | 'derechos'; texto: string };
const ENLACES: Enlace[] = [
  { clave: 'privacidad', texto: 'Privacidad' },
  { clave: 'terminos', texto: 'Condiciones' },
  { clave: 'reembolsos', texto: 'Reembolsos' },
  { clave: 'derechos', texto: 'Mis datos' },
  { clave: 'cookies', texto: 'Cookies y almacenamiento' },
];
const titulo = (clave: Enlace['clave']) => clave === 'derechos' ? 'Solicitudes sobre tus datos' : documentosLegales.find(([k]) => k === clave)?.[1] || '';

// Cada enlace abre solo su documento en una ventana, sin salir de la pantalla de trabajo.
export default function TransparenciaSistema() {
  const pathname = usePathname();
  const [abierto, setAbierto] = useState<Enlace['clave'] | null>(null);
  const [datos, setDatos] = useState<Record<string, any> | null>(null);
  const [error, setError] = useState(false);
  // Las tiendas muestran sus propios documentos y opciones; no mezclamos vendedores con el operador.
  if (pathname === '/' || pathname.startsWith('/tienda')) return null;

  const abrir = (clave: Enlace['clave']) => {
    setAbierto(clave);
    if (datos) return;
    setError(false);
    api.get('/legal-plataforma').then((r) => setDatos(r.data)).catch(() => setError(true));
  };
  const texto = abierto && abierto !== 'derechos' && datos?.publicado && typeof datos[abierto] === 'string' ? datos[abierto].trim() : '';

  return <>
    <footer className="pp-transparency">
      <span>PowerPOS</span>
      <nav aria-label="Privacidad y condiciones">
        {ENLACES.map((e) => <button key={e.clave} type="button" aria-haspopup="dialog" onClick={() => abrir(e.clave)}>{e.texto}</button>)}
      </nav>
    </footer>
    {abierto && <DialogoSistema titulo={titulo(abierto)} ancho="grande" onCancelar={() => setAbierto(null)}>
      {abierto === 'cookies' && <p className="mb-4 rounded-xl border border-slate-700 p-3 text-sm text-slate-300">El panel solo usa almacenamiento necesario para tu sesión, seguridad y preferencias de trabajo. No carga Google Analytics ni Meta Pixel. Las tiendas administran su consentimiento de medición por separado.</p>}
      {error ? <p role="alert">No fue posible consultar el documento. Intenta de nuevo en un momento.</p>
        : !datos ? <p role="status">Consultando el documento…</p>
        : abierto === 'derechos' ? <SolicitudesDatos correo={datos.publicado ? datos.correo : undefined} />
        : texto ? <>
          <p className="mb-4 text-xs text-slate-400">{datos.responsable} · Versión publicada el {new Date(datos.actualizadoEn).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</p>
          <DocumentoLegalVista texto={texto} datos={datos} nivel="modal" />
        </>
        : <p>El operador todavía no ha publicado este documento.</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <a href={`/legal#${abierto}`} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-slate-600 px-4 py-2 text-sm">Abrir en una pestaña para imprimir</a>
        <button type="button" onClick={() => setAbierto(null)} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold">Cerrar</button>
      </div>
    </DialogoSistema>}
  </>;
}
