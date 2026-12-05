'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { ShoppingCart, LayoutDashboard, Package, Boxes, Users, DollarSign, BarChart3, Settings, LogOut, UtensilsCrossed, Moon, Sun, BookOpen, Wallet, Truck, CalendarDays, ShieldCheck, HelpCircle } from 'lucide-react';
import { useTema } from '@/components/ThemeProvider';
import { irALoginGenerico } from '@/lib/navegacion';
import { esPerfilMesero } from '@/lib/mesero';
import BannerSoporte from '@/components/soporte/BannerSoporte';
import { salirDeSoporte } from '@/lib/soporte';

const ITEMS = [
  { href: '/pos', label: 'POS', icon: ShoppingCart },
  { href: '/mesas', label: 'Mesas', icon: UtensilsCrossed },
  { href: '/domicilios', label: 'Domicilios', icon: ShoppingCart },
  { href: '/reservas', label: 'Reservas', icon: CalendarDays },
  { href: '/mi-tienda', label: 'Mi tienda', icon: Settings },
  { href: '/catalogo', label: 'Catálogo', icon: BookOpen },
  { href: '/fidelizacion', label: 'Puntos', icon: Users },
  { href: '/dueno', label: 'Mi negocio', icon: BarChart3 },
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/caja', label: 'Cajas', icon: Wallet },
  { href: '/caja/recaudo', label: 'Recaudo semanal', icon: Wallet },
  { href: '/productos', label: 'Productos', icon: Package },
  { href: '/codigos-barras', label: 'Productos · Códigos', icon: Package },
  { href: '/gastos', label: 'Registrar gasto', icon: DollarSign },
  { href: '/auditoria', label: 'Auditoría', icon: BookOpen },
  { href: '/inventario', label: 'Inventario', icon: Boxes },
  { href: '/costos', label: 'Costos', icon: BarChart3 },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/personal', label: 'Personal y pagos', icon: Users },
  { href: '/financiero', label: 'Financiero', icon: DollarSign },
  { href: '/creditos', label: 'Créditos', icon: Wallet },
  { href: '/contabilidad', label: 'Contabilidad', icon: BookOpen },
  { href: '/compras', label: 'Compras', icon: ShoppingCart },
  { href: '/administracion', label: 'Administración', icon: Wallet },
  { href: '/reportes', label: 'Reportes', icon: BarChart3 },
  { href: '/estadisticas', label: 'Estadísticas', icon: BarChart3 },
  { href: '/distribuidores', label: 'Distribuidores', icon: Truck },
  { href: '/configuracion', label: 'Config', icon: Settings },
  { href: '/suscripcion', label: 'Suscripcion', icon: Wallet },
  { href: '/distribuidor', label: 'Mis pedidos', icon: Truck },
];

const MODULOS_POR_PLAN: Record<string, string[]> = {
  BASICO: ['pos', 'productos'],
  MEDIUM: ['pos', 'dashboard', 'productos', 'inventario', 'clientes', 'cocina', 'configuracion'],
  PREMIUM: ['pos', 'dashboard', 'productos', 'inventario', 'clientes', 'financiero', 'reportes', 'cocina', 'configuracion'],
};

const MODULO_POR_RUTA: Record<string, string> = {
  '/pos': 'pos',
  '/domicilios': 'pos',
  '/reservas': 'pos',
  '/caja': 'pos',
  '/caja/recaudo': 'pos',
  '/dashboard': 'dashboard',
  '/dueno': 'dashboard',
  '/productos': 'productos',
  '/inventario': 'inventario',
  '/costos': 'inventario',
  '/clientes': 'clientes',
  '/personal': 'financiero',
  '/financiero': 'financiero',
  '/creditos': 'financiero',
  '/contabilidad': 'financiero',
  '/compras': 'financiero',
  '/administracion': 'financiero',
  '/reportes': 'reportes',
  '/estadisticas': 'reportes',
  '/configuracion': 'configuracion',
};

