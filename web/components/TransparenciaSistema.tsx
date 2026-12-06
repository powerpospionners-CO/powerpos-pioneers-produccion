'use client';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import DialogoSistema from './DialogoSistema';
export default function TransparenciaSistema(){
 const pathname=usePathname(),[abierto,setAbierto]=useState(false);
 // Las tiendas muestran sus propios documentos y opciones; no mezclamos vendedores con el operador.
 if(pathname === '/' || pathname.startsWith('/tienda'))return null;
 return <><footer className="pp-transparency"><span>PowerPOS</span><nav aria-label="Privacidad y condiciones"><a href="/legal#privacidad">Privacidad</a><a href="/legal#terminos">Condiciones</a><a href="/legal#reembolsos">Reembolsos</a><a href="/legal#derechos">Mis datos</a><button type="button" onClick={()=>setAbierto(true)}>Cookies y almacenamiento</button></nav></footer>{abierto&&<DialogoSistema titulo="Cookies y almacenamiento" onCancelar={()=>setAbierto(false)}><p>El panel utiliza almacenamiento necesario para tu sesión, seguridad y preferencias de trabajo. No carga Google Analytics ni Meta Pixel. Las tiendas administran su consentimiento de medición por separado.</p><a href="/legal#cookies" className="block underline mt-4">Leer política de cookies</a><button type="button" onClick={()=>setAbierto(false)} className="mt-4 rounded-xl border border-slate-600 px-4 py-2">Entendido</button></DialogoSistema>}</>
}
