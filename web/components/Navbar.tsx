'use client';
import AceptacionPlataforma from './legal/AceptacionPlataforma';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { ShoppingCart, LayoutDashboard, Package, Boxes, Users, DollarSign, BarChart3, Settings, UtensilsCrossed, BookOpen, Wallet, Truck, CalendarDays, Gift, CalendarClock, Clock, ClipboardList, ChefHat } from 'lucide-react';
import { useTema } from '@/components/ThemeProvider';
import { irALoginGenerico } from '@/lib/navegacion';
import { esPerfilMesero } from '@/lib/mesero';
import BannerSoporte from '@/components/soporte/BannerSoporte';
import NavegacionPanel from '@/components/NavegacionPanel';
import { salirDeSoporte } from '@/lib/soporte';

const ITEMS = [
  { href: '/inicio', label: 'Inicio', icon: LayoutDashboard },
  { href: '/pos', label: 'POS', icon: ShoppingCart },
  { href: '/mesas', label: 'Mesas', icon: UtensilsCrossed },
  { href: '/domicilios', label: 'Domicilios', icon: ShoppingCart },
  { href: '/reservas', label: 'Reservas', icon: CalendarDays },
  { href: '/tarjetas-regalo', label: 'Tarjetas de regalo', icon: Gift },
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
  { href: '/conteo-inventario', label: 'Contar inventario', icon: ClipboardList },
  { href: '/recetas', label: 'Recetas', icon: ChefHat },
  { href: '/costos', label: 'Costos', icon: BarChart3 },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/personal', label: 'Personal y pagos', icon: Users },
  { href: '/horarios', label: 'Horarios', icon: CalendarClock },
  { href: '/marcar', label: 'Marcar entrada', icon: Clock },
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
  '/tarjetas-regalo': 'pos',
  '/marcar': 'pos',
  '/horarios': 'pos',
  '/conteo-inventario': 'inventario',
  '/recetas': 'cocina',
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
    if (esMesero) return item.href === '/mesas' || item.href === '/marcar';
    if (item.href === '/inicio') return esAdminOGerente;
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
    if (item.href === '/marcar') return ['ADMIN_EMPRESA','GERENTE','CAJERO'].includes(usuario?.rol || '');
    if (item.href === '/horarios') return esAdminOGerente;
    if (item.href === '/conteo-inventario' && usuario?.rol === 'CAJERO') return true;
    if (item.href === '/recetas' && !esRestaurante) return false;
    if (item.href === '/tarjetas-regalo') return ['ADMIN_EMPRESA','GERENTE','CAJERO'].includes(usuario?.rol || '');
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

  return <><BannerSoporte /><AceptacionPlataforma rol={usuario?.rol || ''} soporte={!!(usuario as any)?.soporte} salir={handleLogout} /><NavegacionPanel items={itemsVisibles} pathname={pathname} empresa={usuario?.empresa || 'PowerPOS'} logo={logoEmpresa} nombre={usuario?.nombre || 'Mi cuenta'} rol={usuario?.rol || ''} claro={tema === 'claro'} cambiarTema={cambiarTema} salir={handleLogout} pendientes={pendientesWeb} reservas={reservasWeb.pendientes} /></>;
}
