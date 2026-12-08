'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import FotoPerfil, { useFotoPerfil } from './FotoPerfil';
import DialogoSistema from './DialogoSistema';
import type { LucideIcon } from 'lucide-react';
import { Menu, X, ChevronDown, ChevronRight, ShoppingBag, Boxes, Users, Store, Wallet, ContactRound, Settings2, HelpCircle, ShieldCheck, Sun, Moon, LogOut, ArrowUpRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';

type Item = { href: string; label: string; icon: LucideIcon };
const GRUPOS = [
  { nombre: 'Inicio', icon: ShoppingBag, rutas: ['/inicio'] },
  { nombre: 'Ventas', icon: ShoppingBag, rutas: ['/pos', '/mesas', '/domicilios', '/reservas', '/tarjetas-regalo', '/caja', '/caja/recaudo', '/consumo-empleados', '/distribuidor'] },
  { nombre: 'Inventario', icon: Boxes, rutas: ['/productos', '/codigos-barras', '/inventario', '/conteo-inventario', '/recetas', '/costos', '/compras'] },
  { nombre: 'Clientes', icon: Users, rutas: ['/clientes', '/fidelizacion', '/distribuidores'] },
  { nombre: 'Mi tienda', icon: Store, rutas: ['/mi-tienda', '/catalogo'] },
  { nombre: 'Finanzas', icon: Wallet, rutas: ['/financiero', '/creditos', '/contabilidad', '/gastos', '/administracion'] },
  { nombre: 'Personal', icon: ContactRound, rutas: ['/personal', '/horarios', '/marcar'] },
  { nombre: 'Gestión', icon: Settings2, rutas: ['/dueno', '/dashboard', '/reportes', '/estadisticas', '/auditoria', '/configuracion', '/suscripcion', '/superadmin'] },
];
const ROLES: Record<string, string> = { ADMIN_EMPRESA: 'Administrador', SUPERADMIN: 'Superadministrador', GERENTE: 'Gerente', CAJERO: 'Caja', DISTRIBUIDOR: 'Distribuidor', DOMICILIARIO: 'Domiciliario' };

export default function NavegacionPanel({ items, pathname, empresa, logo, nombre, rol, claro, cambiarTema, salir, pendientes, reservas }: {
  items: Item[]; pathname: string; empresa: string; logo: string | null; nombre: string; rol: string; claro: boolean;
  cambiarTema: () => void; salir: () => void; pendientes: number; reservas: number;
}) {
  const movil = useRef<HTMLDialogElement>(null);
  const { foto } = useFotoPerfil();
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const [compacto, setCompacto] = useState(false);
  const [preferenciaLista, setPreferenciaLista] = useState(false);
  useEffect(() => { try { setCompacto(localStorage.getItem('powerpos:menu-compacto') === 'si'); } catch { /* Preferencia opcional; no afecta operaciones. */ } setPreferenciaLista(true); }, []);
  useEffect(() => { document.documentElement.dataset.powerposMenu = compacto ? 'compacto' : 'amplio'; return () => { delete document.documentElement.dataset.powerposMenu; }; }, [compacto]);
  useEffect(() => { if (preferenciaLista) { try { localStorage.setItem('powerpos:menu-compacto', compacto ? 'si' : 'no'); } catch { /* Preferencia no esencial. */ } } }, [compacto, preferenciaLista]);
  const disparador = useRef<HTMLButtonElement>(null);
  const cerrar = () => movil.current?.close();
  const mostrarActual = () => document.querySelectorAll<HTMLElement>('.pp-shell-nav').forEach(nav => {
    const activo = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (activo) nav.scrollTop += activo.getBoundingClientRect().top - nav.getBoundingClientRect().top - nav.clientHeight / 2;
  });
  useEffect(() => { movil.current?.close(); }, [pathname]);
  useEffect(() => { const id = requestAnimationFrame(mostrarActual); return () => cancelAnimationFrame(id); }, [pathname, items.length]);
  useEffect(() => {
    const ancho = window.matchMedia('(min-width: 1100px)');
    const ajustar = () => { if (ancho.matches) movil.current?.close(); };
    ancho.addEventListener('change', ajustar);
    return () => ancho.removeEventListener('change', ajustar);
  }, []);
  const actual = [...items].sort((a, b) => b.href.length - a.href.length).find(i => pathname === i.href || pathname.startsWith(i.href + '/'));
  const grupoActual = GRUPOS.find(g => g.rutas.includes(actual?.href || ''));
  const titulo = actual?.label || (pathname.startsWith('/seguridad') ? 'Seguridad de mi cuenta' : pathname.startsWith('/ayuda') ? 'Centro de ayuda' : 'Mi espacio');
  const iniciales = nombre.split(/\s+/).filter(Boolean).slice(0, 2).map(n => n[0]).join('');
  const avatar = foto ? <img src={foto} alt="" className="h-full w-full rounded-[inherit] object-cover"/> : iniciales || 'P';
  const marca = <div className="pp-shell-brand"><img src="/marca/logo-powerpos.png" alt="" /><div><strong>Power<span>POS</span></strong><small>TU NEGOCIO, CONECTADO</small></div></div>;
  const enlace = (item: Item) => {
    const Icono = item.icon;
    const activo = item.href === actual?.href;
    const cuenta = item.href === '/domicilios' ? pendientes : item.href === '/reservas' ? reservas : 0;
    return <Link key={item.href} href={item.href} replace prefetch={false} onClick={cerrar} aria-current={activo ? 'page' : undefined} className={`pp-shell-link${activo ? ' is-active' : ''}`}><Icono size={17} aria-hidden="true" /><span>{item.label === 'Config' ? 'Configuración' : item.label === 'Suscripcion' ? 'Suscripción' : item.label}</span>{cuenta > 0 && <b className="pp-shell-count">{cuenta}</b>}</Link>;
  };
  const contenido = (esMovil: boolean) => <>
    <div className="pp-shell-brand-row">{marca}{esMovil && <button type="button" className="pp-shell-icon" onClick={cerrar} aria-label="Cerrar menú"><X size={20} /></button>}</div>
    <div className="pp-shell-workspace"><span className="pp-shell-dot" /><span>{ROLES[rol] || 'Mi espacio'}<small>Espacio de trabajo</small></span></div>
    <nav className="pp-shell-nav" aria-label={esMovil ? 'Menú principal móvil' : 'Menú principal'}>
      <p className="pp-shell-eyebrow">EXPLORA TU NEGOCIO</p>
      {items.length <= 4 ? items.map(enlace) : GRUPOS.map(g => {
        const visibles = items.filter(i => g.rutas.includes(i.href));
        if (!visibles.length) return null;
        if (visibles.length === 1) return enlace(visibles[0]);
        const Icono = g.icon;
        return <details key={`${pathname}:${g.nombre}`} open={g === grupoActual || undefined} className="pp-shell-group"><summary aria-label={g.nombre} title={g.nombre}><Icono size={19} aria-hidden="true" /><span>{g.nombre}</span><ChevronDown size={15} className="pp-shell-chevron" aria-hidden="true" /></summary><div className="pp-shell-children">{visibles.map(enlace)}</div></details>;
      })}
    </nav>
    <div className="pp-shell-bottom"><Link href="/ayuda" prefetch={false} onClick={cerrar} className="pp-shell-help"><HelpCircle size={19} /><span>¿Necesitas ayuda?<small>Encuentra respuestas aquí</small></span><ArrowUpRight size={15} /></Link><div className="pp-shell-profile"><button type="button" className="pp-shell-avatar overflow-hidden" aria-label="Cambiar mi foto de perfil" onClick={() => { cerrar(); setPerfilAbierto(true); }}>{avatar}</button><span><strong title={nombre}>{nombre}</strong><small>{ROLES[rol] || rol}</small></span><button type="button" className="pp-shell-icon" onClick={salir} aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut size={18} /></button></div></div>
  </>;
  return <>
    {perfilAbierto && <DialogoSistema titulo="Mi foto de perfil" onCancelar={() => setPerfilAbierto(false)}><FotoPerfil nombre={nombre}/></DialogoSistema>}
    <aside className="pp-shell-sidebar" onClickCapture={() => { if (compacto) setCompacto(false); }}>{contenido(false)}</aside>
    <dialog ref={movil} className="pp-shell-drawer" aria-label="Navegación de PowerPOS" onClose={() => disparador.current?.focus()} onClick={e => { if (e.target === e.currentTarget) { const r = e.currentTarget.getBoundingClientRect(); if (e.clientX > r.right || e.clientX < r.left) cerrar(); } }}>
      {contenido(true)}
    </dialog>
    <header className="pp-shell-topbar">
      <div className="pp-shell-topline"><button type="button" className="pp-shell-icon pp-shell-collapse" aria-label={compacto ? 'Expandir menú lateral' : 'Contraer menú lateral'} title={compacto ? 'Expandir menú lateral' : 'Contraer menú lateral'} onClick={() => setCompacto(v => !v)}>{compacto ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}</button><button ref={disparador} type="button" className="pp-shell-icon pp-shell-menu-button" aria-label="Abrir menú principal" aria-haspopup="dialog" onClick={() => { movil.current?.showModal(); mostrarActual(); }}><Menu size={22} /></button>
        <div className="pp-shell-company">{logo ? <img src={logo} alt="" /> : <span className="pp-shell-company-placeholder"><Store size={21} /></span>}<div><small>{rol === 'SUPERADMIN' ? 'ADMINISTRACIÓN DE LA PLATAFORMA' : 'TU EMPRESA'}</small><strong title={empresa}>{empresa}</strong></div></div>
        <div className="pp-shell-tools"><Link href="/seguridad" prefetch={false} className="pp-shell-icon" aria-label="Seguridad de mi cuenta" title="Seguridad de mi cuenta"><ShieldCheck size={19} /></Link><button type="button" className="pp-shell-icon" onClick={cambiarTema} aria-label={`Cambiar a tema ${claro ? 'oscuro' : 'claro'}`} title={`Cambiar a tema ${claro ? 'oscuro' : 'claro'}`}>{claro ? <Moon size={19} /> : <Sun size={19} />}</button><button type="button" className="pp-shell-avatar pp-shell-top-avatar overflow-hidden" title="Cambiar mi foto de perfil" aria-label="Mi foto de perfil" onClick={() => setPerfilAbierto(true)}>{avatar}</button></div>
      </div>
      <div className="pp-shell-context"><div>{grupoActual && <><span>{grupoActual.nombre}</span><ChevronRight size={13} aria-hidden="true" /></>}<strong>{titulo}</strong></div><span className="pp-shell-context-label">PowerPOS · Tu espacio de trabajo</span></div>
      {(pendientes > 0 || reservas > 0) && <div className="pp-shell-notices" role="status">{pendientes > 0 && <Link href="/domicilios" prefetch={false}>{pendientes} pedido{pendientes === 1 ? '' : 's'} web por revisar <ArrowUpRight size={14} /></Link>}{reservas > 0 && <Link href="/reservas" prefetch={false}>{reservas} reserva{reservas === 1 ? '' : 's'} por confirmar <ArrowUpRight size={14} /></Link>}</div>}
    </header>
  </>;
}
