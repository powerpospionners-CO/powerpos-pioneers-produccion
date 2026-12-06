import { Banknote, MapPin, MessageCircle, Navigation, Phone } from 'lucide-react';

// Botones para el domiciliario: abrir la dirección en Google Maps o Waze, llamar o escribir
// al cliente, y recordar cuánto cobrar cuando paga en efectivo.

export function numeroWhatsapp(telefono: string) {
  const d = telefono.replace(/\D/g, '');
  if (/^3\d{9}$/.test(d)) return `57${d}`;
  if (/^573\d{9}$/.test(d)) return d;
  return /^\s*\+/.test(telefono) && /^[1-9]\d{10,14}$/.test(d) ? d : null;
}

export function destinoMapa(p: { direccion?: string | null; zona?: string | null; ciudad?: string | null }) {
  const partes = [p.direccion, p.zona && !/^recoger|^mesa /i.test(p.zona) ? p.zona : null, p.ciudad, 'Colombia'].filter(Boolean);
  return partes.join(', ');
}

const enlace = 'inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition active:scale-[0.97]';

export default function ContactoEntrega({ pedido, dinero }: { pedido: any; dinero: (n: number | string) => string }) {
  const telefono: string = pedido.telefono || '';
  const llamar = telefono.replace(/[^\d+]/g, '');
  const whatsapp = telefono ? numeroWhatsapp(telefono) : null;
  const destino = pedido.direccion ? encodeURIComponent(destinoMapa(pedido)) : '';
  const efectivo = pedido.metodoPago === 'EFECTIVO' && !pedido.pagoBold;
  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        {destino && (
          <>
            <a href={`https://www.google.com/maps/search/?api=1&query=${destino}`} target="_blank" rel="noopener noreferrer" className={`${enlace} border-blue-500/40 text-blue-200 hover:bg-blue-500/10`}>
              <MapPin size={15} /> Google Maps
            </a>
            <a href={`https://waze.com/ul?q=${destino}&navigate=yes`} target="_blank" rel="noopener noreferrer" className={`${enlace} border-sky-500/40 text-sky-200 hover:bg-sky-500/10`}>
              <Navigation size={15} /> Waze
            </a>
          </>
        )}
        {llamar.length >= 7 && (
          <a href={`tel:${llamar}`} className={`${enlace} border-gray-600 text-gray-200 hover:bg-gray-800`}>
            <Phone size={15} /> Llamar
          </a>
        )}
        {whatsapp && (
          <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" className={`${enlace} border-green-500/40 text-green-300 hover:bg-green-500/10`}>
            <MessageCircle size={15} /> WhatsApp
          </a>
        )}
      </div>
      {efectivo && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          <Banknote size={16} className="shrink-0" /> Cobrar <strong className="text-amber-100">{dinero(pedido.total)}</strong> en efectivo. Lleva cambio.
        </p>
      )}
    </div>
  );
}
