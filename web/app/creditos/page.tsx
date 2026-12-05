"use client";
import { useCallback, useEffect, useState } from 'react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { useAuthStore } from '@/store/authStore';
import { exportarCsv } from '@/lib/csv';
import { estadoVencimiento } from '@/lib/carteraPresentacion';
import ConfigurarCupoCredito from '@/components/ConfigurarCupoCredito';
import ResumenCartera from '@/components/ResumenCartera';
type Cuenta = { pedidoId:number; correoCredito?:string; id:number; monto:string; saldo:string; vencimiento:string; pedido:{numero:string;observacion?:string;cliente?:{nombre:string;documento?:string}}; abonos:{id:number;monto:string;creadoEn:string;referencia:string}[] };
export default function Creditos(){
  const usuario=useAuthStore(s=>s.usuario);
  const [filtro, setFiltro] = useState('todos');
  const [cuentas,setCuentas]=useState<Cuenta[]>([]),[pagina,setPagina]=useState(0),[busqueda,setBusqueda]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const permitido=['ADMIN_EMPRESA','GERENTE'].includes(usuario?.rol||'');
  const cargar=useCallback(async()=>{setBusy(true);setError('');try{const r=await api.get('/financiero/creditos',{params:{pagina}});setCuentas(r.data);}catch(e:any){setCuentas([]);setError(String(e.response?.data?.message||'No se pudo consultar la cartera'));}finally{setBusy(false);}},[pagina]);
  useEffect(()=>{if(permitido)void cargar();},[permitido,cargar]);
  const hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date());
  const visibles=cuentas.filter(c=>`${c.pedido.cliente?.nombre} ${c.pedido.cliente?.documento||''} ${c.pedido.numero} ${c.pedido.observacion||''}`.toLowerCase().includes(busqueda.toLowerCase()) && (filtro==='todos'||estadoVencimiento(c.vencimiento,hoy)===filtro));
  return <AuthGuard><Navbar/><main className="mx-auto max-w-7xl space-y-5 p-4 text-gray-100 sm:p-8">{!permitido?<p>No tienes acceso a esta consulta.</p>:<>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-bold">Créditos de clientes</h1><p className="mt-2 text-gray-400">La misma cartera de ventas y Finanzas, sin crear otra cuenta.</p></div><button disabled={busy} onClick={()=>void cargar()} className="rounded-lg bg-orange-600 px-4 py-2 disabled:opacity-40">{busy?'Consultando…':'Actualizar'}</button></div>
    <p className="rounded-xl border border-gray-700 p-4">Saldo pendiente de esta página: <strong>{moneda(cuentas.reduce((n,c)=>n+Number(c.saldo),0))}</strong> · {cuentas.length} créditos. Los abonos se registran desde caja y actualizan este mismo saldo.</p>
    <label className="block">Buscar en esta página por cliente, venta o distribuidor<input className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-900 p-3" value={busqueda} onChange={e=>setBusqueda(e.target.value)}/></label>
    <div className="flex flex-wrap items-end justify-between gap-3"><label className="text-sm">Vencimiento<select className="ml-3 rounded-lg border border-gray-700 bg-gray-900 p-2" value={filtro} onChange={e=>setFiltro(e.target.value)}><option value="todos">Todos los pendientes</option><option value="vencido">Vencidos</option><option value="hoy">Vencen hoy</option><option value="proximo">Próximos 7 días</option><option value="vigente">Más de 7 días</option></select></label><button className="pp-button" disabled={busy||!visibles.length} onClick={()=>exportarCsv(`cartera-pagina-${pagina+1}-${hoy}.csv`,['Cliente','Documento','Venta','Vencimiento','Valor de venta','Saldo pendiente','Estado'],visibles.map(c=>[c.pedido.cliente?.nombre||'',c.pedido.cliente?.documento||'',c.pedido.numero,c.vencimiento.slice(0,10),Number(c.monto),Number(c.saldo),estadoVencimiento(c.vencimiento,hoy)]))}>Descargar estado de cuenta filtrado</button></div>
    <p className="text-xs text-gray-400">El archivo incluye solo los créditos de esta página que coinciden con los filtros. Los créditos saldados y los de otras páginas no se incluyen.</p>
    <ConfigurarCupoCredito />
    <ResumenCartera />
    {error&&<p role="alert" className="text-red-300">{error}</p>}
    {!busy&&!error&&!visibles.length&&<p>No hay créditos pendientes para esta consulta.</p>}
    <div className="grid gap-4 lg:grid-cols-2">{visibles.map(c=><article key={c.id} className="space-y-2 rounded-xl border border-gray-700 bg-gray-900 p-5"><h2 className="text-lg font-semibold">{c.pedido.cliente?.nombre||'Cliente por revisar'}</h2><p>Venta {c.pedido.numero}</p>{c.pedido.observacion&&<p className="break-words text-sm text-gray-400">{c.pedido.observacion}</p>}<p>Total de la venta: {moneda(Number(c.monto))}</p><p className="text-xl font-bold text-orange-300">Saldo: {moneda(Number(c.saldo))}</p><p className={c.vencimiento.slice(0,10)<hoy?'text-red-300':'text-gray-300'}>Vence: {c.vencimiento.slice(0,10)} · {c.vencimiento.slice(0,10)<hoy?'Vencido':'Vigente'}</p><p className="text-sm text-gray-400">Aviso por correo: {({ENVIADO:'Enviado al servidor de correo',PENDIENTE:'Pendiente de envío',ENVIANDO:'Enviando o por confirmar',REVISAR:'No confirmado: revisar correo y configuración',SIN_CORREO:'El cliente no tiene correo válido',SIN_AVISO:'Sin aviso registrado'} as Record<string,string>)[c.correoCredito||'SIN_AVISO']}</p>{['SIN_CORREO','REVISAR'].includes(c.correoCredito||'')&&<div className="text-sm"><p>Actualiza el correo del cliente antes de reintentar. Si el servidor aceptó el aviso sin confirmarlo, el cliente podría recibirlo de nuevo. Esta acción no modifica el crédito.</p><button disabled={busy} className="mt-2 rounded border border-orange-500 px-3 py-2 disabled:opacity-40" onClick={async()=>{setBusy(true);setError('');try{await api.post(`/financiero/creditos/${c.pedidoId}/reintentar-correo`);await cargar();}catch(e:any){setError(String(e.response?.data?.message||'No se pudo programar el aviso'));}finally{setBusy(false);}}}>Reintentar aviso de crédito</button></div>}<details><summary className="cursor-pointer text-orange-300">Abonos registrados ({c.abonos.length})</summary>{c.abonos.length?c.abonos.map(a=><p className="mt-2 text-sm" key={a.id}>{moneda(Number(a.monto))} · {a.referencia}</p>):<p className="mt-2 text-sm text-gray-400">Sin abonos.</p>}</details></article>)}</div>
    <div className="flex items-center gap-4"><button disabled={busy||pagina===0} onClick={()=>setPagina(p=>p-1)} className="rounded-lg border border-gray-700 p-2 disabled:opacity-40">Anterior</button><span>Página {pagina+1} · hasta 200 créditos por página</span><button disabled={busy||cuentas.length<200} onClick={()=>setPagina(p=>p+1)} className="rounded-lg border border-gray-700 p-2 disabled:opacity-40">Siguiente</button></div>
  </>}</main></AuthGuard>;
}
