"use client";
import { useEffect, useRef, useState } from "react";
import "./codigo-verificacion.css";

export type EstadoCodigo = "escribiendo" | "verificando" | "correcto" | "error";
const LARGO = 6;

/** Espera para que la animación se vea completa; si el equipo pide menos movimiento no espera. */
export function pausaAnimacion(ms: number) {
  const reducir = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return new Promise<void>((r) => setTimeout(r, reducir ? 0 : ms));
}

type Props = {
  id: string;
  valor: string;
  onChange: (v: string) => void;
  /** Se llama una sola vez cuando se completan los seis dígitos. */
  onCompleto?: (codigo: string) => void;
  estado?: EstadoCodigo;
  claro?: boolean;
  autoFocus?: boolean;
  etiqueta?: string;
  ayuda?: string;
};

// Seis cajas que, al completar el código, forman un anillo, giran mientras se verifica,
// se ponen verdes y se juntan en un sello. Un solo campo real debajo mantiene pegar,
// el autollenado del celular, el teclado numérico y los lectores de pantalla.
export default function CodigoVerificacion({ id, valor, onChange, onCompleto, estado = "escribiendo", claro, autoFocus, etiqueta = "Código de verificación", ayuda }: Props) {
  const campo = useRef<HTMLInputElement>(null);
  const [foco, setFoco] = useState(false);
  const ultimoEnviado = useRef("");
  const ocupado = estado === "verificando" || estado === "correcto";

  useEffect(() => {
    if (valor.length < LARGO) ultimoEnviado.current = "";
    else if (valor.length === LARGO && ultimoEnviado.current !== valor && estado === "escribiendo") {
      ultimoEnviado.current = valor;
      onCompleto?.(valor);
    }
  }, [valor, estado, onCompleto]);

  useEffect(() => {
    if (estado === "error") campo.current?.focus();
  }, [estado]);

  const activo = Math.min(valor.length, LARGO - 1);
  const mensaje = estado === "verificando" ? "Verificando el código…" : estado === "correcto" ? "Código verificado" : "";

  return (
    <div className={`otp otp-${estado}${claro ? " otp-claro" : ""}`}>
      <label htmlFor={id} className="otp-etiqueta">{etiqueta}</label>
      <div className="otp-escenario" onClick={() => !ocupado && campo.current?.focus()}>
        <input
          ref={campo}
          id={id}
          className="otp-campo"
          autoFocus={autoFocus}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={LARGO}
          required
          readOnly={ocupado}
          aria-describedby={ayuda ? `${id}-ayuda` : undefined}
          value={valor}
          onFocus={() => setFoco(true)}
          onBlur={() => setFoco(false)}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, LARGO))}
        />
        <svg className="otp-aro" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="64" /></svg>
        <span className="otp-centro" aria-hidden="true" />
        <div className="otp-rueda" aria-hidden="true">
          {Array.from({ length: LARGO }, (_, i) => (
            <span
              key={i}
              className={`otp-caja${valor[i] ? " otp-llena" : ""}${foco && !ocupado && i === activo ? " otp-activa" : ""}`}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className="otp-digito">{valor[i] || (foco && !ocupado && i === activo ? <i className="otp-cursor" /> : "")}</span>
            </span>
          ))}
        </div>
        <span className="otp-sello" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>
        <span className="otp-chispas" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ "--k": i } as React.CSSProperties} />)}
        </span>
      </div>
      <p className="otp-estado" role="status" aria-live="polite">{mensaje}</p>
      {ayuda && <p id={`${id}-ayuda`} className="otp-ayuda">{ayuda}</p>}
    </div>
  );
}
