'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import api from '@/lib/api';

type Ticket = {
  anchoPapel: 58 | 80;
  logo: boolean;
  qr: 'tienda' | 'enlace' | 'opinion' | 'ninguno';
  qrEnlace: string;
  qrLeyenda: string;
  resenaGoogle?: string;
  mensajeFinal: string;
  mensajeFe: boolean;
};
type Linea =
  | { tipo: 'texto'; texto: string; negrita?: boolean; grande?: boolean }
  | { tipo: 'qr'; datos: string; leyenda: string }
  | { tipo: 'logo' };
type Vista = { ancho: number; logo: string | null; lineas: Linea[]; trailer: boolean };

function CodigoQr({ datos }: { datos: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let vivo = true;
    QRCode.toDataURL(datos, { margin: 2, width: 220, errorCorrectionLevel: 'M' })
      .then((u) => vivo && setSrc(u))
      .catch(() => vivo && setSrc(''));
    return () => { vivo = false; };
  }, [datos]);
  return src ? <img src={src} alt="Código QR del recibo" className="mx-auto my-2 h-28 w-28 [image-rendering:pixelated]" /> : null;
}

/** El papel térmico: mismo ancho en columnas que la impresora, letra doble donde la impresora la usa. */
function Papel({ vista }: { vista: Vista }) {
  return (
    <div className="mx-auto rounded-sm bg-[#fbfaf7] px-3 py-4 text-black shadow-[0_10px_30px_rgba(0,0,0,.35)]" style={{ width: `calc(${vista.ancho}ch + 1.5rem)` }}>
      <div className="font-mono text-[12px] leading-[1.35]" style={{ width: `${vista.ancho}ch` }}>
        {vista.trailer && <p className="mb-2 whitespace-normal rounded bg-amber-100 p-2 font-sans text-[11px] text-amber-900">El Trailer conserva su recibo propio. Aquí ves cómo quedan el mensaje final y el código QR que se le agregan al final.</p>}
        {vista.lineas.map((l, i) => {
          if (l.tipo === 'logo') return vista.logo ? <img key={i} src={vista.logo} alt="" className="mx-auto mb-1 max-h-16 max-w-[70%] object-contain grayscale contrast-200" /> : null;
          if (l.tipo === 'qr') return <div key={i} className="text-center"><CodigoQr datos={l.datos} />{l.leyenda && <p className="whitespace-pre-wrap">{l.leyenda}</p>}</div>;
          return (
            <pre key={i} className={`m-0 whitespace-pre ${l.negrita ? 'font-bold' : ''} ${l.grande ? 'text-[24px] leading-[1.2]' : ''}`}>{l.texto || ' '}</pre>
          );
        })}
      </div>
    </div>
  );
}

