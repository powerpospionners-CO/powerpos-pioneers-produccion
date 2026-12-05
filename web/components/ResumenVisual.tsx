import type { ReactNode } from "react";

export function CabeceraSeccion({
  etiqueta,
  titulo,
  descripcion,
  acciones,
}: {
  etiqueta?: string;
  titulo: string;
  descripcion?: string;
  acciones?: ReactNode;
}) {
  return (
    <div className="pp-page-heading">
      <div>
        {etiqueta && <p className="pp-eyebrow">{etiqueta}</p>}
        <h1>{titulo}</h1>
        {descripcion && <p className="pp-description">{descripcion}</p>}
      </div>
      {acciones && <div className="pp-heading-actions">{acciones}</div>}
    </div>
  );
}
export function Indicador({
  titulo,
  valor,
  detalle,
  tono = "neutro",
}: {
  titulo: string;
  valor: ReactNode;
  detalle?: string;
  tono?: "neutro" | "verde" | "naranja" | "azul";
}) {
  return (
    <article className={`pp-stat pp-stat-${tono}`}>
      <p>{titulo}</p>
      <strong>{valor}</strong>
      {detalle && <small>{detalle}</small>}
    </article>
  );
}
export function SinDatos({
  titulo,
  descripcion,
  accion,
}: {
  titulo: string;
  descripcion?: string;
  accion?: ReactNode;
}) {
  return (
    <div className="pp-empty">
      <span aria-hidden="true">◇</span>
      <h3>{titulo}</h3>
      {descripcion && <p>{descripcion}</p>}
      {accion}
    </div>
  );
}
export function EtiquetaEstado({
  children,
  tono = "neutro",
}: {
  children: ReactNode;
  tono?: "neutro" | "verde" | "ambar" | "rojo" | "azul";
}) {
  return <span className={`pp-badge pp-badge-${tono}`}>{children}</span>;
}
