"use client";
import { useState } from "react";
import { FileText, UserRound, Wallet, Files } from "lucide-react";
import DialogoSistema from "./DialogoSistema";
import { EtiquetaEstado, SinDatos } from "./ResumenVisual";
type Registro = {
  id: string;
  estado: string;
  tipo: string;
  datos: Record<string, any>;
};
const dinero = (n: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP" }).format(
    (n || 0) / 100,
  );
export default function FichaEmpleado({
  empleado,
  pagos,
  contratos,
  historicos,
  onCerrar,
  onEditar,
  onLeer,
  ocupado,
}: {
  empleado: Registro;
  pagos: Registro[];
  contratos: Registro[];
  historicos: Registro[];
  onCerrar: () => void;
  onEditar: () => void;
  onLeer: (id: string) => void;
  ocupado: boolean;
}) {
  const [vista, setVista] = useState("datos");
  const propios = (registros: Registro[]) =>
    registros.filter((r) => r.datos.empleadoId === empleado.id);
  const pagosPropios = propios(pagos),
    contratosPropios = propios(contratos),
    historia = propios(historicos);
  const d = empleado.datos;
  const documentos = [...contratosPropios, ...pagosPropios];
  const listado = (registros: Registro[]) =>
    registros.length ? (
      <div className="space-y-3">
        {registros.map((r) => (
          <article className="pp-pedido-card" key={r.id}>
            <div className="pp-pedido-meta">
              <strong>
                {r.tipo === "PAGO"
                  ? `Pago · ${dinero(r.datos.montoCentavos)}`
                  : `Contrato · ${r.datos.tipo || r.tipo}`}
              </strong>
              <EtiquetaEstado
                tono={r.estado === "CONFIRMADO" ? "verde" : "neutro"}
              >
                {r.estado.replaceAll("_", " ")}
              </EtiquetaEstado>
            </div>
            <p className="my-2 text-sm text-gray-400">
              {r.datos.fechaPago || r.datos.inicio}
              {r.datos.desde &&
                ` · Periodo ${r.datos.desde} a ${r.datos.hasta}`}
            </p>
            <button
              type="button"
              className="pp-button"
              disabled={ocupado}
              onClick={() => onLeer(r.id)}
            >
              <FileText size={16} />
              Leer PDF
            </button>
          </article>
        ))}
      </div>
    ) : (
      <SinDatos
        titulo="No hay documentos en esta sección"
        descripcion="Los registros que crees para esta persona aparecerán aquí."
      />
    );
  return (
    <DialogoSistema
      titulo={d.nombre}
      ancho="grande"
      ocupado={ocupado}
      onCancelar={onCerrar}
    >
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500/10 font-bold text-orange-400">
          {String(d.nombre)
            .split(" ")
            .slice(0, 2)
            .map((n) => n[0])
            .join("")}
        </span>
        <div>
          <p className="font-semibold">{d.cargo}</p>
          <p className="text-sm text-gray-400">{d.email}</p>
        </div>
        <EtiquetaEstado
          tono={empleado.estado === "ACTIVO" ? "verde" : "neutro"}
        >
          {empleado.estado.replaceAll("_", " ")}
        </EtiquetaEstado>
      </div>
      <nav
        className="pp-tabs mb-5"
        role="tablist"
        aria-label="Expediente del empleado"
      >
        {(
          [
            ["datos", "Datos", UserRound],
            ["contratos", "Contratos", FileText],
            ["pagos", "Pagos", Wallet],
            ["documentos", "Documentos", Files],
          ] as const
        ).map(([id, nombre, Icon]) => (
          <button
            type="button"
            role="tab"
            aria-selected={vista === id}
            key={id}
            onClick={() => setVista(id)}
          >
            <Icon size={16} />
            {nombre}
          </button>
        ))}
      </nav>
      <section role="tabpanel">
        {vista === "datos" && (
          <>
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                ["Identificación", d.identificacion],
                ["Ingreso", d.ingreso],
                ["Cargo", d.cargo],
                ["Salario básico mensual", dinero(d.salarioCentavos)],
                ["Frecuencia de pago", d.frecuencia],
                ["EPS", d.eps],
                ["Fondo de pensiones", d.fondoPensiones],
                ["Banco de nómina", d.cuentaNomina?.banco],
                ["Lugar de trabajo", d.lugarServicio],
                ["Domicilio", d.domicilio],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl border border-gray-800 p-3"
                >
                  <dt className="text-xs text-gray-400">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-semibold">
                    {value || "Sin registrar"}
                  </dd>
                </div>
              ))}
            </dl>
            {d.funciones && (
              <div className="mt-4 rounded-xl border border-gray-800 p-4">
                <h3 className="font-semibold">Funciones</h3>
                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-400">
                  {d.funciones}
                </p>
              </div>
            )}
          </>
        )}
        {vista === "contratos" && listado(contratosPropios)}
        {vista === "pagos" && (
          <>
            <p className="mb-4 text-sm text-gray-400">
              Comprobantes y estados de recepción. Un pago registrado no
              equivale a una confirmación del empleado.
            </p>
            {listado(pagosPropios)}
            {historia.length > 0 && (
              <div className="mt-6 space-y-3">
                <h3 className="font-semibold">
                  Pagos históricos con recursos del dueño
                </h3>
                <p className="text-xs text-gray-400">
                  Solo historial declarado; estos registros no descuentan dinero
                  de las finanzas actuales.
                </p>
                {historia.map((r) => (
                  <article className="pp-pedido-card" key={r.id}>
                    <strong>{dinero(r.datos.montoCentavos)}</strong>
                    <p className="text-sm text-gray-400">
                      {r.datos.desde} a {r.datos.hasta} · Pagado el{" "}
                      {r.datos.fechaPago}
                    </p>
                    <p className="text-xs text-gray-400">
                      {r.datos.dueno} · {r.estado.replaceAll("_", " ")}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
        {vista === "documentos" && (
          <>
            <p className="mb-4 text-sm text-gray-400">
              Contratos y comprobantes conservados en el expediente de esta
              persona. Las plantillas y políticas de la empresa se administran
              en su sección propia.
            </p>
            {listado(documentos)}
          </>
        )}
      </section>
      <div className="pp-dialog-actions">
        <button
          type="button"
          className="pp-button"
          disabled={ocupado}
          onClick={onCerrar}
        >
          Cerrar
        </button>
        <button
          type="button"
          className="pp-button pp-button-primary"
          disabled={ocupado}
          onClick={onEditar}
        >
          Editar datos del empleado
        </button>
      </div>
    </DialogoSistema>
  );
}
