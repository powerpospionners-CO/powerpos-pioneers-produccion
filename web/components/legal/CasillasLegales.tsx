"use client";

// Dos autorizaciones independientes, nunca premarcadas, cada una con su documento al lado.
// El servidor exige aceptaTerminos y aceptaPrivacidad por separado y guarda la evidencia.
export type EstadoCasillas = { aceptaTerminos: boolean; aceptaPrivacidad: boolean };
export const casillasVacias: EstadoCasillas = { aceptaTerminos: false, aceptaPrivacidad: false };

export default function CasillasLegales({
  valor,
  onChange,
  terminosHref,
  privacidadHref,
  responsable,
  finalidad,
  claseEtiqueta = "store-check",
  claseEnlace,
}: {
  valor: EstadoCasillas;
  onChange: (v: EstadoCasillas) => void;
  terminosHref: string;
  privacidadHref: string;
  responsable: string;
  /** Para qué se usan los datos, por ejemplo "atender y entregar este pedido". */
  finalidad: string;
  claseEtiqueta?: string;
  claseEnlace?: string;
}) {
  const enlace = (href: string, texto: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className={claseEnlace}>
      {texto}
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </a>
  );
  return (
    <fieldset className="legal-checks" style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
      <legend className="sr-only">Autorizaciones requeridas</legend>
      <label className={claseEtiqueta}>
        <input
          type="checkbox"
          name="aceptaTerminos"
          required
          checked={valor.aceptaTerminos}
          onChange={(e) => onChange({ ...valor, aceptaTerminos: e.target.checked })}
        />
        <span>
          He leído y acepto los {enlace(terminosHref, "términos y condiciones")} de {responsable}.
        </span>
      </label>
      <label className={claseEtiqueta}>
        <input
          type="checkbox"
          name="aceptaPrivacidad"
          required
          checked={valor.aceptaPrivacidad}
          onChange={(e) => onChange({ ...valor, aceptaPrivacidad: e.target.checked })}
        />
        <span>
          Autorizo a {responsable} a tratar mis datos para {finalidad}, según su {enlace(privacidadHref, "política de privacidad")}.
        </span>
      </label>
    </fieldset>
  );
}
