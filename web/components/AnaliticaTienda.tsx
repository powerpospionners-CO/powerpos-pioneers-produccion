"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import {paginaMedible} from "../lib/privacidadMedicion";

// Los ID ya llegan validados por la API; se revalidan antes de insertarlos en un script.
const GA = /^G-[A-Z0-9]{4,15}$/;
const PIXEL = /^\d{8,20}$/;

export function idsAnalitica(config: {
  googleAnalyticsId?: string;
  metaPixelId?: string;
}) {
  const ga = config.googleAnalyticsId || "";
  const pixel = config.metaPixelId || "";
  return { ga: GA.test(ga) ? ga : "", pixel: PIXEL.test(pixel) ? pixel : "" };
}

export default function AnaliticaTienda({
  slug,
  googleAnalyticsId,
  metaPixelId,
  privacidadHref,
}: {
  slug: string;
  googleAnalyticsId?: string;
  metaPixelId?: string;
  privacidadHref?: string;
}) {
  const { ga, pixel } = idsAnalitica({ googleAnalyticsId, metaPixelId });
  const clave = `analitica:v2:${slug}:${ga}:${pixel}`;
  const [medible, setMedible] = useState(false);
  // La tienda solo ejecuta scripts firmados: los de medición usan la misma firma que los de Next.
  const [nonce] = useState(() => typeof document === "undefined" ? undefined : document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || undefined);
  const [decision, setDecision] = useState<"si" | "no" | "pendiente" | null>(
    null,
  );
  useEffect(() => {
    setMedible(paginaMedible(window.location.href, document.referrer));
    let guardada: string | null = null;
    try {
      guardada = localStorage.getItem(clave);
    } catch {
      /* Sin almacenamiento se vuelve a preguntar en cada visita. */
    }
    setDecision(guardada === "si" || guardada === "no" ? guardada : "pendiente");
  }, [clave]);
  useEffect(() => {
    const abrir = () => setDecision('pendiente');
    window.addEventListener('powerpos:preferencias-cookies', abrir);
    return () => window.removeEventListener('powerpos:preferencias-cookies', abrir);
  }, []);
  if (!medible) return null;
  const decidir = (valor: "si" | "no") => {
    try {
      localStorage.setItem(clave, valor);
    } catch {
      /* La decisión se respeta durante esta visita. */
    }
    setDecision(valor);
    if (valor === 'no') {
      // Un script que ya se ejecutó no se descarga al desmontarlo. Revocar exige recarga.
      (window as any)['ga-disable-' + ga] = true;
      try { (window as any).fbq?.('consent', 'revoke'); } catch {}
      const nombres = document.cookie.split(';').map(c => c.split('=')[0].trim()).filter(n => /^(_ga|_gid|_gat|_fbp|_fbc)(_|$)/.test(n));
      const partes = location.hostname.split('.');
      for (const nombre of nombres) {
        document.cookie = `${nombre}=; Max-Age=0; path=/`;
        for (let i=0;i<partes.length-1;i++) document.cookie = `${nombre}=; Max-Age=0; path=/; domain=.${partes.slice(i).join('.')}`;
      }
      if ((window as any).gtag || (window as any).fbq || document.querySelector('script[src*="googletagmanager.com"]')) location.reload();
    }
  };
  return (
    <>
      {decision === "si" && ga && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${ga}`}
            strategy="afterInteractive"
            nonce={nonce}
          />
          <Script id="analitica-ga" strategy="afterInteractive" nonce={nonce}>
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}',{page_location:window.location.origin+window.location.pathname,page_referrer:document.referrer.split(/[?#]/)[0]});`}
          </Script>
        </>
      )}
      {decision === "si" && pixel && (
        <Script id="analitica-pixel" strategy="afterInteractive" nonce={nonce}>
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('set','autoConfig',false,'${pixel}');fbq('init','${pixel}');fbq('track','PageView');`}
        </Script>
      )}
      {decision === "pendiente" && (
        <div
          className="cookie-consent"
          role="dialog"
          aria-live="polite"
          aria-label="Uso de cookies de medición"
        >
          <p>
            {ga || pixel ? "La medición opcional de Google o Meta solo se activa si la aceptas. Rechazarla no impide comprar." : "Esta tienda utiliza almacenamiento necesario para el carrito, la seguridad y tus preferencias. No tiene medición opcional configurada."}
            {privacidadHref && (
              <>
                {" "}
                <Link prefetch={false} href={privacidadHref}>
                  Política de privacidad
                </Link>
              </>
            )}
          </p>
          <div>
            <button
              type="button"
              className="button text"
              onClick={() => decidir("no")}
            >
              {ga || pixel ? "Solo necesarias" : "Entendido"}
            </button>
            {(ga || pixel) && <button
              type="button"
              className="button primary"
              onClick={() => decidir("si")}
            >
              Aceptar medición
            </button>}
          </div>
        </div>
      )}
    </>
  );
}
