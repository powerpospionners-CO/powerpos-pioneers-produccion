import { aplicarDatosLegales, bloquesLegales } from '@/lib/legalPowerpos';

/** Cuerpo de un documento legal publicado: títulos, párrafos y viñetas, sin interpretar HTML. */
export default function DocumentoLegalVista({ texto, datos, nivel = 'pagina' }: { texto: string; datos: Record<string, any>; nivel?: 'pagina' | 'modal' }) {
  const bloques = bloquesLegales(aplicarDatosLegales(texto, datos));
  return <div className={nivel === 'modal' ? 'space-y-3 text-sm leading-relaxed text-slate-200' : 'space-y-4'}>
    {bloques.map((b, i) => b.tipo === 'ul'
      ? <ul key={i} className="list-disc pl-6 space-y-1 leading-relaxed">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
      : b.tipo === 'h2' ? <h3 key={i} className={nivel === 'modal' ? 'pt-2 text-base font-bold text-white' : 'text-lg font-bold pt-2'}>{b.texto}</h3>
      : b.tipo === 'h3' ? <h4 key={i} className="font-semibold">{b.texto}</h4>
      : <p key={i} className="leading-relaxed">{b.texto}</p>)}
  </div>;
}

/** Cómo pedir acceso, corrección o eliminación de datos personales. */
export function SolicitudesDatos({ correo }: { correo?: string }) {
  return <>
    <p className="my-3">Para acceso, corrección, retiro de autorización o eliminación, describe tu solicitud al responsable. No adjuntes contraseñas ni documentos sensibles sin que se verifique su necesidad. Los datos sujetos a conservación legal no se borran automáticamente. Si eres cliente o trabajador de una empresa que usa PowerPOS, dirige tu solicitud a esa empresa.</p>
    {correo && <a className="underline" href={`mailto:${correo}?subject=Solicitud%20sobre%20mis%20datos%20personales`}>Contactar al responsable</a>}
  </>;
}
