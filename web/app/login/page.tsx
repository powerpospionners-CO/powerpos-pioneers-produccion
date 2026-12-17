'use client';
import CodigoVerificacion, { pausaAnimacion, type EstadoCodigo } from '@/components/seguridad/CodigoVerificacion';
import { useEffect, useState } from 'react';
import { esPerfilMesero } from '@/lib/mesero';
import { portalSuperadmin } from '@/lib/portal';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import api from '@/lib/api';
import { borrarMarcaEquipo, guardarMarcaEquipo, marcaEquipo } from '@/lib/equiposConfianza';
import { Keyboard, Moon, Sun, Mail, Lock, Zap, Printer, Store, ArrowRight } from 'lucide-react';
import TouchKeyboard from '@/components/TouchKeyboard';
import { useTema } from '@/components/ThemeProvider';


function rutaPorRol(rol: string) {
  switch (rol) {
    case 'SUPERADMIN': return '/superadmin';
    case 'ADMIN_EMPRESA':
    case 'GERENTE': return '/dashboard';
    case 'CAJERO': return '/pos';
    case 'COCINERO': return '/cocina';
    case 'DOMICILIARIO': return '/domicilios';
    case 'DISTRIBUIDOR': return '/distribuidor';
    default: return '/pos';
  }
}

const DESTACADOS = [
  { icon: Zap, texto: 'Ventas y comandas en segundos, hechas para el ritmo de tu negocio.' },
  { icon: Printer, texto: 'Impresión automática de tickets y comandas en tu impresora térmica.' },
  { icon: Store, texto: 'Tu propia tienda en línea, con tu marca y tu dominio.' },
];

