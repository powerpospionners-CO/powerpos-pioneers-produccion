'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, LayoutDashboard, Headphones, CreditCard, FileCheck2, Building2, CheckCircle2, Clock3, LogOut, Moon, Pencil, Plus, RefreshCw, Save, ShieldCheck, Sun, Trash2, Users, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useTema } from '@/components/ThemeProvider';
import { irALoginGenerico } from '@/lib/navegacion';
import { useNotificar } from '@/components/Notificaciones';
import PagosSuscripcion from '@/components/PagosSuscripcion';
import SoporteEmpresa from '@/components/soporte/SoporteEmpresa';
import ContactoSoporteConfig from '@/components/soporte/ContactoSoporteConfig';
import FotoPerfil, { useFotoPerfil } from '@/components/FotoPerfil';
import DialogoSistema from '@/components/DialogoSistema';
import LegalPlataformaConfig from '@/components/LegalPlataformaConfig';
import './superadmin.css';
import RestablecerDosPasosAdmin from '@/components/soporte/RestablecerDosPasosAdmin';

type AdministradorEmpresa = { id: number; nombre: string; email: string; activo: boolean; empresaId?: number; sucursalId?: number; pendienteActivacion?: boolean };
type SedeAdministrador = { id: number; nombre: string; activo: boolean; pendienteActivacion: boolean };

const MODULOS = [
  { id: 'pos', label: 'POS y caja' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'productos', label: 'Productos y recetas' },
  { id: 'inventario', label: 'Inventario' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'financiero', label: 'Financiero' },
  { id: 'reportes', label: 'Reportes' },
  { id: 'cocina', label: 'Cocina / KDS' },
  { id: 'configuracion', label: 'Configuracion' },
];

type Plan = 'BASICO' | 'MEDIUM' | 'PREMIUM';
type TipoNegocio = 'RESTAURANTE' | 'SUPERMERCADO' | 'TIENDA' | 'COMERCIO';
const TIPOS_NEGOCIO: { value: TipoNegocio; label: string }[] = [
  { value: 'RESTAURANTE', label: 'Restaurante o bar' },
  { value: 'SUPERMERCADO', label: 'Supermercado' },
  { value: 'TIENDA', label: 'Tienda' },
  { value: 'COMERCIO', label: 'Otro comercio o empresa' },
];

interface Empresa {
  aislamientoFisico?: boolean;
  id: number;
  nombre: string;
  nit: string;
  email: string;
  telefono?: string;
  direccion?: string;
  activo: boolean;
  plan: Plan;
  tipoNegocio: TipoNegocio;
  permisos: Record<string, boolean>;
  modoPreparacion: 'KDS' | 'COMANDAS';
  facturacionElectronicaHabilitada: boolean;
  consumoEmpleadosHabilitado: boolean;
  catalogoHabilitado: boolean;
  distribuidoresHabilitado: boolean;
  recaudoEfectivoHabilitado: boolean;
  suscripcionVenceEn: string | null;
  pagoExonerado: boolean;
  motivoExoneracion: string | null;
  soporteIncluidoHasta: string | null;
  soportePagadoHasta: string | null;
  _count: { usuarios: number; sucursales: number };
}

interface PreciosPlanes {
  soporteMensual: number;
  descuentoAnualMeses: number;
  planes: Array<{ plan: Plan; mensual: number; anual: number }>;
}

interface Resumen {
  empresas: number;
  empresasActivas: number;
  usuariosActivos: number;
}

interface RegistroAuditoria {
  id: number;
  accion: string;
  entidad: string;
  creadoEn: string;
  usuario?: { nombre: string; email: string };
  empresa?: { nombre: string };
}

const permisosPorPlan: Record<Plan, string[]> = {
  BASICO: ['pos', 'productos'],
  MEDIUM: ['pos', 'dashboard', 'productos', 'inventario', 'clientes', 'cocina', 'configuracion'],
  PREMIUM: MODULOS.map((modulo) => modulo.id),
};

