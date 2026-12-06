'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { documentosLegales } from '@/lib/legalPowerpos';
export default function LegalPage(){
 const [datos,setDatos]=useState<Record<string,any>|null>(null),[error,setError]=useState(false);
 useEffect(()=>{api.get('/legal-plataforma').then(r=>setDatos(r.data)).catch(()=>setError(true));},[]);
 return <main id="contenido-legal" className="mx-auto w-full max-w-4xl p-6 md:p-10 space-y-7"><Link href="/" className="underline">Volver a PowerPOS</Link><header><p className="text-orange-400 font-bold">POWERPOS</p><h1 className="text-3xl font-bold mt-2">Privacidad y condiciones</h1></header>
 {error?<p role="alert">No fue posible consultar los documentos. Intenta actualizar esta página.</p>:!datos?<p role="status">Consultando documentos…</p>:!datos.publicado?<p>El operador todavía no ha publicado sus documentos e identidad de atención. Las políticas de las tiendas se consultan en la página de cada empresa.</p>:<><address className="not-italic rounded-xl border border-slate-600 p-5 space-y-2"><strong>{datos.responsable}</strong><p>Identificación: {datos.identificacion}</p><p>{datos.direccion}</p><p><a className="underline" href={`mailto:${datos.correo}`}>{datos.correo}</a> · {datos.telefono}</p><p className="text-sm">Versión publicada: {new Date(datos.actualizadoEn).toLocaleDateString('es-CO')}</p></address><nav aria-label="Documentos legales" className="flex flex-wrap gap-4">{documentosLegales.map(([k,t])=><a className="underline" key={k} href={`#${k}`}>{t}</a>)}</nav>{documentosLegales.map(([k,t])=><section key={k} id={k}><h2 className="text-xl font-bold mb-4">{t}</h2><p className="whitespace-pre-line leading-relaxed">{datos[k]}</p></section>)}<section id="derechos"><h2 className="text-xl font-bold">Solicitudes sobre tus datos</h2><p className="my-3">Para acceso, corrección, retiro de autorización o eliminación, describe tu solicitud al responsable. No adjuntes contraseñas ni documentos sensibles sin que se verifique su necesidad. Los datos sujetos a conservación legal no se borran automáticamente.</p><a className="underline" href={`mailto:${datos.correo}?subject=Solicitud%20sobre%20mis%20datos%20personales`}>Contactar al responsable</a></section></>}
 </main>
}