export default function LoginPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();
  const { tema, cambiarTema } = useTema();
  const claro = tema === 'claro';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  // El superadministrador trabaja en el portal general, no en el dominio de una empresa.
  const [irAlPortal, setIrAlPortal] = useState('');
  const [loading, setLoading] = useState(false);
  const [sedes, setSedes] = useState<{id:number;nombre:string;empresa:string}[]>([]);
  const [sucursalElegida, setSucursalElegida] = useState('');
  const [tecladoVisible, setTecladoVisible] = useState(false);
  const [campoActivo, setCampoActivo] = useState<'email' | 'password'>('email');
  // Segundo paso: el desafío vence en 5 minutos y no sirve como sesión.
  const [desafio, setDesafio] = useState('');
  const [codigo, setCodigo] = useState('');
  const [estadoCodigo, setEstadoCodigo] = useState<EstadoCodigo>('escribiendo');
  const [conRecuperacion, setConRecuperacion] = useState(false);
  // Tras el código, este navegador entra 30 días solo con la contraseña.
  const [confiarEquipo, setConfiarEquipo] = useState(true);
  const [puedeRecordar, setPuedeRecordar] = useState(true);

  useEffect(() => { setSedes([]); setSucursalElegida(''); setDesafio(''); setCodigo(''); setEstadoCodigo('escribiendo'); setConRecuperacion(false); }, [email, password]);

  const entrar = (data: any) => {
    const usuario = data.usuario;
    const portal = usuario?.rol === 'SUPERADMIN' ? portalSuperadmin(window.location.host) : null;
    if (portal) {
      // El panel de superadministrador no se abre en el dominio de una empresa y la sesión no viaja entre dominios.
      setDesafio(''); setCodigo('');
      setIrAlPortal(portal);
      return;
    }
    // La sesión funciona en el portal actual. El slug de la tienda no
    // acredita que exista un dominio, DNS ni certificado para esa empresa.
    setAuth(data.access_token, usuario);
    // Si la empresa exige la verificación en dos pasos y falta activarla, primero va a Seguridad.
    router.push(usuario.dosPasosPendiente ? '/seguridad' : esPerfilMesero(usuario) ? '/mesas' : rutaPorRol(usuario.rol));
  };

  // Segundo paso: el anillo gira mientras se consulta y el sello verde se ve antes de entrar.
  const verificarCodigo = async (valor: string) => {
    if (loading || !desafio) return;
    setLoading(true);
    setError('');
    const animado = !conRecuperacion;
    if (animado) setEstadoCodigo('verificando');
    try {
      const [{ data }] = await Promise.all([
        api.post('/auth/login/2fa', { desafio, codigo: valor.trim().toUpperCase(), recordar: puedeRecordar && confiarEquipo }),
        animado ? pausaAnimacion(1200) : Promise.resolve(),
      ]);
      if (animado) { setEstadoCodigo('correcto'); await pausaAnimacion(1700); }
      if (data.equipoConfianza) guardarMarcaEquipo(email, data.equipoConfianza);
      entrar(data);
    } catch (e: any) {
      if (e?.response?.status === 429) setError('Demasiados códigos incorrectos. Espera 15 minutos.');
      else if (/venció/.test(e?.response?.data?.message || '')) { setDesafio(''); setError('El código venció. Ingresa tu contraseña de nuevo.'); }
      else setError('Código incorrecto. Revisa la app de autenticación o usa un código de recuperación.');
      if (animado) { setEstadoCodigo('error'); setCodigo(''); await pausaAnimacion(500); setEstadoCodigo('escribiendo'); }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (desafio) {
        await verificarCodigo(codigo);
        return;
      }
      const equipo = marcaEquipo(email);
      const { data } = await api.post('/auth/login', { email, password, ...(sucursalElegida ? { sucursalId:Number(sucursalElegida) } : {}), ...(equipo ? { equipo } : {}) });
      if (data.requiere2fa) {
        // Si había marca y aun así pide código, venció o la quitaron: se descarta.
        if (equipo) borrarMarcaEquipo(email);
        setPuedeRecordar(data.recordarEquipo !== false);
        setDesafio(data.desafio);
        setCodigo('');
        setEstadoCodigo('escribiendo');
        return;
      }
      entrar(data);
    } catch (e: any) {
      if (e?.response?.data?.error==='SEDE_REQUERIDA') { setSedes(e.response.data.sedes); setError('Selecciona la sede con la que vas a trabajar.'); }
      else if (e?.response?.data?.error==='SUBSCRIPTION_EXPIRED') setError('La suscripción venció y terminaron los cinco días de plazo. Renueva el pago o contacta a PowerPOS para recuperar el acceso.');
      else setError(e?.response?.status===503 ? 'No se pudo consultar la sede. Intenta nuevamente.' : 'Credenciales inválidas. Verifica tu email y contraseña.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`min-h-screen flex ${claro ? 'bg-orange-50' : 'bg-gray-950'}`}>
      {/* Panel de marca — visible en pantallas medianas en adelante */}
      <div className="hidden lg:flex lg:w-[46%] relative overflow-hidden bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 text-white flex-col justify-between p-12 xl:p-16">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-white/10 blur-3xl animate-pulse" style={{ animationDuration: '6s' }} />
        <div className="absolute bottom-0 left-0 w-72 h-72 rounded-full bg-black/10 blur-3xl animate-pulse" style={{ animationDuration: '8s' }} />
        <div className="relative flex items-center gap-3">
          <img src="/marca/logo-powerpos.png" alt="PowerPOS" className="w-12 h-12 object-contain drop-shadow-lg" />
          <div>
            <h1 className="text-3xl xl:text-4xl font-bold leading-none">
              Power<span className="text-gray-900/80">POS</span>
            </h1>
            <p className="mt-1 text-orange-100 font-medium">Pioneers</p>
          </div>
        </div>
        <div className="relative space-y-8 fade-in-up">
          <h2 className="text-3xl xl:text-4xl font-extrabold leading-tight">
            El sistema que hace crecer tu negocio, de principio a fin.
          </h2>
          <ul className="space-y-5">
            {DESTACADOS.map(({ icon: Icon, texto }) => (
              <li key={texto} className="flex items-start gap-4">
                <span className="mt-0.5 flex-shrink-0 grid place-items-center w-10 h-10 rounded-xl bg-white/15 backdrop-blur">
                  <Icon size={19} />
                </span>
                <p className="text-orange-50 leading-snug">{texto}</p>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-orange-100/80">
          Punto de venta para restaurantes, tiendas y negocios en Colombia.
        </p>
      </div>

      {/* Panel de acceso */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 relative">
        <div className="w-full max-w-md fade-in-up">
          <div className="text-center mb-8 lg:hidden">
            <img src="/marca/logo-powerpos.png" alt="PowerPOS" className="w-16 h-16 object-contain mx-auto mb-3" />
            <h1 className={`text-4xl font-bold mb-2 ${claro ? 'text-gray-900' : 'text-white'}`}>
              Power<span className="text-orange-500">POS</span>
            </h1>
            <p className={claro ? 'text-gray-500' : 'text-gray-400'}>Pioneers — Sistema de punto de venta para tu negocio</p>
          </div>

          <div className="flex justify-end mb-4">
            <button
              type="button"
              onClick={cambiarTema}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                claro ? 'border-gray-300 bg-white text-gray-600 hover:border-orange-400' : 'border-gray-700 bg-gray-900 text-gray-300 hover:border-orange-500'
              }`}
              aria-label={`Cambiar a tema ${claro ? 'oscuro' : 'claro'}`}
            >
              {claro ? <Moon size={16} /> : <Sun size={16} />}
              {claro ? 'Tema oscuro' : 'Tema claro'}
            </button>
          </div>

          <div className={`rounded-2xl p-8 border shadow-xl ${claro ? 'bg-white border-gray-200 shadow-orange-100' : 'bg-gray-900 border-gray-800 shadow-black/40'}`}>
            <div className="flex justify-center mb-5">
              <img src="/marca/logo-powerpos.png" alt="PowerPOS" className="w-20 h-20 object-contain drop-shadow-lg" />
            </div>
            <div className="flex items-center justify-between mb-1">
              <h2 className={`text-2xl font-bold ${claro ? 'text-gray-900' : 'text-white'}`}>Bienvenido</h2>
              <button
                type="button"
                onClick={() => setTecladoVisible((prev) => !prev)}
                title="Teclado en pantalla"
                className={`p-2 rounded-lg border transition-colors ${
                  tecladoVisible
                    ? 'bg-orange-500 border-orange-500 text-white'
                    : claro
                      ? 'bg-gray-100 border-gray-200 text-gray-500 hover:text-orange-600'
                      : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white'
                }`}
              >
                <Keyboard size={18} />
              </button>
            </div>
            <p className={`text-sm mb-6 ${claro ? 'text-gray-500' : 'text-gray-400'}`}>Ingresa tus datos para continuar</p>

            {irAlPortal && (
              <div role="alert" className={`rounded-lg p-4 mb-4 text-sm border ${claro ? 'bg-orange-50 border-orange-200 text-gray-800' : 'bg-orange-500/10 border-orange-500/30 text-gray-200'}`}>
                <p className="font-semibold">La cuenta de superadministrador se usa en el portal general de PowerPOS.</p>
                <p className="mt-1">Este enlace es el de una empresa. Abre el portal e inicia sesión allí con tu usuario y un código nuevo de tu app.</p>
                <a href={irAlPortal} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white hover:bg-orange-600">Ir a {new URL(irAlPortal).host} <ArrowRight size={16} /></a>
              </div>
            )}
            {error && (
              <div className={`rounded-lg p-3 mb-4 text-sm border ${claro ? 'bg-red-50 border-red-200 text-red-600' : 'bg-red-500/10 border-red-500/20 text-red-400'}`}>
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className={`block text-sm font-medium mb-1.5 ${claro ? 'text-gray-700' : 'text-gray-400'}`}>Email</label>
                <div className="relative">
                  <Mail size={17} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${claro ? 'text-gray-400' : 'text-gray-500'}`} />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={() => setCampoActivo('email')}
                    className={`w-full rounded-lg pl-10 pr-4 py-3 border transition-colors focus:outline-none focus:border-orange-500 ${
                      claro ? 'bg-white border-gray-300 text-gray-900 placeholder-gray-400' : 'bg-gray-800 border-gray-700 text-white placeholder-gray-500'
                    }`}
                    placeholder="tu@email.com"
                    required
                  />
                </div>
              </div>

              <div>
                <label className={`block text-sm font-medium mb-1.5 ${claro ? 'text-gray-700' : 'text-gray-400'}`}>Contraseña</label>
                <div className="relative">
                  <Lock size={17} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${claro ? 'text-gray-400' : 'text-gray-500'}`} />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onFocus={() => setCampoActivo('password')}
                    className={`w-full rounded-lg pl-10 pr-4 py-3 border transition-colors focus:outline-none focus:border-orange-500 ${
                      claro ? 'bg-white border-gray-300 text-gray-900 placeholder-gray-400' : 'bg-gray-800 border-gray-700 text-white placeholder-gray-500'
                    }`}
                    placeholder="••••••••"
                    required
                  />
                </div>
              </div>

              {desafio && (conRecuperacion ? (
                <div>
                  <label htmlFor="codigo-2fa" className={`block text-sm font-medium mb-1.5 ${claro ? 'text-gray-700' : 'text-gray-400'}`}>Código de recuperación</label>
                  <input
                    id="codigo-2fa"
                    autoFocus
                    inputMode="text"
                    autoComplete="off"
                    maxLength={11}
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    className={`w-full rounded-lg px-4 py-3 border tracking-widest focus:outline-none focus:border-orange-500 ${claro ? 'bg-white border-gray-300 text-gray-900' : 'bg-gray-800 border-gray-700 text-white'}`}
                    placeholder="ABCDE-12345"
                    required
                  />
                  <button type="button" className="mt-2 text-xs text-orange-500 underline" onClick={() => { setConRecuperacion(false); setCodigo(''); setError(''); }}>Usar el código de la app de autenticación</button>
                </div>
              ) : (
                <div>
                  <CodigoVerificacion
                    id="codigo-2fa"
                    autoFocus
                    claro={claro}
                    valor={codigo}
                    onChange={(v) => { setCodigo(v); if (error) setError(''); }}
                    onCompleto={verificarCodigo}
                    estado={estadoCodigo}
                    ayuda="Escribe o pega los 6 dígitos de tu app de autenticación. Se verifica solo."
                  />
                  <button type="button" className="mt-1 text-xs text-orange-500 underline" disabled={loading} onClick={() => { setConRecuperacion(true); setCodigo(''); setError(''); setEstadoCodigo('escribiendo'); }}>Usar un código de recuperación</button>
                </div>
              ))}
              {desafio && !puedeRecordar && (
                <p className={`text-xs ${claro ? 'text-gray-500' : 'text-gray-400'}`}>Por seguridad, la cuenta de superadministrador pide el código en cada inicio de sesión.</p>
              )}
              {desafio && puedeRecordar && (
                <label className={`flex items-start gap-2 text-sm ${claro ? 'text-gray-700' : 'text-gray-300'}`}>
                  <input type="checkbox" checked={confiarEquipo} onChange={(e) => setConfiarEquipo(e.target.checked)} className="mt-0.5 h-4 w-4 accent-orange-500" />
                  <span>Confiar en este equipo por 30 días<span className={`block text-xs ${claro ? 'text-gray-500' : 'text-gray-500'}`}>No volverá a pedir el código aquí. Desmárcalo en computadores compartidos.</span></span>
                </label>
              )}
              {sedes.length > 0 && <label className="block text-sm">Sede<select required value={sucursalElegida} onChange={e=>setSucursalElegida(e.target.value)} className="mt-2 w-full rounded-lg border border-gray-500 bg-transparent p-3"><option value="">Selecciona una sede</option>{sedes.map(s=><option key={s.id} value={s.id}>{s.empresa} · {s.nombre}</option>)}</select></label>}
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 disabled:opacity-50 text-white font-semibold rounded-lg px-4 py-3.5 transition-all shadow-lg shadow-orange-500/25"
              >
                {loading ? 'Ingresando...' : (<>{desafio ? 'Verificar código' : 'Ingresar'} <ArrowRight size={17} /></>)}
              </button>
            </form>
          </div>

          <address className={`not-italic text-center text-sm mt-6 space-y-1 ${claro ? 'text-gray-600' : 'text-gray-400'}`}>
            <p>¿Quieres PowerPOS en tu negocio? <a className="font-medium text-orange-500 underline-offset-2 hover:underline" href="mailto:ventas@correo.powerpospioneers.com">ventas@correo.powerpospioneers.com</a></p>
            <p>Otras consultas: <a className="font-medium text-orange-500 underline-offset-2 hover:underline" href="mailto:hola@correo.powerpospioneers.com">hola@correo.powerpospioneers.com</a></p>
          </address>

          <p className={`text-center text-xs mt-4 ${claro ? 'text-gray-400' : 'text-gray-600'}`}>
            © {new Date().getFullYear()} PowerPOS Pioneers · Colombia
          </p>
        </div>
      </div>

      {tecladoVisible && (
        <TouchKeyboard
          titulo={campoActivo === 'email' ? 'Escribiendo: Email' : 'Escribiendo: Contraseña'}
          value={campoActivo === 'email' ? email : password}
          onChange={campoActivo === 'email' ? setEmail : setPassword}
          onClose={() => setTecladoVisible(false)}
        />
      )}
    </div>
  );
}