export default function SuperadminPage() {
  const router = useRouter();
  const { usuario, logout, hydrated } = useAuthStore();
  const { tema, cambiarTema } = useTema();
  const [vista, setVista] = useState('empresas');
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todas');
  const [fotoAbierta, setFotoAbierta] = useState(false);
  const { foto } = useFotoPerfil();
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [auditoria, setAuditoria] = useState<RegistroAuditoria[]>([]);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [preciosPlanes, setPreciosPlanes] = useState<PreciosPlanes | null>(null);
  const [formPrecios, setFormPrecios] = useState({ inicialMensual: 29900, mediumMensual: 49900, premiumMensual: 89900, soporteMensual: 19900, descuentoAnualMeses: 1 });
  const [guardandoPrecios, setGuardandoPrecios] = useState(false);
  const [seleccionada, setSeleccionada] = useState<Empresa | null>(null);
  const [plan, setPlan] = useState<Plan>('BASICO');
  const [tipoNegocio, setTipoNegocio] = useState<TipoNegocio>('RESTAURANTE');
  const [permisos, setPermisos] = useState<Record<string, boolean>>({});
  const [modoPreparacion, setModoPreparacion] = useState<'KDS' | 'COMANDAS'>('KDS');
  const [facturacionHabilitada, setFacturacionHabilitada] = useState(false);
  const [consumoEmpleadosHabilitado, setConsumoEmpleadosHabilitado] = useState(false);
  const [catalogoHabilitado, setCatalogoHabilitado] = useState(false);
  const [distribuidoresHabilitado, setDistribuidoresHabilitado] = useState(false);
  const [recaudoEfectivoHabilitado, setRecaudoEfectivoHabilitado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [creando, setCreando] = useState(false);
  const [mostrarEditar, setMostrarEditar] = useState(false);
  const [editando, setEditando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [datosEdicion, setDatosEdicion] = useState({ nombre: '', nit: '', email: '', telefono: '', direccion: '' });
  const [planNuevo, setPlanNuevo] = useState<Plan>('BASICO');
  const [tipoNegocioNuevo, setTipoNegocioNuevo] = useState<TipoNegocio>('RESTAURANTE');
  const [administradores, setAdministradores] = useState<Array<{ nombre: string; email: string; password: string }>>([
    { nombre: '', email: '', password: '' },
  ]);
  const [nuevaEmpresa, setNuevaEmpresa] = useState({ nombre: '', nit: '', email: '', telefono: '', direccion: '' });

  const { aviso } = useNotificar();
  const [adminsEmpresa, setAdminsEmpresa] = useState<AdministradorEmpresa[]>([]);
  const [editandoAdminId, setEditandoAdminId] = useState<string | null>(null);
  const [formAdmin, setFormAdmin] = useState({ nombre: '', email: '', password: '', activo: true });
  const [guardandoAdmin, setGuardandoAdmin] = useState(false);
  const [sedesAdmin, setSedesAdmin] = useState<SedeAdministrador[]>([]);
  const [mostrarNuevoAdmin, setMostrarNuevoAdmin] = useState(false);
  const [nuevoAdmin, setNuevoAdmin] = useState({ nombre: '', email: '', password: '', sucursalId: '' });
  const [cargandoAdmins, setCargandoAdmins] = useState(false);
  const [errorAdmins, setErrorAdmins] = useState('');
  const [mostrarConexionSede, setMostrarConexionSede] = useState(false);
  const [conexionSede, setConexionSede] = useState({ sucursalId: '', base: '', usuario: '', password: '' });
  const solicitudAdmins = useRef(0);
  const [pagoExonerado, setPagoExonerado] = useState(false);
  const [motivoExoneracion, setMotivoExoneracion] = useState('');
  const [vencimiento, setVencimiento] = useState('');
  const [soporteIncluidoHasta, setSoporteIncluidoHasta] = useState('');
  const [soportePagadoHasta, setSoportePagadoHasta] = useState('');
  const [guardandoSuscripcion, setGuardandoSuscripcion] = useState(false);

  const cargarAdministradores = async (empresaId: number) => {
    const solicitud = ++solicitudAdmins.current;
    setCargandoAdmins(true); setErrorAdmins('');
    try {
      const [admins, sedes] = await Promise.all([api.get(`/superadmin/empresas/${empresaId}/administradores`), api.get(`/superadmin/empresas/${empresaId}/sedes-administradores`)]);
      if (solicitud !== solicitudAdmins.current) return;
      setAdminsEmpresa(admins.data); setSedesAdmin(sedes.data);
    } catch {
      if (solicitud === solicitudAdmins.current) setErrorAdmins('No se pudieron consultar los administradores y sus sedes.');
    } finally { if (solicitud === solicitudAdmins.current) setCargandoAdmins(false); }
  };

  const agregarAdminEmpresa = async (evento: React.FormEvent) => {
    evento.preventDefault();
    if (!seleccionada || guardandoAdmin) return;
    setGuardandoAdmin(true);
    try {
      const { data } = await api.post(`/superadmin/empresas/${seleccionada.id}/administradores`, { ...nuevoAdmin, sucursalId: Number(nuevoAdmin.sucursalId) });
      setMostrarNuevoAdmin(false);
      setNuevoAdmin({ nombre: '', email: '', password: '', sucursalId: '' });
      aviso(data.pendienteActivacion ? 'Administrador guardado. La sede está pendiente de activación para permitir el ingreso.' : 'Administrador agregado. Ya tiene su cuenta de acceso.', 'exito');
      await cargarAdministradores(seleccionada.id);
    } catch (e: any) { aviso(e?.response?.data?.message || 'No se pudo agregar el administrador.', 'error'); }
    finally { setGuardandoAdmin(false); }
  };

  const abrirEdicionAdmin = (admin: AdministradorEmpresa) => {
    setEditandoAdminId(`${admin.sucursalId || 0}:${admin.id}`);
    setFormAdmin({ nombre: admin.nombre, email: admin.email, password: '', activo: admin.activo });
  };

  const guardarAdministrador = async (admin: AdministradorEmpresa) => {
    setGuardandoAdmin(true);
    try {
      const cuerpo: Record<string, unknown> = { nombre: formAdmin.nombre, email: formAdmin.email, activo: formAdmin.activo, empresaId: admin.empresaId, sucursalId: admin.sucursalId };
      if (formAdmin.password) cuerpo.password = formAdmin.password;
      await api.patch(`/superadmin/administradores/${admin.id}`, cuerpo);
      setEditandoAdminId(null);
      aviso(formAdmin.password ? 'Administrador actualizado. La contraseña nueva ya quedó guardada.' : 'Administrador actualizado.', 'exito');
      if (seleccionada) await cargarAdministradores(seleccionada.id);
    } catch (e: any) {
      aviso(e?.response?.data?.message || 'No se pudo actualizar el administrador.', 'error');
    } finally {
      setGuardandoAdmin(false);
    }
  };

  const prepararSedes = async () => {
    if (!seleccionada) return;
    setGuardandoAdmin(true);
    try { await api.post(`/superadmin/empresas/${seleccionada.id}/preparar-sedes`); aviso('Las sedes pendientes quedaron preparadas.', 'exito'); await Promise.all([cargarDatos(), cargarAdministradores(seleccionada.id)]); }
    catch (e:any) { aviso(e?.response?.data?.message || 'No se pudo completar la preparación.', 'error'); }
    finally { setGuardandoAdmin(false); }
  };

  const conectarBaseSede = async (evento: React.FormEvent) => {
    evento.preventDefault();
    if (!seleccionada || guardandoAdmin || !conexionSede.sucursalId) return;
    setGuardandoAdmin(true);
    try {
      await api.post(`/superadmin/empresas/${seleccionada.id}/sedes/${conexionSede.sucursalId}/conexion-mysql`, { base: conexionSede.base.trim(), usuario: conexionSede.usuario.trim(), password: conexionSede.password }, { timeout: 150000 });
      setConexionSede({ sucursalId: '', base: '', usuario: '', password: '' });
      setMostrarConexionSede(false);
      aviso('Sede activada. Sus administradores ya pueden ingresar.', 'exito');
      await Promise.all([cargarDatos(), cargarAdministradores(seleccionada.id)]);
    } catch (e: any) { aviso(e?.response?.data?.message || 'No se pudo conectar y activar la sede.', 'error'); }
    finally { setGuardandoAdmin(false); }
  };

  const seleccionarEmpresa = (empresa: Empresa) => {
    if (guardandoAdmin) return;
    setSeleccionada(empresa);
    setAdminsEmpresa([]); setSedesAdmin([]); setMostrarNuevoAdmin(false);
    setMostrarConexionSede(false); setConexionSede({ sucursalId: '', base: '', usuario: '', password: '' });
    setEditandoAdminId(null);
    void cargarAdministradores(empresa.id);
    setPlan(empresa.plan);
    setTipoNegocio(empresa.tipoNegocio || 'RESTAURANTE');
    setPermisos(empresa.permisos || {});
    setModoPreparacion(empresa.modoPreparacion || 'KDS');
    setFacturacionHabilitada(Boolean(empresa.facturacionElectronicaHabilitada));
    setConsumoEmpleadosHabilitado(Boolean(empresa.consumoEmpleadosHabilitado));
    setCatalogoHabilitado(Boolean(empresa.catalogoHabilitado));
    setDistribuidoresHabilitado(Boolean(empresa.distribuidoresHabilitado));
    setRecaudoEfectivoHabilitado(Boolean(empresa.recaudoEfectivoHabilitado));
    setPagoExonerado(Boolean(empresa.pagoExonerado));
    setMotivoExoneracion(empresa.motivoExoneracion || '');
    setVencimiento(empresa.suscripcionVenceEn?.slice(0, 10) || '');
    setSoporteIncluidoHasta(empresa.soporteIncluidoHasta?.slice(0, 10) || '');
    setSoportePagadoHasta(empresa.soportePagadoHasta?.slice(0, 10) || '');
  };

  const cargarDatos = async () => {
    setCargando(true);
    setError('');
    try {
      const [resumenRes, empresasRes, auditoriaRes, preciosRes] = await Promise.all([
        api.get('/superadmin/resumen'),
        api.get('/superadmin/empresas'),
        api.get('/superadmin/auditoria'),
        api.get('/superadmin/planes'),
      ]);
      setResumen(resumenRes.data);
      setEmpresas(empresasRes.data);
      setAuditoria(auditoriaRes.data);
      setPreciosPlanes(preciosRes.data);
      setFormPrecios({
        inicialMensual: preciosRes.data.planes.find((item: { plan: Plan }) => item.plan === 'BASICO')?.mensual ?? 29900,
        mediumMensual: preciosRes.data.planes.find((item: { plan: Plan }) => item.plan === 'MEDIUM')?.mensual ?? 49900,
        premiumMensual: preciosRes.data.planes.find((item: { plan: Plan }) => item.plan === 'PREMIUM')?.mensual ?? 89900,
        soporteMensual: preciosRes.data.soporteMensual,
        descuentoAnualMeses: preciosRes.data.descuentoAnualMeses,
      });
      if (seleccionada) {
        const actualizada = empresasRes.data.find((empresa: Empresa) => empresa.id === seleccionada.id);
        if (actualizada) seleccionarEmpresa(actualizada);
        else setSeleccionada(null);
      }
    } catch {
      setError('No fue posible cargar la administracion de empresas.');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (!hydrated) return;
    if (!usuario) {
      irALoginGenerico(router);
      return;
    }
    if (usuario.rol !== 'SUPERADMIN') {
      router.replace('/pos');
      return;
    }
    cargarDatos();
  }, [usuario, router, hydrated]);

  const aplicarPlan = (nuevoPlan: Plan) => {
    setPlan(nuevoPlan);
    setPermisos(Object.fromEntries(MODULOS.map((modulo) => [modulo.id, permisosPorPlan[nuevoPlan].includes(modulo.id) && (tipoNegocio === 'RESTAURANTE' || modulo.id !== 'cocina')])));
  };

  const guardarConfiguracion = async () => {
    if (!seleccionada) return;
    setGuardando(true);
    try {
      await api.patch(`/superadmin/empresas/${seleccionada.id}/configuracion`, {
        plan,
        tipoNegocio,
        permisos,
        modoPreparacion,
        facturacionElectronicaHabilitada: facturacionHabilitada,
        consumoEmpleadosHabilitado,
        catalogoHabilitado,
        distribuidoresHabilitado,
        recaudoEfectivoHabilitado,
      });
      await cargarDatos();
      aviso('Configuracion de la empresa guardada.', 'exito');
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible guardar la configuracion.');
    } finally {
      setGuardando(false);
    }
  };

  const guardarPreciosPlanes = async (event: React.FormEvent) => {
    event.preventDefault();
    setGuardandoPrecios(true);
    setError('');
    try {
      const { data } = await api.patch('/superadmin/planes', formPrecios);
      setPreciosPlanes(data);
      aviso('Precios de planes actualizados.', 'exito');
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible actualizar los precios.');
    } finally {
      setGuardandoPrecios(false);
    }
  };

  const guardarSuscripcion = async () => {
    if (!seleccionada) return;
    setGuardandoSuscripcion(true);
    setError('');
    try {
      await api.patch(`/superadmin/empresas/${seleccionada.id}/suscripcion`, {
        pagoExonerado,
        motivoExoneracion: motivoExoneracion.trim() || null,
        ...(vencimiento !== (seleccionada.suscripcionVenceEn?.slice(0, 10) || '') ? { suscripcionVenceEn: vencimiento || null } : {}),
        ...(soporteIncluidoHasta !== (seleccionada.soporteIncluidoHasta?.slice(0, 10) || '') ? { soporteIncluidoHasta: soporteIncluidoHasta || null } : {}),
        ...(soportePagadoHasta !== (seleccionada.soportePagadoHasta?.slice(0, 10) || '') ? { soportePagadoHasta: soportePagadoHasta || null } : {}),
      });
      await cargarDatos();
      aviso('Suscripcion actualizada.', 'exito');
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible actualizar la suscripcion.');
    } finally {
      setGuardandoSuscripcion(false);
    }
  };

  const cambiarEstado = async (empresa: Empresa) => {
    setError('');
    try {
      await api.patch(`/superadmin/empresas/${empresa.id}/estado`, { activo: !empresa.activo });
      await cargarDatos();
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible cambiar el estado.');
    }
  };

  const abrirEdicion = () => {
    if (!seleccionada) return;
    setDatosEdicion({ nombre: seleccionada.nombre, nit: seleccionada.nit, email: seleccionada.email, telefono: seleccionada.telefono || '', direccion: seleccionada.direccion || '' });
    setMostrarEditar(true);
  };

  const guardarEmpresa = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!seleccionada) return;
    setEditando(true);
    setError('');
    try {
      await api.patch(`/superadmin/empresas/${seleccionada.id}`, datosEdicion);
      setMostrarEditar(false);
      await cargarDatos();
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible editar la empresa.');
    } finally {
      setEditando(false);
    }
  };

  const eliminarEmpresa = async () => {
    if (!seleccionada) return;
    setEliminando(true);
    setError('');
    try {
      await api.delete(`/superadmin/empresas/${seleccionada.id}`);
      setConfirmarEliminar(false);
      setSeleccionada(null);
      await cargarDatos();
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible eliminar la empresa.');
      setConfirmarEliminar(false);
    } finally {
      setEliminando(false);
    }
  };

  const agregarAdministrador = () => {
    setAdministradores((actuales) => {
      if (actuales.length >= 3) return actuales;
      return [...actuales, { nombre: '', email: '', password: '' }];
    });
  };

  const actualizarAdministrador = (index: number, campo: 'nombre' | 'email' | 'password', valor: string) => {
    setAdministradores((actuales) => actuales.map((admin, i) => i === index ? { ...admin, [campo]: valor } : admin));
  };

  const quitarAdministrador = (index: number) => {
    setAdministradores((actuales) => {
      if (actuales.length === 1) return actuales;
      return actuales.filter((_, i) => i !== index);
    });
  };

  const crearEmpresa = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreando(true);
    setError('');

    const administradoresValidos = administradores
      .map((admin) => ({ ...admin, nombre: admin.nombre.trim(), email: admin.email.trim() }))
      .filter((admin) => admin.nombre || admin.email || admin.password);

    if (administradoresValidos.length === 0) {
      setError('Debe ingresar al menos un administrador para la empresa.');
      setCreando(false);
      return;
    }

    if (administradoresValidos.length > 3) {
      setError('La empresa puede tener máximo 3 administradores.');
      setCreando(false);
      return;
    }

    const tieneCamposIncompletos = administradoresValidos.some((admin) => !admin.nombre || !admin.email || !admin.password);
    if (tieneCamposIncompletos) {
      setError('Cada administrador debe incluir nombre, email y contraseña.');
      setCreando(false);
      return;
    }

    try {
      const { data } = await api.post('/superadmin/empresas', {
        empresa: { nombre: nuevaEmpresa.nombre, nit: nuevaEmpresa.nit, email: nuevaEmpresa.email, telefono: nuevaEmpresa.telefono, direccion: nuevaEmpresa.direccion, tipoNegocio: tipoNegocioNuevo },
        admin: administradoresValidos[0],
        administradores: administradoresValidos,
        plan: planNuevo,
        permisos: permisosPorPlan[planNuevo].reduce((acceso, modulo) => ({ ...acceso, [modulo]: tipoNegocioNuevo === 'RESTAURANTE' || modulo !== 'cocina' }), {} as Record<string, boolean>),
      }, { timeout: 180000 });
      aviso(data.pendienteActivacion ? 'Empresa y administradores guardados. La base está pendiente: abre sus administradores y pulsa Preparar sedes pendientes para reintentar.' : 'Empresa creada y lista para iniciar sesión.', data.pendienteActivacion ? 'error' : 'exito');
      setMostrarCrear(false);
      setNuevaEmpresa({ nombre: '', nit: '', email: '', telefono: '', direccion: '' });
      setAdministradores([{ nombre: '', email: '', password: '' }]);
      setPlanNuevo('BASICO');
      setTipoNegocioNuevo('RESTAURANTE');
      await cargarDatos();
    } catch (err: any) {
      setError(err.response?.data?.message || 'No fue posible crear la empresa.');
    } finally {
      setCreando(false);
    }
  };

  if (!usuario || usuario.rol !== 'SUPERADMIN') return null;

  return (
    <main className="sa-panel min-h-screen bg-[#0b1017] text-white">
      <aside className="sa-nav" aria-label="Navegación de superadmin">
        <a className="sa-brand" href="/superadmin"><img src="/icons/icon-512.png" alt="" /><span>Power<span>POS</span><small>Centro de control</small></span></a>
        <p className="sa-nav-caption">ADMINISTRA TU PLATAFORMA</p>
        <nav>{[['empresas','Empresas',LayoutDashboard],['soporte','Soporte y horarios',Headphones],['planes','Planes y precios',CreditCard],['legal','Privacidad y condiciones',FileCheck2],['auditoria','Actividad',Clock3]].map(([id,titulo,Icon]) => { const I = Icon as typeof Building2; return <button type="button" key={String(id)} aria-current={vista === id ? 'page' : undefined} onClick={() => setVista(String(id))}><I size={20}/><span>{String(titulo)}</span></button>; })}</nav>
        <div className="sa-nav-bottom"><ShieldCheck size={22}/><p>Control de accesos<small>Los datos de cada empresa conservan su aislamiento.</small></p></div>
      </aside>
      <div className="sa-workspace">
      <header className="border-b border-slate-800 bg-slate-950 px-8 py-5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="h-11 w-11 rounded-xl bg-orange-500 flex items-center justify-center text-slate-950"><Building2 size={23} /></div>
          <div><p className="text-orange-400 text-xs uppercase tracking-[0.2em] font-bold">PowerPOS Control</p><h1 className="text-2xl font-black">{({empresas:"Empresas",soporte:"Soporte y horarios",planes:"Planes y precios",legal:"Privacidad y condiciones",auditoria:"Actividad de la plataforma"})[vista]}</h1></div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3"><button type="button" onClick={() => router.push('/seguridad')} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 hover:border-orange-500 hover:text-orange-400"><ShieldCheck size={18} />Seguridad de mi cuenta</button><button type="button" onClick={cambiarTema} aria-label={`Cambiar a tema ${tema === 'oscuro' ? 'claro' : 'oscuro'}`} className="text-slate-400 hover:text-orange-400">{tema === 'oscuro' ? <Sun size={19} /> : <Moon size={19} />}</button><button type="button" className="sa-profile" onClick={() => setFotoAbierta(true)} aria-label="Mi foto de perfil">{foto ? <img src={foto} alt=""/> : <span>{usuario.nombre.slice(0,2).toUpperCase()}</span>}<span>{usuario.nombre}<small>Superadministrador</small></span></button><button onClick={() => { logout(); irALoginGenerico(router); }} title="Cerrar sesion" className="text-slate-400 hover:text-white"><LogOut size={19} /></button></div>
      </header>

      <section className="sa-content p-8 max-w-7xl mx-auto space-y-8">
        <div className="sa-welcome flex items-end justify-between"><div><p className="text-slate-400 text-sm">Planes, acceso a modulos y estado de cuentas</p><h2 className="text-3xl font-black mt-1">Tu plataforma, bajo control</h2></div><div className="flex gap-2"><button onClick={() => setMostrarCrear(true)} className="flex items-center gap-2 text-sm bg-orange-500 hover:bg-orange-600 text-white rounded-lg px-3 py-2"><Plus size={15} /> Nueva empresa</button><button onClick={cargarDatos} className="flex items-center gap-2 text-sm text-slate-300 hover:text-white border border-slate-700 rounded-lg px-3 py-2"><RefreshCw size={15} /> Actualizar</button></div></div>
        {error && <div className="border border-red-500/30 bg-red-500/10 text-red-300 rounded-xl p-4">{error}</div>}

        <div className="sa-metrics grid grid-cols-3 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5"><Building2 size={19} className="text-orange-400" /><p className="text-slate-400 text-xs mt-4">Empresas registradas</p><p className="text-2xl font-black mt-1">{resumen?.empresas || 0}</p></div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5"><CheckCircle2 size={19} className="text-emerald-400" /><p className="text-slate-400 text-xs mt-4">Empresas activas</p><p className="text-2xl font-black mt-1">{resumen?.empresasActivas || 0}</p></div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5"><Users size={19} className="text-blue-400" /><p className="text-slate-400 text-xs mt-4">Usuarios activos</p><p className="text-2xl font-black mt-1">{resumen?.usuariosActivos || 0}</p></div>
        </div>

        {vista === "soporte" && <ContactoSoporteConfig />}
        {vista === "legal" && <LegalPlataformaConfig />}

        {vista === "planes" && <form onSubmit={guardarPreciosPlanes} className="bg-slate-900 border border-orange-500/30 rounded-xl p-5 space-y-4">
          <div><p className="text-xs font-bold uppercase tracking-wider text-orange-400">Configuracion global SaaS</p><h3 className="mt-1 text-xl font-bold">Planes: precios mensuales y anuales</h3><p className="text-slate-400 text-sm mt-1">Estos precios se muestran en la pantalla de suscripcion de cada empresa. El plan anual cubre 12 meses.</p></div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {([
              ['BASICO', 'Inicial', 'inicialMensual'],
              ['MEDIUM', 'Medium', 'mediumMensual'],
              ['PREMIUM', 'Premium', 'premiumMensual'],
            ] as const).map(([planId, nombre, campo]) => {
              const anual = formPrecios[campo] * (12 - formPrecios.descuentoAnualMeses);
              const formatear = (valor: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(valor);
              return <div key={planId} className="rounded-xl border border-slate-700 bg-slate-950/60 p-4">
                <h4 className="font-bold">{nombre}</h4>
                <label className="mt-3 block text-xs text-slate-400">Precio mensual<input type="number" min="0" step="1" required value={formPrecios[campo]} onChange={(event) => setFormPrecios((actual) => ({ ...actual, [campo]: Number(event.target.value) }))} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white" /></label>
                <p className="mt-3 text-sm text-slate-400">Precio anual (12 meses)</p><p className="font-bold text-orange-300">{formatear(anual)}</p>
              </div>;
            })}
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="text-sm text-slate-300">Soporte opcional por mes<input type="number" min="0" step="1" required value={formPrecios.soporteMensual} onChange={(event) => setFormPrecios((actual) => ({ ...actual, soporteMensual: Number(event.target.value) }))} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white" /></label>
            <label className="text-sm text-slate-300">Descuento anual<select value={formPrecios.descuentoAnualMeses} onChange={(event) => setFormPrecios((actual) => ({ ...actual, descuentoAnualMeses: Number(event.target.value) }))} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white"><option value={0}>Sin descuento</option><option value={1}>Descontar 1 mensualidad</option><option value={2}>Descontar 2 mensualidades</option></select></label>
          </div>
          <div className="flex justify-end"><button disabled={guardandoPrecios} className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-lg px-4 py-2 font-semibold"><Save size={15} /> {guardandoPrecios ? 'Guardando...' : 'Guardar precios de planes'}</button></div>
        </form>}

        {vista === "empresas" && <>
        <div className="sa-search"><label><Search size={18}/><span className="sr-only">Buscar empresa</span><input placeholder="Busca por empresa o NIT" value={busqueda} onChange={e => setBusqueda(e.target.value)}/></label><select aria-label="Estado de empresas" value={filtro} onChange={e=>setFiltro(e.target.value)}><option value="todas">Todas las empresas</option><option value="activas">Activas</option><option value="inactivas">Inactivas</option></select></div>
        <div className="sa-companies grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between"><h3 className="font-bold">Empresas y planes</h3><span className="text-slate-500 text-sm">{empresas.length} cuentas</span></div>
            {cargando ? <div className="p-10 text-center text-slate-500">Cargando empresas...</div> : <div className="divide-y divide-slate-800">{empresas.filter(e => (!busqueda || `${e.nombre} ${e.nit}`.toLocaleLowerCase().includes(busqueda.toLocaleLowerCase())) && (filtro === "todas" || e.activo === (filtro === "activas"))).map((empresa) => <button key={empresa.id} onClick={() => seleccionarEmpresa(empresa)} className={`w-full text-left px-5 py-4 hover:bg-slate-800/50 ${seleccionada?.id === empresa.id ? 'bg-orange-500/10 border-l-2 border-orange-500' : ''}`}><div className="flex items-center justify-between gap-4"><div><div className="font-semibold">{empresa.nombre}</div><div className="text-slate-500 text-xs mt-1">NIT {empresa.nit} · {TIPOS_NEGOCIO.find((tipo) => tipo.value === empresa.tipoNegocio)?.label || 'Restaurante'} · {empresa._count.usuarios} usuarios · {empresa._count.sucursales} sucursales</div></div><div className="text-right"><span className={`text-xs font-bold ${empresa.plan === 'PREMIUM' ? 'text-violet-300' : empresa.plan === 'MEDIUM' ? 'text-blue-300' : 'text-slate-300'}`}>{empresa.plan === 'BASICO' ? 'Inicial' : empresa.plan}</span><div className={`text-xs mt-2 ${empresa.pagoExonerado ? 'text-blue-300' : empresa.suscripcionVenceEn && new Date(empresa.suscripcionVenceEn).getTime() < Date.now() ? 'text-amber-300' : 'text-emerald-400'}`}>{empresa.pagoExonerado ? 'Exonerada' : empresa.suscripcionVenceEn ? `Vence ${new Date(empresa.suscripcionVenceEn).toLocaleDateString('es-CO')}` : 'Sin vencimiento'}</div><div className={`text-xs mt-1 ${empresa.activo ? 'text-emerald-400' : 'text-red-400'}`}>{empresa.activo ? 'Activa' : 'Inactiva'}</div></div></div></button>)}</div>}
          </div>

          <aside className="bg-slate-900 border border-slate-800 rounded-xl p-5 h-fit">
            {!seleccionada ? <div className="py-8 text-center text-slate-500"><ShieldCheck size={30} className="mx-auto mb-3 text-slate-600" /><p>Selecciona una empresa para administrar su plan y permisos.</p></div> : <>
              <div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-500 uppercase tracking-wider">Configuracion</p><h3 className="text-xl font-black mt-1">{seleccionada.nombre}</h3><p className="text-xs text-slate-500 mt-1">NIT {seleccionada.nit}</p></div><button onClick={() => cambiarEstado(seleccionada)} className="text-xs border border-slate-700 rounded-lg px-2 py-1.5 text-slate-300 hover:border-orange-500">{seleccionada.activo ? 'Desactivar' : 'Activar'}</button></div>
              <div className="flex gap-2 mt-4"><button type="button" onClick={abrirEdicion} className="flex-1 flex items-center justify-center gap-2 text-sm border border-slate-700 rounded-lg px-3 py-2 hover:border-orange-500"><Pencil size={14} /> Editar datos</button><button type="button" onClick={() => setConfirmarEliminar(true)} className="flex items-center justify-center gap-2 text-sm border border-red-900 text-red-300 rounded-lg px-3 py-2 hover:bg-red-950"><Trash2 size={14} /> Eliminar</button></div>
              <SoporteEmpresa empresaId={seleccionada.id} sedes={sedesAdmin} />
              {seleccionada.aislamientoFisico && <button type="button" disabled={guardandoAdmin} onClick={prepararSedes} className="mt-3 w-full rounded-lg border border-orange-700 p-2 text-sm text-orange-300 disabled:opacity-50">{guardandoAdmin ? 'Preparando...' : 'Preparar sedes pendientes'}</button>}
              {seleccionada.aislamientoFisico && sedesAdmin.some(s => s.pendienteActivacion) && <div className="mt-3 rounded-lg border border-slate-700 p-3">
                <button type="button" disabled={guardandoAdmin} onClick={() => { setMostrarConexionSede(!mostrarConexionSede); setConexionSede({ sucursalId: String(sedesAdmin.find(s => s.pendienteActivacion)?.id || ''), base: '', usuario: '', password: '' }); }} className="text-sm text-orange-300 disabled:opacity-50">{mostrarConexionSede ? 'Cerrar conexión' : 'Conectar base de la sede'}</button>
                {mostrarConexionSede && <form onSubmit={conectarBaseSede} className="mt-3 space-y-3">
                  <p className="text-xs text-slate-400">En Hostinger, crea una base MySQL vacía y su usuario. Ingresa aquí los nombres completos con su prefijo. La contraseña se guarda cifrada y no se muestra después.</p>
                  <label className="block text-sm">Sede<select required disabled={guardandoAdmin} value={conexionSede.sucursalId} onChange={e => setConexionSede({ ...conexionSede, sucursalId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2">{sedesAdmin.filter(s => s.pendienteActivacion).map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}</select></label>
                  <label className="block text-sm">Nombre completo de la base<input required disabled={guardandoAdmin} autoComplete="off" value={conexionSede.base} onChange={e => setConexionSede({ ...conexionSede, base: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2" /></label>
                  <label className="block text-sm">Usuario MySQL<input required disabled={guardandoAdmin} autoComplete="off" value={conexionSede.usuario} onChange={e => setConexionSede({ ...conexionSede, usuario: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2" /></label>
                  <label className="block text-sm">Contraseña MySQL<input type="password" required disabled={guardandoAdmin} autoComplete="new-password" value={conexionSede.password} onChange={e => setConexionSede({ ...conexionSede, password: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-800 p-2" /></label>
                  <button disabled={guardandoAdmin} className="w-full rounded-lg bg-orange-600 px-3 py-2 text-sm text-white disabled:opacity-50">{guardandoAdmin ? 'Conectando y activando...' : 'Conectar y activar sede'}</button>
                </form>}
              </div>}
              <label className="block text-sm text-slate-400 mt-6 mb-2">Tipo de negocio</label>
              <select value={tipoNegocio} onChange={(event) => setTipoNegocio(event.target.value as TipoNegocio)} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white">{TIPOS_NEGOCIO.map((tipo) => <option key={tipo.value} value={tipo.value}>{tipo.label}</option>)}</select>
              <p className="text-slate-500 text-xs mt-2">Restaurante conserva cocina, recetas y comandas. Los demás tipos usan el POS comercial y existencias por producto. Si cambias una empresa existente, revisa sus productos y existencias antes de vender.</p>
              <label className="block text-sm text-slate-400 mt-6 mb-2">Plan comercial</label>
              <select value={plan} onChange={(event) => aplicarPlan(event.target.value as Plan)} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white"><option value="BASICO">Inicial</option><option value="MEDIUM">Medium</option><option value="PREMIUM">Premium</option></select>
              <p className="text-slate-500 text-xs mt-2">El plan sirve como base; puedes ajustar los modulos permitidos.</p>
              {tipoNegocio === 'RESTAURANTE' && <><label className="block text-sm text-slate-400 mt-5 mb-2">Preparacion de pedidos</label>
              <select value={modoPreparacion} onChange={(event) => setModoPreparacion(event.target.value as 'KDS' | 'COMANDAS')} className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white">
                <option value="KDS">KDS en pantalla</option>
                <option value="COMANDAS">Comandas impresas</option>
              </select>
              <p className="text-slate-500 text-xs mt-2">KDS es el modo predeterminado para nuevas empresas.</p></>}
              <label className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm mt-4"><span>Facturacion electronica</span><input type="checkbox" checked={facturacionHabilitada} onChange={(event) => setFacturacionHabilitada(event.target.checked)} className="h-4 w-4 accent-orange-500" /></label>
              <p className="text-slate-500 text-xs mt-2">Requiere un proveedor tecnológico y una integración específica antes de emitir facturas electrónicas.</p>
              {tipoNegocio === 'RESTAURANTE' && <><label className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm mt-4"><span>Consumo de empleados</span><input type="checkbox" checked={consumoEmpleadosHabilitado} onChange={(event) => setConsumoEmpleadosHabilitado(event.target.checked)} className="h-4 w-4 accent-orange-500" /></label>
              <p className="text-slate-500 text-xs mt-2">Permite registrar la comida que se le da al personal. No se contabiliza como venta, pero sí descuenta inventario.</p></>}
              <label className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm mt-4"><span>Catálogo de productos</span><input type="checkbox" checked={catalogoHabilitado} onChange={(event) => setCatalogoHabilitado(event.target.checked)} className="h-4 w-4 accent-orange-500" /></label>
              <p className="text-slate-500 text-xs mt-2">Catálogo tipo folleto (independiente del inventario) para compartir con distribuidores. Actívalo solo si la empresa lo pidió.</p>
              <div className="mt-6 border-t border-slate-800 pt-5 space-y-3">
                <p className="text-xs text-slate-500 uppercase tracking-wider">Funciones opcionales por empresa</p>
                <label className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm">
                  <span><span className="block font-medium">Módulo de distribuidores</span><span className="text-xs text-slate-500">Pedidos y liquidaciones de distribuidores.</span></span>
                  <input type="checkbox" checked={distribuidoresHabilitado} onChange={(event) => setDistribuidoresHabilitado(event.target.checked)} className="h-4 w-4 accent-orange-500" />
                </label>
                <label className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm">
                  <span><span className="block font-medium">Recaudo semanal de efectivo</span><span className="text-xs text-slate-500">Seguimiento de retiros y consignaciones semanales.</span></span>
                  <input type="checkbox" checked={recaudoEfectivoHabilitado} onChange={(event) => setRecaudoEfectivoHabilitado(event.target.checked)} className="h-4 w-4 accent-orange-500" />
                </label>
              </div>
              <div className="mt-6 space-y-2">{MODULOS.filter((modulo) => tipoNegocio === 'RESTAURANTE' || modulo.id !== 'cocina').map((modulo) => <label key={modulo.id} className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm"><span>{modulo.label}</span><input type="checkbox" checked={Boolean(permisos[modulo.id])} onChange={(event) => setPermisos((actuales) => ({ ...actuales, [modulo.id]: event.target.checked }))} className="h-4 w-4 accent-orange-500" /></label>)}</div>
              <label className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-slate-800/60 px-3 py-2.5 text-sm"><span>Controles administrativos (piloto; requiere acceso Financiero y habilitación del servidor)</span><input type="checkbox" checked={permisos.administracion === true} onChange={(event) => setPermisos((actuales) => ({ ...actuales, administracion: event.target.checked }))} className="h-4 w-4 accent-orange-500" /></label>
              <button type="button" onClick={guardarConfiguracion} disabled={guardando} className="w-full mt-6 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold rounded-lg py-2.5 flex items-center justify-center gap-2"><Save size={16} /> {guardando ? 'Guardando...' : 'Guardar plan y funciones'}</button>
              <div className="mt-6 border-t border-slate-800 pt-5 space-y-3">
                <p className="text-xs text-slate-500 uppercase tracking-wider">Suscripcion y soporte</p>
                <PagosSuscripcion key={`${seleccionada.id}:${seleccionada.suscripcionVenceEn}:${seleccionada.pagoExonerado}`} empresaId={seleccionada.id} alGuardar={cargarDatos} />
                <label className="flex items-center justify-between gap-3 bg-slate-800/60 rounded-lg px-3 py-2.5 text-sm"><span>Exonerar pago del plan</span><input type="checkbox" checked={pagoExonerado} onChange={(event) => setPagoExonerado(event.target.checked)} className="h-4 w-4 accent-orange-500" /></label>
                <p className="text-xs text-slate-500">La exoneracion no cubre soporte opcional ni desarrollos personalizados.</p>
                {pagoExonerado && <label className="block text-sm text-slate-300">Motivo<input value={motivoExoneracion} onChange={(event) => setMotivoExoneracion(event.target.value)} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white" /></label>}
                <details className="space-y-3 rounded-lg border border-slate-700 p-3"><summary className="cursor-pointer text-sm text-slate-400">Ajustes excepcionales de fechas y soporte</summary>
                <p className="text-xs text-slate-500">Para cobrar el mes utiliza el registro de pagos de arriba. No necesitas modificar estas fechas en cada renovación.</p>
                <label className="block text-sm text-slate-300">Vencimiento del plan<input type="date" value={vencimiento} onChange={(event) => setVencimiento(event.target.value)} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white" /></label>
                <label className="block text-sm text-slate-300">Soporte incluido hasta<input type="date" value={soporteIncluidoHasta} onChange={(event) => setSoporteIncluidoHasta(event.target.value)} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white" /></label>
                <label className="block text-sm text-slate-300">Soporte pagado hasta<input type="date" value={soportePagadoHasta} onChange={(event) => setSoportePagadoHasta(event.target.value)} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white" /></label>
                </details>
                <button type="button" onClick={guardarSuscripcion} disabled={guardandoSuscripcion} className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-lg py-2.5">{guardandoSuscripcion ? 'Guardando...' : 'Guardar ajustes y exoneración'}</button>
              </div>
              <div className="mt-6 border-t border-slate-800 pt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-wider text-slate-500">Administradores de la empresa</p>
                  <button type="button" disabled={guardandoAdmin || cargandoAdmins || !sedesAdmin.length} onClick={() => { setEditandoAdminId(null); setNuevoAdmin({ nombre: '', email: '', password: '', sucursalId: sedesAdmin.length === 1 ? String(sedesAdmin[0].id) : '' }); setMostrarNuevoAdmin(true); }} className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Plus size={14} /> Agregar administrador</button>
                </div>
                {cargandoAdmins && <p role="status" className="mb-3 text-sm text-slate-400">Consultando administradores…</p>}
                {errorAdmins && <p role="alert" className="mb-3 text-sm text-red-300">{errorAdmins} <button type="button" onClick={() => void cargarAdministradores(seleccionada.id)} className="underline">Reintentar</button></p>}
                {mostrarNuevoAdmin && <form onSubmit={agregarAdminEmpresa} className="mb-4 space-y-3 rounded-xl border border-orange-500/30 bg-slate-950 p-4">
                  <h3 className="text-sm font-semibold">Nuevo administrador</h3>
                  <label className="block text-xs text-slate-400">Nombre<input required maxLength={150} disabled={guardandoAdmin} value={nuevoAdmin.nombre} onChange={e => setNuevoAdmin({ ...nuevoAdmin, nombre: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
                  <label className="block text-xs text-slate-400">Correo de acceso<input required type="email" maxLength={150} autoComplete="off" disabled={guardandoAdmin} value={nuevoAdmin.email} onChange={e => setNuevoAdmin({ ...nuevoAdmin, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
                  <label className="block text-xs text-slate-400">Contraseña (mínimo 10, con letras y números)<input required type="password" minLength={10} maxLength={72} autoComplete="new-password" disabled={guardandoAdmin} value={nuevoAdmin.password} onChange={e => setNuevoAdmin({ ...nuevoAdmin, password: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
                  <label className="block text-xs text-slate-400">Sede<select required disabled={guardandoAdmin} value={nuevoAdmin.sucursalId} onChange={e => setNuevoAdmin({ ...nuevoAdmin, sucursalId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                    <option value="">Seleccionar sede</option>{sedesAdmin.map(s => <option key={s.id} value={s.id}>{s.nombre}{s.pendienteActivacion ? ' · Pendiente de activación' : ''}</option>)}
                  </select></label>
                  <p className="text-xs text-slate-500">Hasta 3 administradores por sede.</p>
                  <div className="flex gap-2"><button type="button" disabled={guardandoAdmin} onClick={() => setMostrarNuevoAdmin(false)} className="flex-1 rounded-lg border border-slate-700 py-2 text-sm">Cancelar</button><button type="submit" disabled={guardandoAdmin} className="flex-1 rounded-lg bg-orange-500 py-2 text-sm font-semibold text-white disabled:opacity-50">{guardandoAdmin ? 'Guardando…' : 'Crear administrador'}</button></div>
                </form>}
                {!cargandoAdmins && !errorAdmins && adminsEmpresa.length === 0 ? (
                  <p className="text-sm text-slate-500">Esta empresa no tiene administradores.</p>
                ) : (
                  <div className="space-y-3">
                    {adminsEmpresa.map((admin) => (
                      <div key={`${admin.sucursalId || 0}:${admin.id}`} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                        {editandoAdminId === `${admin.sucursalId || 0}:${admin.id}` ? (
                          <div className="space-y-3">
                            <label className="block text-xs text-slate-400">Nombre
                              <input value={formAdmin.nombre} onChange={(e) => setFormAdmin({ ...formAdmin, nombre: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                            </label>
                            <label className="block text-xs text-slate-400">Usuario (correo)
                              <input type="email" value={formAdmin.email} onChange={(e) => setFormAdmin({ ...formAdmin, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                            </label>
                            <label className="block text-xs text-slate-400">Nueva contraseña <span className="text-slate-600">(déjala vacía para no cambiarla)</span>
                              <input type="password" autoComplete="new-password" value={formAdmin.password} onChange={(e) => setFormAdmin({ ...formAdmin, password: e.target.value })} placeholder="Mínimo 10 caracteres, con letras y números" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
                            </label>
                            <label className="flex items-center gap-2 text-sm text-slate-300">
                              <input type="checkbox" checked={formAdmin.activo} onChange={(e) => setFormAdmin({ ...formAdmin, activo: e.target.checked })} /> Puede entrar al sistema
                            </label>
                            <div className="flex gap-2">
                              <button type="button" onClick={() => setEditandoAdminId(null)} className="flex-1 rounded-lg border border-slate-700 py-2 text-sm">Cancelar</button>
                              <button type="button" disabled={guardandoAdmin} onClick={() => guardarAdministrador(admin)} className="flex-1 rounded-lg bg-orange-500 py-2 text-sm font-bold text-white disabled:opacity-50">{guardandoAdmin ? 'Guardando...' : 'Guardar administrador'}</button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <div className="font-semibold text-sm">{admin.nombre}</div>
                              <div className="text-xs text-slate-500 mt-1">{admin.email} · <span className={admin.pendienteActivacion ? 'text-amber-300' : admin.activo ? 'text-emerald-400' : 'text-red-400'}>{admin.pendienteActivacion ? 'Sede pendiente de activación' : admin.activo ? 'Puede entrar' : 'Bloqueado'}</span></div>
                            </div>
                            <div className="flex flex-col items-end gap-2">
                              <button type="button" onClick={() => abrirEdicionAdmin(admin)} className="text-xs border border-slate-700 rounded-lg px-3 py-1.5 text-slate-300 hover:border-orange-500">Editar</button>
                              {!admin.pendienteActivacion && <RestablecerDosPasosAdmin empresaId={seleccionada.id} email={admin.email} nombre={admin.nombre} />}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>}
          </aside>
        </div>
        </>}
        <div className="text-slate-500 text-xs">El superadmin administra cuentas y acceso a modulos. Las ventas permanecen dentro del entorno privado de cada empresa.</div>
        {vista === "auditoria" && <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-2"><Clock3 size={17} className="text-slate-400" /><h3 className="font-bold">Auditoria administrativa</h3></div>
          <div className="divide-y divide-slate-800">
            {auditoria.length === 0 ? <div className="p-6 text-slate-500 text-sm">Aun no hay acciones registradas.</div> : auditoria.slice(0, 20).map((registro) => <div key={registro.id} className="px-5 py-3 flex items-center justify-between gap-4 text-sm"><div><span className="text-orange-300 font-semibold">{registro.accion}</span><span className="text-slate-400"> en {registro.entidad}</span><div className="text-slate-500 text-xs mt-1">{registro.empresa?.nombre || 'Sistema'} · {registro.usuario?.nombre || 'Usuario'}</div></div><time className="text-slate-500 text-xs whitespace-nowrap">{new Date(registro.creadoEn).toLocaleString('es-CO')}</time></div>)}
          </div>
        </div>}
      </section>

      {fotoAbierta && <DialogoSistema titulo="Mi foto de perfil" onCancelar={() => setFotoAbierta(false)}><FotoPerfil nombre={usuario.nombre}/></DialogoSistema>}
      {mostrarCrear && <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"><form onSubmit={crearEmpresa} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5"><div className="flex items-center justify-between"><div><p className="text-orange-400 text-xs uppercase tracking-wider">Alta de cuenta</p><h2 className="text-2xl font-black">Nueva empresa</h2></div><button type="button" onClick={() => setMostrarCrear(false)} className="text-slate-400 hover:text-white"><X size={20} /></button></div><div className="grid grid-cols-1 md:grid-cols-2 gap-4">{([['nombre', 'Nombre de la empresa'], ['nit', 'NIT'], ['email', 'Email de empresa'], ['telefono', 'Telefono'], ['direccion', 'Direccion']] as const).map(([campo, etiqueta]) => <label key={campo} className="text-sm text-slate-300">{etiqueta}<input required={['nombre', 'nit', 'email', 'adminNombre', 'adminEmail', 'adminPassword'].includes(campo)} type={campo.toLowerCase().includes('email') ? 'email' : 'text'} value={nuevaEmpresa[campo]} onChange={(event) => setNuevaEmpresa((actual) => ({ ...actual, [campo]: event.target.value }))} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white" /></label>)}</div><label className="block text-sm text-slate-300">Tipo de negocio<select value={tipoNegocioNuevo} onChange={(event) => setTipoNegocioNuevo(event.target.value as TipoNegocio)} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white">{TIPOS_NEGOCIO.map((tipo) => <option key={tipo.value} value={tipo.value}>{tipo.label}</option>)}</select></label><section className="space-y-3"><h3>Administradores de la empresa</h3>{administradores.map((admin,i)=><div key={i} className="grid gap-3 md:grid-cols-3">{(['nombre','email','password'] as const).map(campo=><label key={campo}>{campo==='password'?'Contraseña':campo}<input required type={campo==='password'?'password':campo==='email'?'email':'text'} value={admin[campo]} onChange={e=>setAdministradores(actual=>actual.map((a,j)=>i===j?{...a,[campo]:e.target.value}:a))} className="mt-1 w-full rounded bg-slate-800 p-2"/></label>)}</div>)}{administradores.length<3&&<button type="button" onClick={() => setAdministradores(a=>[...a,{nombre:'',email:'',password:''}])}>+ Agregar administrador</button>}</section><label className="block text-sm text-slate-300">Plan inicial<select value={planNuevo} onChange={(event) => setPlanNuevo(event.target.value as Plan)} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white"><option value="BASICO">Inicial</option><option value="MEDIUM">Medium</option><option value="PREMIUM">Premium</option></select></label><div className="flex justify-end gap-3"><button type="button" onClick={() => setMostrarCrear(false)} className="border border-slate-700 text-slate-300 rounded-lg px-4 py-2">Cancelar</button><button disabled={creando} className="bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold rounded-lg px-4 py-2">{creando ? 'Creando...' : 'Crear empresa'}</button></div></form></div>}
      {mostrarEditar && <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"><form onSubmit={guardarEmpresa} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl p-6 space-y-5"><div className="flex items-center justify-between"><h2 className="text-xl font-bold">Editar empresa</h2><button type="button" onClick={() => setMostrarEditar(false)} aria-label="Cerrar"><X size={20} /></button></div>{error && <p className="text-red-300 text-sm">{error}</p>}<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{([['nombre', 'Nombre'], ['nit', 'NIT'], ['email', 'Correo'], ['telefono', 'Teléfono'], ['direccion', 'Dirección']] as const).map(([campo, etiqueta]) => <label key={campo} className="text-sm text-slate-300">{etiqueta}<input required={['nombre', 'nit', 'email'].includes(campo)} type={campo === 'email' ? 'email' : 'text'} value={datosEdicion[campo]} onChange={(event) => setDatosEdicion((actual) => ({ ...actual, [campo]: event.target.value }))} className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2.5 text-white" /></label>)}</div><div className="flex justify-end gap-3"><button type="button" onClick={() => setMostrarEditar(false)} className="px-4 py-2 border border-slate-700 rounded-lg">Cancelar</button><button disabled={editando} className="px-4 py-2 bg-orange-500 rounded-lg font-bold disabled:opacity-50">{editando ? 'Guardando...' : 'Guardar cambios'}</button></div></form></div>}
      {confirmarEliminar && seleccionada && <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"><div role="dialog" aria-modal="true" aria-labelledby="titulo-eliminar" className="bg-slate-900 border border-red-900 rounded-2xl w-full max-w-md p-6 space-y-4"><h2 id="titulo-eliminar" className="text-xl font-bold">Eliminar {seleccionada.nombre}</h2><p className="text-slate-300 text-sm">Esta acción elimina definitivamente una cuenta sin datos cargados ni actividad. Si ya tiene datos, desactívala para conservar el historial.</p><div className="flex justify-end gap-3"><button type="button" onClick={() => setConfirmarEliminar(false)} className="px-4 py-2 border border-slate-700 rounded-lg">Cancelar</button><button type="button" disabled={eliminando} onClick={eliminarEmpresa} className="px-4 py-2 bg-red-700 rounded-lg font-bold disabled:opacity-50">{eliminando ? 'Eliminando...' : 'Eliminar empresa'}</button></div></div></div>}
      </div>
    </main>
  );
}