export default function Navbar() {
  const router = useRouter();
  useEffect(() => { document.documentElement.dataset.powerposPanel = 'true'; return () => { delete document.documentElement.dataset.powerposPanel; }; }, []);
  const pathname = usePathname();
  const { usuario, logout, setTipoNegocio } = useAuthStore();
  const { tema, cambiarTema } = useTema();
  const [pendientesWeb, setPendientesWeb] = useState(0);
  const [reservasWeb, setReservasWeb] = useState({ habilitadas: false, pendientes: 0 });
  const [logoEmpresa, setLogoEmpresa] = useState<string | null>(null);
  const [recaudoEfectivoHabilitado, setRecaudoEfectivoHabilitado] = useState(false);
  const [distribuidoresHabilitado, setDistribuidoresHabilitado] = useState(false);
  const [accesoBarras, setAccesoBarras] = useState(false);
  const [accesoGastos, setAccesoGastos] = useState(false);
  useEffect(() => {
    setAccesoGastos(false);
    if (usuario?.rol !== 'CAJERO') return;
    let activo = true;
    api.get('/acceso-gastos/estado').then(r => { if (activo) setAccesoGastos(r.data.habilitado); }).catch(() => undefined);
    return () => { activo = false; };
  }, [usuario?.id, usuario?.rol]);
  useEffect(() => { if (usuario?.id) api.post('/actividad/vista', { ruta: pathname }).catch(() => undefined); }, [pathname, usuario?.id]);
  useEffect(() => {
    setAccesoBarras(false);
    if (usuario?.rol !== 'CAJERO') return;
    let activo = true;
    api.get('/acceso-barras/estado').then(r => { if (activo) setAccesoBarras(r.data.habilitado); }).catch(() => undefined);
    return () => { activo = false; };
  }, [usuario?.id, usuario?.rol]);
  useEffect(() => {
    if (!usuario?.empresaId) return;
    api.get('/empresa').then((respuesta) => {
      if (respuesta.data?.tipoNegocio && respuesta.data.tipoNegocio !== usuario.tipoNegocio) setTipoNegocio(respuesta.data.tipoNegocio);
      setLogoEmpresa(respuesta.data?.logo || null);
      setRecaudoEfectivoHabilitado(!!respuesta.data?.recaudoEfectivoHabilitado);
      setDistribuidoresHabilitado(!!respuesta.data?.distribuidoresHabilitado);
    }).catch(() => undefined);
  }, [usuario?.empresaId, usuario?.tipoNegocio, setTipoNegocio]);
  useEffect(() => {
    if (!['CAJERO','ADMIN_EMPRESA','GERENTE'].includes(usuario?.rol || '') || esPerfilMesero(usuario)) return;
    let activo = true;
    const cargar = () => api.get('/tienda-admin/resumen').then(r=>{if(activo){setPendientesWeb(r.data.pendientes);setReservasWeb({habilitadas:!!r.data.reservasHabilitadas,pendientes:Number(r.data.reservas)||0});}}).catch(()=>{});
    void cargar(); const timer = setInterval(cargar,5000);
    return () => { activo=false; clearInterval(timer); };
  },[usuario?.rol,usuario?.empresaId]);
  const esAdminOGerente = usuario?.rol === 'ADMIN_EMPRESA' || usuario?.rol === 'GERENTE';
  const esRestaurante = !usuario?.tipoNegocio || usuario.tipoNegocio === 'RESTAURANTE';
  // Perfil mesero: un cajero que solo toma pedidos en las mesas.
  const esMesero = esPerfilMesero(usuario);
  const itemsVisibles = usuario?.rol === 'SUPERADMIN'
    ? [{ href: '/superadmin', label: 'Panel superadmin', icon: LayoutDashboard }]
    : ITEMS.filter((item) => {
    if (esMesero) return item.href === '/mesas';
    if (item.href === '/mesas') return esRestaurante && ['ADMIN_EMPRESA','GERENTE','CAJERO'].includes(usuario?.rol || '');
    if (item.href === '/auditoria') return usuario?.rol === 'ADMIN_EMPRESA';
    if (item.href === '/costos' && !esAdminOGerente) return false;
    if (item.href === '/dueno' && !esAdminOGerente) return false;
    if (item.href === '/contabilidad' && !esAdminOGerente) return false;
    if (item.href === '/codigos-barras') return usuario?.rol === 'CAJERO' && accesoBarras;
    if (item.href === '/gastos') return usuario?.rol === 'CAJERO' && accesoGastos;
    const individual = usuario?.permisosUsuario?.[MODULO_POR_RUTA[item.href] || item.href.slice(1)];
    if (individual === false || (typeof individual === 'object' && individual.ver !== true)) return false;
    if (item.href === '/administracion' && (!esAdminOGerente || usuario?.permisos?.administracion !== true)) return false;
    if (item.href === '/creditos' && !esAdminOGerente) return false;
    if (item.href === '/compras' && !esAdminOGerente) return false;
    if (item.href === '/caja/recaudo') return esAdminOGerente && recaudoEfectivoHabilitado;
    if (item.href === '/distribuidores') return esAdminOGerente && distribuidoresHabilitado;
    if (item.href === '/catalogo') return usuario?.rol === 'ADMIN_EMPRESA' && !!usuario?.catalogoHabilitado;
    if (['/mi-tienda','/fidelizacion'].includes(item.href)) return usuario?.rol === 'ADMIN_EMPRESA';
    if (item.href === '/domicilios') return ['ADMIN_EMPRESA','GERENTE','CAJERO','DOMICILIARIO'].includes(usuario?.rol || '');
    if (item.href === '/reservas') return reservasWeb.habilitadas && ['ADMIN_EMPRESA','GERENTE','CAJERO'].includes(usuario?.rol || '');
    if (item.href === '/personal' && usuario?.rol !== 'ADMIN_EMPRESA') return false;
    if (item.href === '/suscripcion') return usuario?.rol === 'ADMIN_EMPRESA';
    if (item.href === '/distribuidor') return usuario?.rol === 'DISTRIBUIDOR' && distribuidoresHabilitado;
    if (usuario?.rol === 'DOMICILIARIO') return item.href === '/domicilios';
    if (usuario?.rol === 'CAJERO') return item.href === '/pos';
    if (usuario?.rol === 'DISTRIBUIDOR') return item.href === '/distribuidor' && distribuidoresHabilitado;
    const modulo = MODULO_POR_RUTA[item.href];
    if (modulo && ['ADMIN_EMPRESA', 'GERENTE'].includes(usuario?.rol || '')) {
      const permiso = usuario?.permisos?.[modulo];
      return typeof permiso === 'boolean'
        ? permiso
        : (MODULOS_POR_PLAN[usuario?.plan || 'BASICO'] || MODULOS_POR_PLAN.BASICO).includes(modulo);
    }
    if (esAdminOGerente) return true;
    return usuario?.permisos?.[item.href.replace('/', '')] !== false;
  });
  if (esRestaurante && esAdminOGerente && usuario?.consumoEmpleadosHabilitado) {
    itemsVisibles.push({ href: '/consumo-empleados', label: 'Consumo staff', icon: UtensilsCrossed });
  }

  const handleLogout = async () => { if ((usuario as any)?.soporte) { salirDeSoporte(); return; } try { await api.post('/actividad/salir', {}, { timeout: 1500 }); } catch {} finally { logout(); irALoginGenerico(router); } };

  const grupos = [
    ['Ventas', ['/pos','/mesas','/domicilios','/reservas','/caja','/caja/recaudo','/consumo-empleados']],
    ['Inventario', ['/productos','/codigos-barras','/inventario','/costos','/compras']],
    ['Clientes y tienda', ['/clientes','/fidelizacion','/mi-tienda','/catalogo','/distribuidores','/distribuidor']],
    ['Finanzas', ['/financiero','/creditos','/contabilidad','/gastos','/administracion']],
    ['Personal', ['/personal']],
    ['Gestión', ['/dueno','/dashboard','/reportes','/estadisticas','/auditoria','/configuracion','/suscripcion','/superadmin']],
  ] as const;
  const enlace = (item: typeof itemsVisibles[number]) => {
    const activo = pathname === item.href || pathname.startsWith(item.href + '/');
    const Icon = item.icon;
    return <button type="button" key={item.href} aria-current={activo ? 'page' : undefined} onClick={e => { e.currentTarget.closest('details')?.removeAttribute('open'); router.replace(item.href); }} className={activo ? 'pp-nav-link pp-nav-link-active' : 'pp-nav-link'}><Icon size={17} aria-hidden="true" /><span>{item.label}</span>{item.href === '/domicilios' && pendientesWeb > 0 && <span className="pp-nav-count">{pendientesWeb}</span>}</button>;
  };
  return (
    <>
    <BannerSoporte />
    <header className="powerpos-header bg-gray-900 border-b border-gray-800">
      <div className="flex items-center justify-between gap-3 min-w-0 px-3 md:px-6 py-3">
        <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-shrink">
          <img src="/marca/logo-powerpos.png" alt="PowerPOS" className="w-7 h-7 md:w-8 md:h-8 object-contain flex-shrink-0" />
          <h1 className="text-lg md:text-xl font-bold text-white whitespace-nowrap hidden sm:block">Power<span className="text-orange-500">POS</span></h1>
          <span className="text-gray-600 hidden sm:inline">|</span>
          {logoEmpresa && (
            <img src={logoEmpresa} alt={usuario?.empresa || 'Empresa'} className="w-7 h-7 md:w-8 md:h-8 rounded-lg object-cover flex-shrink-0 bg-white/5 border border-gray-800" />
          )}
          <span className="text-gray-400 text-xs md:text-sm max-w-[160px] md:max-w-[240px] truncate block min-w-0">
            {usuario?.empresa || 'Empresa'}
          </span>
        </div>

        <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
          <button type="button" onClick={() => router.push('/ayuda')} title="Centro de ayuda" aria-label="Centro de ayuda" className={`rounded-lg border border-gray-700 p-2 hover:text-orange-500 ${pathname === '/ayuda' ? 'text-orange-500' : 'text-gray-300'}`}><HelpCircle size={17} /></button>
          <button type="button" onClick={() => router.push('/seguridad')} title="Seguridad de mi cuenta" aria-label="Seguridad de mi cuenta" className={`rounded-lg border border-gray-700 p-2 hover:text-orange-500 ${pathname === '/seguridad' ? 'text-orange-500' : 'text-gray-300'}`}><ShieldCheck size={17} /></button>
          <button type="button" onClick={cambiarTema} title={`Cambiar a tema ${tema === 'oscuro' ? 'claro' : 'oscuro'}`} aria-label={`Cambiar a tema ${tema === 'oscuro' ? 'claro' : 'oscuro'}`} className="rounded-lg border border-gray-700 p-2 text-gray-300 hover:text-orange-500">{tema === 'oscuro' ? <Sun size={17} /> : <Moon size={17} />}</button>
          <span className="text-gray-400 text-xs md:text-sm max-w-[120px] md:max-w-[180px] truncate hidden sm:block">
            {usuario?.nombre || 'Administrador'}
          </span>
          <button onClick={handleLogout} title="Cerrar sesión" className="text-gray-500 hover:text-white transition-colors flex-shrink-0">
            <LogOut size={18} />
          </button>
        </div>
      </div>

      <nav className="pp-navigation" aria-label="Navegación principal">
        {itemsVisibles.length <= 4 ? itemsVisibles.map(enlace) : grupos.map(([nombre, rutas]) => {
          const items = itemsVisibles.filter(i => (rutas as readonly string[]).includes(i.href));
          if (!items.length) return null;
          const actual = items.some(i => pathname === i.href || pathname.startsWith(i.href + '/'));
          return <details name="powerpos-navegacion" key={nombre} className="pp-nav-group"><summary className={actual ? 'pp-nav-summary pp-nav-link-active' : 'pp-nav-summary'}>{nombre}<span aria-hidden="true">⌄</span></summary><div className="pp-nav-menu">{items.map(enlace)}</div></details>;
        })}
      </nav>

      {pendientesWeb > 0 && (
        <div role="status" className="px-3 md:px-6 pb-3">
          <button onClick={() => router.replace('/domicilios')} className="block w-full text-left rounded-lg bg-teal-900 px-4 py-2 text-sm text-white hover:bg-teal-800 transition-colors">
            {pendientesWeb} pedido(s) web por revisar · Abrir Domicilios →
          </button>
        </div>
      )}
      {reservasWeb.pendientes > 0 && (
        <div role="status" className="px-3 md:px-6 pb-3">
          <button onClick={() => router.replace('/reservas')} className="block w-full text-left rounded-lg bg-indigo-900 px-4 py-2 text-sm text-white hover:bg-indigo-800 transition-colors">
            {reservasWeb.pendientes} reserva(s) por confirmar · Abrir Reservas →
          </button>
        </div>
      )}
    </header>
    </>
  );
}
