import "./experiencia-tienda.css";

// Ruta animada del pedido: la moto avanza hasta el paso actual y, en camino, rueda sobre la vía.
export default function RutaPedido({ pasos, actual }: { pasos: readonly (readonly [string, string])[]; actual: number }) {
  const ultimo = pasos.length - 1;
  const avance = Math.max(0, Math.min(actual, ultimo)) / ultimo;
  const enCamino = pasos[actual]?.[0] === "EN_CAMINO";
  const entregado = actual >= ultimo;
  return (
    <div className={`rp-ruta${enCamino ? " rp-en-camino" : ""}${entregado ? " rp-entregado" : ""}`} style={{ "--avance": avance } as React.CSSProperties} aria-hidden="true">
      <span className="rp-via"><i /></span>
      {pasos.map(([clave], i) => <span key={clave} className={`rp-punto${i <= actual ? " rp-hecho" : ""}`} style={{ left: `${(i / ultimo) * 100}%` }} />)}
      <span className="rp-destino">
        <svg viewBox="0 0 24 24"><path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" /></svg>
      </span>
      <span className="rp-moto">
        <svg viewBox="0 0 64 40">
          <circle className="rp-rueda" cx="13" cy="30" r="8" />
          <circle className="rp-rueda" cx="51" cy="30" r="8" />
          <path className="rp-chasis" d="M13 30 24 18h14l6 12M38 18l5-8h7M30 18v-6h-9" />
          <rect className="rp-caja" x="17" y="4" width="14" height="11" rx="2" />
        </svg>
        <span className="rp-humo"><i /><i /><i /></span>
      </span>
    </div>
  );
}