export default function ReciboClienteConfig() {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [guardado, setGuardado] = useState<Ticket | null>(null);
  const [tiendaPublicada, setTiendaPublicada] = useState(false);
  const [vista, setVista] = useState<Vista | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [guardando, setGuardando] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    api.get('/impresion/ticket/configuracion')
      .then(({ data }) => { setTicket(data.ticket); setGuardado(data.ticket); setTiendaPublicada(!!data.tiendaPublicada); })
      .catch(() => setTicket(null));
  }, []);

  // La vista previa se pide al servidor: es el mismo diseño que sale en la impresora.
  useEffect(() => {
    if (!ticket) return;
    const id = ++pedido.current;
    const t = setTimeout(() => {
      api.post('/impresion/ticket/vista-previa', ticket)
        .then(({ data }) => { if (id === pedido.current) { setVista(data); setMensaje((m) => (m.startsWith('⚠') ? '' : m)); } })
        .catch((e) => { if (id === pedido.current) setMensaje('⚠ ' + (e?.response?.data?.message || 'No se pudo armar la vista previa')); });
    }, 350);
    return () => clearTimeout(t);
  }, [ticket]);

  if (!ticket) return null;
  const cambiar = (c: Partial<Ticket>) => { setTicket({ ...ticket, ...c }); setMensaje(''); };
  const cambios = JSON.stringify(ticket) !== JSON.stringify(guardado);
  const guardar = async () => {
    setGuardando(true);
    setMensaje('');
    try {
      const { data } = await api.patch('/impresion/ticket/configuracion', ticket);
      setTicket(data.ticket);
      setGuardado(data.ticket);
      setMensaje('✅ Guardado. El próximo recibo ya sale así.');
    } catch (e: any) {
      setMensaje('⚠ ' + (e?.response?.data?.message || 'No se pudo guardar'));
    } finally {
      setGuardando(false);
    }
  };
  const campo = 'w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none';

  return (
    <div className="mt-4 rounded-xl border border-gray-800 bg-gray-900 p-6">
      <h3 className="mb-1 font-semibold text-white">Recibo del cliente</h3>
      <p className="mb-5 text-sm text-gray-400">Así sale el ticket de cada venta. La vista previa usa una venta de ejemplo.</p>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-2 text-sm text-gray-300">Ancho del papel</legend>
            <div className="flex gap-2">
              {([58, 80] as const).map((a) => (
                <button key={a} type="button" onClick={() => cambiar({ anchoPapel: a })}
                  className={`rounded-lg border px-4 py-2 text-sm ${ticket.anchoPapel === a ? 'border-orange-500 bg-orange-500/15 text-orange-300' : 'border-gray-700 text-gray-300 hover:border-gray-500'}`}>
                  {a} mm
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">Mide el rollo de tu impresora: 58 mm es el pequeño y 80 mm el grande.</p>
          </fieldset>

          <label className="flex items-center gap-3 text-sm text-gray-200">
            <input type="checkbox" checked={ticket.logo} onChange={(e) => cambiar({ logo: e.target.checked })} />
            Imprimir el logo
          </label>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm text-gray-300">Código QR al final</legend>
            {([
              ['tienda', 'Abre mi tienda en línea', tiendaPublicada ? 'Para que el cliente vuelva a pedir desde el celular.' : 'Tu tienda en línea no está publicada: el código no se imprimirá hasta que la publiques.'],
              ['opinion', 'Pide calificar la visita', 'El cliente da de 1 a 5 estrellas. Las quejas te llegan en privado (Panel del dueño → Opiniones) y a todos se les invita a dejar reseña en Google.'],
              ['enlace', 'Abre otro enlace', 'Instagram, WhatsApp, reseñas de Google o lo que quieras.'],
              ['ninguno', 'Sin código QR', ''],
            ] as const).map(([valor, texto, ayuda]) => (
              <label key={valor} className="flex gap-3 text-sm text-gray-200">
                <input type="radio" name="qr-recibo" className="mt-1" checked={ticket.qr === valor} onChange={() => cambiar({ qr: valor })} />
                <span>{texto}{ayuda && <span className="block text-xs text-gray-500">{ayuda}</span>}</span>
              </label>
            ))}
            {ticket.qr === 'enlace' && (
              <input className={campo} type="url" inputMode="url" placeholder="https://instagram.com/tunegocio" value={ticket.qrEnlace} onChange={(e) => cambiar({ qrEnlace: e.target.value })} />
            )}
            {ticket.qr === 'opinion' && (
              <label className="block text-sm text-gray-300">
                Enlace para dejar reseña en Google (opcional)
                <input className={`${campo} mt-1`} type="url" inputMode="url" placeholder="https://g.page/r/…/review" value={ticket.resenaGoogle || ''} onChange={(e) => cambiar({ resenaGoogle: e.target.value })} />
                <span className="mt-1 block text-xs text-gray-500">En tu Perfil de Empresa de Google toca «Pedir reseñas» y copia el enlace.</span>
              </label>
            )}
            {ticket.qr !== 'ninguno' && (
              <label className="block text-sm text-gray-300">
                Texto junto al código
                <input className={`${campo} mt-1`} maxLength={60} value={ticket.qrLeyenda} onChange={(e) => cambiar({ qrLeyenda: e.target.value })} />
              </label>
            )}
          </fieldset>

          <label className="block text-sm text-gray-300">
            Mensaje final
            <textarea className={`${campo} mt-1 min-h-[84px]`} maxLength={240} rows={3}
              placeholder={'Síguenos en Instagram @tunegocio\nAbrimos de lunes a sábado, 8 a. m. a 8 p. m.'}
              value={ticket.mensajeFinal} onChange={(e) => cambiar({ mensajeFinal: e.target.value.split('\n').slice(0, 4).join('\n') })} />
            <span className="mt-1 block text-xs text-gray-500">Hasta 4 líneas: horario, redes, clave del WiFi, una promoción… Si lo dejas vacío sale “Vuelva pronto”.</span>
          </label>

          <label className="flex items-center gap-3 text-sm text-gray-200">
            <input type="checkbox" checked={ticket.mensajeFe} onChange={(e) => cambiar({ mensajeFe: e.target.checked })} />
            Bendición corta al final (cambia en cada recibo)
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button type="button" disabled={!cambios || guardando} onClick={() => void guardar()}
              className="rounded-lg bg-orange-500 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-40">
              {guardando ? 'Guardando…' : 'Guardar recibo'}
            </button>
            {cambios && guardado && <button type="button" className="text-sm text-gray-400 hover:text-white" onClick={() => setTicket(guardado)}>Descartar cambios</button>}
          </div>
          {mensaje && <p className={`text-sm ${mensaje.startsWith('✅') ? 'text-green-400' : 'text-red-400'}`}>{mensaje}</p>}
        </div>
        <div className="overflow-x-auto rounded-xl bg-gray-950 p-4">
          {vista ? <Papel vista={vista} /> : <p className="p-8 text-sm text-gray-500">Preparando la vista previa…</p>}
        </div>
      </div>
    </div>
  );
}
