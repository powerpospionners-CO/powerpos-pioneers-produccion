'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, RefreshCw, Boxes, Wallet, ShoppingBag, CalendarClock, ShieldCheck } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { verModuloPanel } from '@/lib/permisosPanel';
import { moneda } from '@/lib/formato';
import EstadoImpresion from '@/components/EstadoImpresion';

type Fuente = { datos?: any; error?: string; fecha?: string };
export default function InicioOperativo() {
  const u = useAuthStore(s => s.usuario);
  const [guardadas, setFuentes] = useState<Record<string, Fuente>>({});
  const [scopeDatos, setScopeDatos] = useState('');
  const scope = `${u?.id}:${u?.empresaId}:${u?.sucursalId}`;
  const fuentes = scopeDatos === scope ? guardadas : {};
  const [ocupado, setOcupado] = useState(false);
  const peticion = useRef(0);
  const permitido = ['ADMIN_EMPRESA', 'GERENTE'].includes(u?.rol || '');
  const cargar = useCallback(async () => {
    if (!u || !permitido) return;
    const numero = ++peticion.current;
    setScopeDatos(scope);
    setOcupado(true);
    const consultar: [string, string][] = [];
    if (verModuloPanel(u, 'productos')) consultar.push(['productos', '/productos'], ['lotes', '/productos/lotes/por-vencer?dias=15']);
    if (verModuloPanel(u, 'financiero')) consultar.push(['creditos', '/financiero/creditos/resumen'], ['finanzas', '/financiero/estados']);
    if (verModuloPanel(u, 'pos') && u.rol === 'ADMIN_EMPRESA') consultar.push(['tienda', '/tienda-admin/resumen']);
    await Promise.allSettled(consultar.map(async ([clave, ruta]) => {
      try {
        const { data } = await api.get(ruta, { timeout: 30000 });
        if (numero === peticion.current) setFuentes(f => ({ ...f, [clave]: { datos: data, fecha: new Date().toLocaleTimeString('es-CO') } }));
      } catch {
        // Una consulta fallida nunca se presenta como saldo cero ni sustituye el dato previo.
        if (numero === peticion.current) setFuentes(f => ({ ...f, [clave]: { ...f[clave], error: 'No se pudo actualizar. Abre el módulo para revisar.' } }));
      }
    }));
    if (numero === peticion.current) setOcupado(false);
  }, [u, permitido, scope]);
  useEffect(() => { setFuentes({}); void cargar(); return () => { peticion.current++; }; }, [cargar]);
  const productos = Array.isArray(fuentes.productos?.datos) ? fuentes.productos.datos : null;
  const creditos = fuentes.creditos?.datos;
  const lotes = Array.isArray(fuentes.lotes?.datos) ? fuentes.lotes.datos : null;
  const balance = fuentes.finanzas?.datos?.balance;
  const tarjetas = [
    { clave: 'productos', modulo: 'productos', icono: Boxes, titulo: 'Productos por reponer', valor: productos ? String(productos.filter(p => p.controlaStock && Number(p.stockActual) <= Number(p.stockMinimo)).length) : '—', detalle: 'Existencias en el mínimo o por debajo.', ruta: '/productos' },
    { clave: 'lotes', modulo: 'productos', icono: CalendarClock, titulo: 'Lotes para revisar', valor: lotes ? String(lotes.length) : '—', detalle: 'Vencidos o con fecha de vencimiento en los próximos 15 días. Los lotes son informativos.', ruta: '/productos' },
    { clave: 'creditos', modulo: 'financiero', icono: Wallet, titulo: 'Créditos vencidos', valor: creditos?.saldoVencido != null ? moneda(Number(creditos.saldoVencido)) : '—', detalle: `${creditos?.vencidos ?? '—'} créditos vencidos. Resumen de toda la cartera pendiente de esta empresa.`, ruta: '/creditos' },
    { clave: 'finanzas', modulo: 'financiero', icono: Wallet, titulo: 'Efectivo y cuenta registrados', valor: balance && balance.efectivo != null && Number.isFinite(Number(balance.efectivo)) ? moneda(Number(balance.efectivo)) : '—', detalle: balance?.completo === false ? 'Hay datos por revisar. Abre Finanzas para ver las observaciones.' : 'Saldo del balance al corte consultado; no es el total de ventas.', ruta: '/financiero' },
    { clave: 'tienda', modulo: 'pos', icono: ShoppingBag, titulo: 'Pedidos web por revisar', valor: fuentes.tienda?.datos ? String(fuentes.tienda.datos.pendientes ?? '—') : '—', detalle: 'Solicitudes de la tienda pendientes de atención.', ruta: '/domicilios' },
  ].filter(t => verModuloPanel(u, t.modulo) && (t.clave !== 'tienda' || u?.rol === 'ADMIN_EMPRESA'));
  return <AuthGuard><div className="min-h-screen bg-gray-950 text-white"><Navbar /><main className="mx-auto max-w-7xl space-y-6 p-5 sm:p-8">{!permitido ? <p>No tienes acceso a este panel.</p> : <>
    <div className="pp-page-heading"><div><p className="pp-eyebrow">TU NEGOCIO, AL DÍA</p><h1 className="text-3xl font-bold">Lo que necesita tu atención</h1><p className="mt-2 text-sm text-gray-400">Accede a los registros originales de esta sede. Aquí no se crean movimientos ni se suman saldos de módulos diferentes.</p></div><button className="pp-button" disabled={ocupado} onClick={() => void cargar()}><RefreshCw size={16} />{ocupado ? 'Actualizando…' : 'Actualizar pendientes'}</button></div>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{tarjetas.map(t => <Link prefetch={false} href={t.ruta} key={t.clave} className="rounded-2xl border border-gray-700 bg-gray-900 p-5 no-underline transition hover:border-orange-500"><div className="flex items-center justify-between text-orange-400"><t.icono size={23} /><ArrowUpRight size={18} /></div><h2 className="mt-4 text-sm text-gray-300">{t.titulo}</h2><p className="my-2 text-3xl font-bold">{t.valor}</p><p className="text-xs text-gray-400">{t.detalle}</p>{fuentes[t.clave]?.error ? <p className="mt-3 text-xs text-amber-300" role="alert">{fuentes[t.clave].error}</p> : <small className="mt-3 block text-gray-500">{fuentes[t.clave]?.fecha ? `Consultado ${fuentes[t.clave].fecha}` : 'Esperando consulta'}</small>}</Link>)}</div>
    <section className="rounded-2xl border border-gray-700 p-5"><h2 className="text-lg font-bold">Accesos para cerrar pendientes</h2><div className="pp-actions mt-4">{verModuloPanel(u, 'dashboard') && <Link href="/dueno" className="pp-button">Resumen del negocio</Link>}{verModuloPanel(u, 'financiero') && <Link href="/financiero" className="pp-button">Conciliación y finanzas</Link>}{verModuloPanel(u, 'inventario') && <Link href="/inventario" className="pp-button">Revisar inventario</Link>}{u?.rol === 'ADMIN_EMPRESA' && verModuloPanel(u, 'financiero') && <Link href="/personal" className="pp-button"><CalendarClock size={16} />Personal y pagos</Link>}<Link href="/seguridad" className="pp-button"><ShieldCheck size={16} />Seguridad de mi cuenta</Link></div></section>
    {verModuloPanel(u, 'pos') && <EstadoImpresion />}
  </>}</main></div></AuthGuard>;
}
