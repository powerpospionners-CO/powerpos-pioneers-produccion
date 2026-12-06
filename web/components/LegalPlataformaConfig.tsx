'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { borradoresLegales, checklistLegal, documentosLegales } from '@/lib/legalPowerpos';
const inicial = {responsable:'',identificacion:'',direccion:'',correo:'',telefono:'',privacidad:'',terminos:'',reembolsos:'',cookies:'',revisado:false,publicado:false};
export default function LegalPlataformaConfig() {
 const [datos,setDatos]=useState(inicial),[busy,setBusy]=useState(false),[listo,setListo]=useState(false),[mensaje,setMensaje]=useState(''),[error,setError]=useState('');
 useEffect(()=>{api.get('/legal-plataforma/gestion').then(r=>{setDatos({...inicial,...r.data});setListo(true)}).catch(()=>setError('No se pudo consultar la configuración. Actualiza antes de guardar.'));},[]);
 const campo='mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 p-3';
 return <form className="rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-5" onSubmit={async e=>{e.preventDefault();if(!listo||busy)return;setBusy(true);setError('');setMensaje('');try{setDatos({...inicial,...(await api.patch('/legal-plataforma',datos)).data});setMensaje(datos.publicado?'Documentos publicados.':'Borrador guardado. Todavía no está publicado.')}catch(e:any){setError(e.response?.data?.message||'No se pudo guardar')}finally{setBusy(false)}}}>
 <div><p className="text-orange-300 text-xs tracking-widest">TRANSPARENCIA</p><h2 className="text-2xl font-bold mt-2">Privacidad y condiciones de PowerPOS</h2><p className="text-slate-300 mt-2">Puede figurar una persona natural. Estos documentos pertenecen al operador de PowerPOS; cada tienda gestiona sus propias políticas en Mi tienda. No sustituyen una revisión de las prácticas y condiciones reales.</p></div>
 <fieldset disabled={!listo||busy} className="space-y-5">
 <div className="grid gap-4 md:grid-cols-2">{([['responsable','Nombre completo o razón social del operador'],['identificacion','Identificación comercial o NIT del responsable'],['direccion','Dirección de atención'],['correo','Correo de privacidad y reclamaciones'],['telefono','Teléfono de atención']] as const).map(([k,t])=><label key={k}>{t}<input className={campo} type={k==='correo'?'email':'text'} value={datos[k]} maxLength={300} onChange={e=>setDatos({...datos,[k]:e.target.value,revisado:false,publicado:false})}/></label>)}</div>
 <p className="text-sm text-slate-300">Estos datos serán públicos al publicar. No uses identificaciones ni direcciones de otra persona. Si aún no están completos, guarda un borrador.</p>
 <button type="button" className="rounded-xl border border-slate-600 px-4 py-3" onClick={()=>setDatos({...datos,...Object.fromEntries(documentosLegales.filter(([k])=>!datos[k].trim()).map(([k])=>[k,borradoresLegales[k]])),revisado:false,publicado:false})}>Preparar textos base en campos vacíos</button>
 {documentosLegales.map(([k,t])=><details key={k} className="rounded-xl border border-slate-700 p-4"><summary className="cursor-pointer font-semibold">{t} {datos[k]?'· con contenido':'· pendiente'}</summary><label className="block mt-3"><span className="sr-only">{t}</span><textarea className={campo} rows={12} maxLength={16000} value={datos[k]} onChange={e=>setDatos({...datos,[k]:e.target.value,revisado:false,publicado:false})}/></label></details>)}
 <label className="flex gap-3"><input type="checkbox" checked={datos.revisado} onChange={e=>setDatos({...datos,revisado:e.target.checked,publicado:e.target.checked&&datos.publicado})}/>Revisé los textos y las prácticas reales, incluidos proveedores, conservación, precios y atención de solicitudes.</label>
 <label className="flex gap-3"><input type="checkbox" checked={datos.publicado} onChange={e=>setDatos({...datos,publicado:e.target.checked})}/>Publicar estos documentos y la identidad del operador</label>
 <div className="flex gap-3 flex-wrap"><button className="rounded-xl bg-orange-600 px-5 py-3 font-bold">{busy?'Guardando…':'Guardar configuración legal'}</button><a href="/legal" target="_blank" rel="noopener noreferrer" className="rounded-xl border border-slate-600 px-5 py-3">Ver página pública</a></div>
 </fieldset>
 {error&&<p role="alert" className="text-red-300">{error}</p>}{mensaje&&<p role="status" className="text-emerald-300">{mensaje}</p>}
 <details><summary className="cursor-pointer">Lista de revisión operativa</summary><ul className="list-disc pl-6 mt-4 space-y-2 text-sm text-slate-300">{checklistLegal.map(t=><li key={t}>{t}</li>)}</ul><p className="mt-3 text-sm text-amber-200">Esta lista no certifica cumplimiento jurídico ni reemplaza evidencias, contratos con proveedores o permisos de imágenes.</p></details>
 </form>
}
