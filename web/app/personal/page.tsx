"use client";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import SeguridadSocial from "@/components/SeguridadSocial";
import SelectorArchivoPersonal from "@/components/SelectorArchivoPersonal";
import AlertaSistema from "@/components/AlertaSistema";
import { iniciarGuardado, terminarCarga } from "@/lib/cargas";
import api from "@/lib/api";
import AuthGuard from "@/components/AuthGuard";
import Navbar from "@/components/Navbar";
import FichaEmpleado from "@/components/FichaEmpleado";
import CalendarioPersonal from "@/components/CalendarioPersonal";
import { CabeceraSeccion, Indicador, SinDatos } from "@/components/ResumenVisual";
import DocumentosEmpresa from "@/components/DocumentosEmpresa";
import CatalogoConceptosNomina from "@/components/CatalogoConceptosNomina";
import AportesNomina from "@/components/AportesNomina";
import PrimaServicios from "@/components/PrimaServicios";
import PagoNomina from "@/components/PagoNomina";
import EditorContratos from "@/components/EditorContratos";
import { useAuthStore } from "@/store/authStore";

type Registro = {
  copia?: string;
  comprobanteCorreo?: string;
  id: string;
  tipo: string;
  estado: string;
  datos: Record<string, any>;
}; // Las estructuras documentales provienen del expediente cifrado.
type Campo = {
  name: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
  value?: string | boolean;
  optional?: boolean;
  sugerencias?: string[];
};
const money = (n: number) =>
  new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP" }).format(
    (n || 0) / 100,
  );
const estado = (s: string) => s.replaceAll("_", " ");
const hoy = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const boton =
  "rounded-lg bg-orange-600 px-4 py-2 text-white disabled:opacity-40";
const control =
  "w-full rounded-lg border border-gray-700 bg-gray-950 p-2 text-white";
function Formulario({
  title,
  campos,
  onSubmit,
  submitLabel = "Guardar",
}: {
  title: string;
  submitLabel?: string;
  campos: Campo[];
  onSubmit: (d: Record<string, any>) => Promise<void>;
}) {
  const operacion = useRef("");
  const [subidas, setSubidas] = useState(0);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget),
      d: Record<string, any> = {};
    setBusy(true);
    setError("");
    const proceso = iniciarGuardado();
    try {
      for (const c of campos) {
        const v = fd.get(c.name);
        if (c.type === "checkbox") d[c.name] = v === "on";
        else if (c.type === "file") {
          if (!v && !c.optional)
            throw Error(
              `Selecciona y termina de subir el documento: ${c.label}`,
            );
          d[c.name] = v || undefined;
        } else d[c.name] = v || undefined;
      }
      operacion.current ||= crypto.randomUUID();
      d.idempotencia = operacion.current;
      await onSubmit(d);
      operacion.current = "";
    } catch (e: any) {
      setError(
        String(e.response?.data?.message || e.message || "No se pudo guardar"),
      );
    } finally {
      terminarCarga(proceso);
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-gray-800 bg-gray-900 p-5"
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      <fieldset
        disabled={busy || subidas > 0}
        className="grid gap-4 md:grid-cols-2"
      >
        {campos.map((c) => (
          <label
            key={c.name}
            className={
              c.type === "textarea" || c.type === "checkbox"
                ? "md:col-span-2 text-sm"
                : "text-sm"
            }
          >
            {c.type === "checkbox" ? (
              <span className="flex gap-3">
                <input
                  name={c.name}
                  type="checkbox"
                  required={!c.optional}
                  defaultChecked={c.value === true}
                />
                {c.label}
              </span>
            ) : (
              <>
                {c.label}
                {c.type === "textarea" ? (
                  <textarea
                    className={control}
                    name={c.name}
                    required={!c.optional}
                    defaultValue={String(c.value || "")}
                    rows={4}
                  />
                ) : c.options ? (
                  <select
                    className={control}
                    name={c.name}
                    required={!c.optional}
                    defaultValue={String(c.value || "")}
                  >
                    <option value="">Selecciona</option>
                    {c.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : c.type === "file" ? (
                  <SelectorArchivoPersonal
                    name={c.name}
                    required={!c.optional}
                    className={control}
                    onOcupado={(ocupado) =>
                      setSubidas((n) => Math.max(0, n + (ocupado ? 1 : -1)))
                    }
                  />
                ) : (
                  <input
                    className={control}
                    name={c.name}
                    type={c.type || "text"}
                    list={c.sugerencias ? `lista-${c.name}` : undefined}
                    required={!c.optional}
                    defaultValue={String(c.value || "")}
                    step={c.type === "number" ? "0.01" : undefined}
                    min={c.type === "number" ? "0" : undefined}
                    autoComplete={
                      c.type === "password" ? "current-password" : undefined
                    }
                  />
                )}
              </>
            )}
            {c.sugerencias && (
              <datalist id={`lista-${c.name}`}>
                {c.sugerencias.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            )}
          </label>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <button className={boton} disabled={busy || subidas > 0}>
        {subidas > 0
          ? "Subiendo documento…"
          : busy
            ? "Guardando…"
            : submitLabel}
      </button>
    </form>
  );
}
// Importe en pesos como lo escribe la gente: "$ 711.750", "711.750,50" o "711750".
// El punto es separador de miles y la coma, de decimales (salvo que separe miles).
const conceptosIniciales = () => [
  { tipo: "DEVENGADO", nombre: "Salario básico", codigo: "SAL001", unidad: "DIA", monto: "", fundamento: "", soporteId: "" },
];

// Días de nómina con meses de 30 días: del 16 al 30 o al 31 son 15, un mes completo son 30.
function diasComerciales(desde: string, hasta: string) {
  const [a1, m1, d1] = desde.split("-").map(Number), [a2, m2, d2] = hasta.split("-").map(Number);
  const finDeMes = new Date(Date.UTC(a2, m2, 0)).getUTCDate() === d2;
  const dias = (a2 - a1) * 360 + (m2 - m1) * 30 + (finDeMes ? 30 : Math.min(d2, 30)) - Math.min(d1, 30) + 1;
  return Math.max(0, Math.min(dias, 30));
}

function importeCop(valor: unknown) {
  const texto = String(valor ?? "").replace(/[^\d.,]/g, "");
  // "70036.20" (como lo calcula el asistente de aportes) ya es un número con decimales.
  if (/^\d+\.\d{1,2}$/.test(texto)) return texto;
  const limpio = texto.replace(/\./g, "");
  const partes = limpio.split(",");
  // Una sola coma con uno o dos dígitos detrás es decimal; si no, también es separador de miles.
  return partes.length === 2 && partes[1].length <= 2 ? `${partes[0]}.${partes[1]}` : partes.join("");
}

export default function Personal() {
  return (
    <AuthGuard>
      <Contenido />
    </AuthGuard>
  );
}
function Contenido() {
  const usuario = useAuthStore((s) => s.usuario),
    [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [mensaje, setMensaje] = useState(""),
    [tab, setTab] = useState("empleados"),
    [avisoPlantilla, setAvisoPlantilla] = useState<Registro | null>(null),
    [editar, setEditar] = useState<Registro | null>(null),
    [ficha, setFicha] = useState<Registro | null>(null),
    [buscarEmpleado, setBuscarEmpleado] = useState(""),
    [accion, setAccion] = useState<Registro | null>(null),
    [historial, setHistorial] = useState<any>(null),
    [ocupado, setOcupado] = useState(false),
    [conceptos, setConceptos] = useState<any[]>(conceptosIniciales),
    [editandoPeriodo, setEditandoPeriodo] = useState<Registro | null>(null);
  // Carga un periodo (pagado o no) en el formulario para corregirlo.
  function abrirEdicionPeriodo(p: Registro) {
    setEditandoPeriodo(p);
    setConceptos((p.datos.conceptos || []).map((c: any) => ({
      tipo: c.tipo, nombre: c.nombre, codigo: c.codigo || "", unidad: c.unidad || "", cantidad: c.cantidad === undefined ? "" : String(c.cantidad),
      monto: (c.montoCentavos / 100).toFixed(2).replace(/\.00$/, ""), fundamento: c.fundamento || "", soporteId: c.soporteId || "",
      ...(c.codigoLegal ? { codigoLegal: c.codigoLegal, baseCotizacion: (c.baseCotizacionCentavos / 100).toFixed(2) } : {}),
    })));
    setMensaje("");
    document.getElementById("formulario-periodo")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function cerrarEdicionPeriodo() {
    setEditandoPeriodo(null);
    setConceptos(conceptosIniciales());
  }
  const cargar = useCallback(async () => {
    try {
      setData((await api.get("/personal")).data);
      setError("");
    } catch (e: any) {
      setError(
        String(e.response?.data?.message || "No fue posible cargar Personal"),
      );
    }
  }, []);
  useEffect(() => {
    if (usuario?.rol === "ADMIN_EMPRESA") void cargar();
  }, [cargar, usuario?.rol]);
  async function guardar(ruta: string, d: Record<string, any>, patch = false) {
    setMensaje("");
    await (patch ? api.patch(ruta, d) : api.post(ruta, d));
    setMensaje("Guardado.");
    setEditar(null);
    setAccion(null);
    await cargar();
  }
  async function ejecutar(
    fn: () => Promise<any>,
    ok = "Operación completada.",
  ) {
    setOcupado(true);
    setMensaje("");
    setError("");
    try {
      await fn();
      setMensaje(ok);
      await cargar();
    } catch (e: any) {
      setError(String(e.response?.data?.message || e.message));
    } finally {
      setOcupado(false);
    }
  }
  async function descargar(id: string, tipo = "paquete") {
    const r = await api.get(`/personal/${id}/${tipo}`, {
        responseType: "blob",
      }),
      url = URL.createObjectURL(r.data),
      a = document.createElement("a");
    a.href = url;
    a.download =
      tipo === "documento" ? "documento.pdf" : "documento-laboral.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const empleados: Registro[] = data?.empleados || [],
    periodos: Registro[] = data?.periodos || [],
    pagos: Registro[] = data?.pagos || [],
    plantillas: Registro[] = data?.plantillas || [],
    contratos: Registro[] = data?.contratos || [];
  const opciones = empleados.map((e) => ({
    value: e.id,
    label: e.datos.nombre + (e.estado === "RETIRADO" ? " (retirado)" : ""),
  }));
  const camposEmpleado: Campo[] = [
    { name: "nombre", label: "Nombre completo", value: editar?.datos.nombre },
    {
      name: "identificacion",
      label: "Identificación",
      value: editar?.datos.identificacion,
    },
    {
      name: "cargo",
      label: "Cargo",
      value: editar?.datos.cargo,
      sugerencias: data?.cargosEmpresa || [],
    },
    {
      name: "email",
      label: "Correo personal del empleado (él debe controlarlo)",
      type: "email",
      value: editar?.datos.email,
    },
    {
      name: "ingreso",
      label: "Fecha real de ingreso",
      type: "date",
      value: editar?.datos.ingreso,
    },
    {
      name: "salario",
      label: "Salario básico mensual COP (sin auxilio de transporte)",
      type: "number",
      value: editar ? String(editar.datos.salarioCentavos / 100) : "",
    },
    {
      name: "frecuencia",
      label: "Frecuencia de pago",
      options: ["QUINCENAL", "MENSUAL", "SEMANAL"].map((value) => ({
        value,
        label: value,
      })),
      value: editar?.datos.frecuencia,
    },
    {
      name: "domicilio",
      label: "Domicilio del empleado (para completar contratos)",
      optional: true,
      value: editar?.datos.domicilio,
    },
    {
      name: "funciones",
      label:
        "Funciones específicas (para contratos; si está vacío se usa la plantilla)",
      type: "textarea",
      optional: true,
      value: editar?.datos.funciones,
    },
    {
      name: "lugarServicio",
      label:
        "Lugar de trabajo del empleado (opcional si usa el de la plantilla)",
      optional: true,
      value: editar?.datos.lugarServicio,
    },
    {
      name: "eps",
      label: "EPS del empleado",
      optional: true,
      value: editar?.datos.eps,
    },
    {
      name: "fondoPensiones",
      label: "Fondo de pensiones del empleado",
      optional: true,
      value: editar?.datos.fondoPensiones,
    },
    {
      name: "banco",
      label: "Banco de la cuenta de nómina (ejemplo: Davivienda)",
      optional: true,
      value: editar?.datos.cuentaNomina?.banco,
    },
    {
      name: "tipoCuenta",
      label: "Tipo de cuenta de nómina",
      optional: true,
      value: editar?.datos.cuentaNomina?.tipo,
      options: [
        { value: "AHORROS", label: "Ahorros" },
        { value: "CORRIENTE", label: "Corriente" },
      ],
    },
    {
      name: "numeroCuenta",
      label: "Número de cuenta del empleado (se guarda cifrado)",
      optional: true,
      value: editar?.datos.cuentaNomina?.numero,
    },
    {
      name: "activo",
      label: "Empleado activo",
      type: "checkbox",
      optional: true,
      value: editar ? editar.estado === "ACTIVO" : true,
    },
  ];
  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gray-950 p-4 text-gray-100 md:p-8">
        <div className="mx-auto max-w-6xl space-y-5">
          <CabeceraSeccion etiqueta="Equipo de trabajo" titulo="Personal y pagos" descripcion="Empleados, contratos y comprobantes reunidos en expedientes privados de esta sede." />
          {usuario?.rol !== "ADMIN_EMPRESA" ? (
            <p role="alert">
              Solo el administrador de la empresa puede acceder a estos
              expedientes.
            </p>
          ) : (
            <>
              {error && <AlertaSistema tipo="error">{error}</AlertaSistema>}
              {mensaje && <AlertaSistema tipo="exito">{mensaje}</AlertaSistema>}
              {data && (
                <>
                  <div className="grid gap-3 sm:grid-cols-3"><Indicador titulo="Empleados activos" valor={empleados.filter(e=>e.estado==='ACTIVO').length} detalle="Expedientes de esta sede" tono="azul"/><Indicador titulo="Contratos registrados" valor={contratos.length} detalle="Consulta su estado en cada expediente"/><Indicador titulo="Pagos registrados" valor={pagos.length} detalle="Los estados indican la recepción del empleado" tono="verde"/></div>
                  <div className="rounded-lg border border-amber-700 bg-amber-950/30 p-4 text-sm">
                    Nómina electrónica DIAN: <strong>sin conectar</strong>. Los
                    comprobantes internos no acreditan transmisión DIAN. Los
                    conceptos deben revisarse con el responsable de nómina y los
                    contratos con asesoría jurídica.{" "}
                    {!data.correoConfigurado && (
                      <p className="mt-2">
                        Correo institucional pendiente de configurar: aún no se
                        pueden enviar invitaciones ni códigos.
                      </p>
                    )}
                  </div>
                  <nav
                    aria-label="Secciones de Personal"
                    className="pp-tabs"
                    role="tablist"
                  >
                    {[
                      ["empleados", "Empleados"],
                      ["agenda", "Calendario y novedades"],
                      ["pagos", "Periodos y pagos"],
                      ["seguridad", "Seguridad social"],
                      ["contratos", "Contratos"],
                      ["config", "Privacidad"],
                      ["afiliaciones", "Configuración laboral"],
                      ["plantillas", "Plantillas y políticas"],
                    ].map(([v, l]) => (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={tab===v}
                        key={v}
                        className={
                          tab === v
                            ? boton
                            : "rounded-lg border border-gray-700 px-4 py-2"
                        }
                        onClick={() => {
                          setTab(v);
                          setAccion(null);
                          setHistorial(null);
                        }}
                      >
                        {l}
                      </button>
                    ))}
                  </nav>
                  {tab === "agenda" && <CalendarioPersonal empleados={empleados} periodos={data.periodos || []} contratos={contratos} />}
                  {tab === "plantillas" && (
                    <DocumentosEmpresa
                      empleados={empleados}
                      config={data.config}
                      onCambio={cargar}
                      onUsarAviso={(r) => {
                        setAvisoPlantilla(r);
                        setTab("config");
                      }}
                    />
                  )}
                  {tab === "config" && (
                    <section className="space-y-4">
                      <p>
                        Vincula el aviso resumido con la política completa.
                        Puedes crearla o cargarla en{" "}
                        <button
                          type="button"
                          className="text-orange-300 underline"
                          onClick={() => setTab("plantillas")}
                        >
                          Plantillas y políticas
                        </button>
                        . Usa una versión adoptada del sistema o un enlace
                        externo HTTPS.
                      </p>
                      {data.config?.politicaId && (
                        <button
                          type="button"
                          className="text-orange-300 underline"
                          onClick={() =>
                            void ejecutar(async () => {
                              const r = await api.get(
                                `/personal/documentos-empresa/${data.config.politicaId}/pdf`,
                                { responseType: "blob" },
                              );
                              const u = URL.createObjectURL(r.data);
                              const a = document.createElement("a");
                              a.href = u;
                              a.download = "politica-completa.pdf";
                              a.click();
                              setTimeout(() => URL.revokeObjectURL(u), 30000);
                            })
                          }
                        >
                          Consultar política completa vinculada
                        </button>
                      )}
                      {(data.politicas || [])
                        .filter(
                          (p: Registro) =>
                            p.id === data.config?.politicaId &&
                            p.datos.publicada,
                        )
                        .map((p: any) => (
                          <p key={p.id} className="break-all">
                            Enlace público de la política:{" "}
                            <a
                              className="text-orange-300 underline"
                              href={`${String(api.defaults.baseURL).replace(/\/$/, "")}/personal-politicas/${p.empresaId}/${p.sucursalId}/${p.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >{`${String(api.defaults.baseURL).replace(/\/$/, "")}/personal-politicas/${p.empresaId}/${p.sucursalId}/${p.id}`}</a>
                          </p>
                        ))}
                      {data.config?.enlacePolitica && (
                        <a
                          className="block text-orange-300 underline"
                          href={data.config.enlacePolitica}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Consultar política completa en su enlace externo
                        </a>
                      )}
                      <Formulario
                        key={`${data.config?.version || "config"}-${avisoPlantilla?.id || ""}`}
                        title="Aviso de privacidad del empleador"
                        campos={[
                          {
                            name: "responsable",
                            label: "Razón social y responsable del tratamiento",
                            value:
                              avisoPlantilla?.datos.responsable ||
                              data.config?.responsable,
                          },
                          {
                            name: "correo",
                            label:
                              "Correo para consultas, correcciones y reclamaciones",
                            type: "email",
                            value:
                              avisoPlantilla?.datos.correo ||
                              data.config?.correo,
                          },
                          {
                            name: "politica",
                            label:
                              "Aviso revisado: finalidades laborales, derechos, canal de atención, acceso, conservación y entrega de copias",
                            type: "textarea",
                            value:
                              avisoPlantilla?.datos.contenido ||
                              data.config?.politica,
                          },
                          {
                            name: "politicaId",
                            label:
                              "Política completa del sistema (versión adoptada)",
                            optional: true,
                            value: data.config?.politicaId,
                            options: (data.politicas || []).map(
                              (p: Registro) => ({
                                value: p.id,
                                label: `${p.datos.nombre} · ${p.datos.versionEtiqueta}`,
                              }),
                            ),
                          },
                          {
                            name: "enlacePolitica",
                            label:
                              "O enlace externo HTTPS a la política completa (deja vacío si elegiste una política del sistema)",
                            type: "url",
                            optional: true,
                            value: data.config?.enlacePolitica,
                          },
                          {
                            name: "acepta",
                            label:
                              "He revisado el aviso aplicable a mi empresa y brindaré una alternativa en papel, sin impedir la contratación.",
                            type: "checkbox",
                          },
                        ]}
                        onSubmit={(d) => guardar("/personal/configuracion", d)}
                      />
                      <p className="text-sm text-gray-400">
                        Esta revisión es del administrador. No firma ni autoriza
                        el tratamiento en nombre del empleado. La política y su
                        versión se incluyen en las nuevas invitaciones privadas.
                      </p>
                    </section>
                  )}
                  {tab === "empleados" && (
                    <div className="grid gap-6 lg:grid-cols-2">
                      <section className="space-y-3">
                        <h2 className="text-xl font-semibold">
                          Empleados de la sede
                        </h2>
                        <label className="block text-sm text-gray-400">Buscar empleado<input value={buscarEmpleado} onChange={e=>setBuscarEmpleado(e.target.value)} className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-900 p-3" placeholder="Nombre, identificación o cargo"/></label>
                        {!empleados.length && <SinDatos titulo="Comienza con tu equipo" descripcion="Configura Privacidad y registra a tu primer empleado con el formulario de esta página."/>}
                        {empleados.filter(e=>[e.datos.nombre,e.datos.identificacion,e.datos.cargo].join(' ').toLocaleLowerCase('es-CO').includes(buscarEmpleado.toLocaleLowerCase('es-CO'))).map(e=><article className="pp-pedido-card" key={e.id}><div className="pp-pedido-meta"><strong>{e.datos.nombre}</strong><span className="pp-badge">{estado(e.estado)}</span></div><p className="mt-2 text-sm">{e.datos.cargo}</p><p className="mt-1 break-words text-sm text-gray-400">{e.datos.email}</p><div className="pp-actions mt-4"><button type="button" className="pp-button pp-button-primary" onClick={()=>setFicha(e)}>Abrir expediente</button><button type="button" className="pp-button" onClick={()=>setEditar(e)}>Editar datos</button></div></article>)}
                        {editar && (
                          <button type="button" onClick={() => setEditar(null)}>
                            Cancelar edición
                          </button>
                        )}
                      </section>
                      <Formulario
                        key={editar?.id || "nuevo"}
                        title={
                          editar ? "Editar empleado" : "Registrar empleado"
                        }
                        campos={camposEmpleado}
                        onSubmit={(d) =>
                          guardar(
                            `/personal/empleados${editar ? "/" + editar.id : ""}`,
                            d,
                            !!editar,
                          )
                        }
                      />
                    </div>
                  )}
                  {tab === "pagos" && (
                    <>
                      <div className="grid gap-6 lg:grid-cols-2">
                        <section id="formulario-periodo" className="scroll-mt-4 space-y-4">
                          {editandoPeriodo && <div role="status" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm text-amber-100">
                            <p>Editando el periodo de <b>{editandoPeriodo.datos.empleado.nombre}</b> del {editandoPeriodo.datos.desde} al {editandoPeriodo.datos.hasta}.</p>
                            {editandoPeriodo.datos.pagadoCentavos > 0 && <p className="mt-1">Ya se le pagaron {money(editandoPeriodo.datos.pagadoCentavos)}. Si el neto sube (por ejemplo al agregar un bono), la diferencia queda pendiente y la pagas con «Registrar pago». El comprobante ya enviado no cambia.</p>}
                            <button type="button" className="mt-2 underline" onClick={cerrarEdicionPeriodo}>Cancelar edición</button>
                          </div>}
                          <h2 className="text-xl">Conceptos del periodo</h2>
                          <p className="text-sm text-gray-400">Los comprobantes PDF se abren con el documento de identidad del empleado, sin puntos, espacios ni guiones. El correo explica cómo abrirlos sin mostrar su número.</p>
                          <p className="text-sm text-gray-400">
                            Valores del periodo, no del mes completo. Incluye
                            las novedades, aportes y retenciones que determine
                            el responsable de nómina. No se calculan
                            automáticamente, salvo los aportes preparados con el asistente de abajo.
                          </p>
                          <CatalogoConceptosNomina catalogo={data.catalogoNomina} onGuardado={cargar} />
                          <AportesNomina conceptos={conceptos.map((c) => ({ ...c, monto: importeCop(c.monto) }))} onAplicar={(aportes) => setConceptos((cs) => [
                            ...cs.filter((c: any) => !c.codigoLegal), ...aportes,
                          ])} />
                          <p className="text-sm font-semibold">Devengado: {money(conceptos.filter(c => c.tipo === "DEVENGADO").reduce((n, c) => n + Math.round(Number(c.monto || 0) * 100), 0))} · Deducciones: {money(conceptos.filter(c => c.tipo === "DEDUCCION").reduce((n, c) => n + Math.round(Number(c.monto || 0) * 100), 0))} · Neto: {money(conceptos.reduce((n, c) => n + (c.tipo === "DEVENGADO" ? 1 : -1) * Math.round(Number(c.monto || 0) * 100), 0))}</p>
                          {!conceptos.some(c => c.tipo === "DEDUCCION") && <p role="alert" className="text-sm text-amber-300">Este período no tiene deducciones. El comprobante mostrará cero. Revisa salud, pensión y las demás deducciones aplicables antes de guardarlo.</p>}
                          {conceptos.map((c, i) => (
                            <div
                              key={i}
                              className="space-y-2 rounded-lg border border-gray-700 p-3"
                            >
                              <label className="block text-sm">Concepto del catálogo
                                <select className={control} value={c.codigo || ""} disabled={!!c.codigoLegal} onChange={e => {
                                  const elegido = data.catalogoNomina?.conceptos.find((item: any) => item.codigo === e.target.value);
                                  setConceptos(cs => cs.map((item, j) => j === i ? { ...item, codigo: elegido?.codigo || "", nombre: elegido?.nombre || "", tipo: elegido?.tipo || item.tipo, unidad: elegido?.unidad || "", cantidad: "" } : item));
                                }}>
                                  <option value="">Concepto manual / seleccionar</option>
                                  {(data.catalogoNomina?.conceptos || []).filter((item: any) => item.activo && (!item.codigoLegal || item.codigo === c.codigo)).map((item: any) => <option key={item.codigo} value={item.codigo}>{item.codigo} · {item.nombre}</option>)}
                                </select>
                              </label>
                              {c.unidad && !c.codigoLegal && <label className="block text-sm">{c.unidad === "HORA" ? "Horas" : c.unidad === "DIA" ? "Días" : "Unidades"} del concepto (opcional)
                                <input className={control} type="number" min="0" max="99999" step="0.001" value={c.cantidad || ""} onChange={e => setConceptos(cs => cs.map((item, j) => j === i ? { ...item, cantidad: e.target.value } : item))} />
                                <span className="text-xs text-gray-400">Se imprime en Hora/Día; el importe COP se registra por separado.</span>
                              </label>}
                              <label>
                                Tipo
                                <select
                                  className={control}
                                  value={c.tipo}
                                  disabled={!!(c as any).codigoLegal || !!c.codigo}
                                  onChange={(e) =>
                                    setConceptos((cs) =>
                                      cs.map((x, j) =>
                                        j === i
                                          ? { ...x, tipo: e.target.value }
                                          : x,
                                      ),
                                    )
                                  }
                                >
                                  <option>DEVENGADO</option>
                                  <option>DEDUCCION</option>
                                </select>
                              </label>
                              {(
                                [
                                  "nombre",
                                  "monto",
                                  ...(c.tipo === "DEDUCCION"
                                    ? ["fundamento"]
                                    : []),
                                ] as const
                              ).map((k) => (
                                <label className="block" key={k}>
                                  {k === "monto"
                                    ? "Importe COP"
                                    : k === "nombre"
                                      ? "Concepto"
                                      : "Fundamento legal o autorización expresa"}
                                  <input
                                    className={control}
                                    value={c[k as keyof typeof c]}
                                    readOnly={!!(c as any).codigoLegal || (k === "nombre" && !!c.codigo)}
                                    onChange={(e) =>
                                      setConceptos((cs) =>
                                        cs.map((x, j) =>
                                          j === i
                                            ? { ...x, [k]: k === "monto" ? importeCop(e.target.value) : e.target.value }
                                            : x,
                                        ),
                                      )
                                    }
                                  />
                                </label>
                              ))}
                              {c.tipo === "DEDUCCION" && !(c as any).codigoLegal && (
                                <label className="block">
                                  Soporte PDF de la deducción
                                  <input
                                    type="file"
                                    accept="application/pdf"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f)
                                        void ejecutar(async () => {
                                          const fd = new FormData();
                                          fd.append("archivo", f);
                                          const r = await api.post(
                                            "/personal/archivos",
                                            fd,
                                            {
                                              headers: {
                                                "Content-Type":
                                                  "multipart/form-data",
                                              },
                                            },
                                          );
                                          setConceptos((cs) =>
                                            cs.map((x, j) =>
                                              j === i
                                                ? { ...x, soporteId: r.data.id }
                                                : x,
                                            ),
                                          );
                                        }, "Soporte adjuntado.");
                                    }}
                                  />
                                  {c.soporteId && <span> Adjuntado</span>}
                                </label>
                              )}
                              <button
                                type="button"
                                className="text-red-300"
                                onClick={() =>
                                  setConceptos((cs) =>
                                    cs.filter((_, j) => j !== i),
                                  )
                                }
                              >
                                Quitar concepto
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            className={boton}
                            onClick={() =>
                              setConceptos((cs) => [
                                ...cs,
                                {
                                  tipo: "DEVENGADO",
                                  nombre: "",
                                  monto: "",
                                  fundamento: "",
                                  soporteId: "",
                                },
                              ])
                            }
                          >
                            Agregar concepto
                          </button>
                        </section>
                        <Formulario
                          key={editandoPeriodo?.id || "nuevo-periodo"}
                          title={editandoPeriodo ? "Guardar cambios del periodo" : "Crear periodo revisado"}
                          submitLabel={editandoPeriodo ? "Guardar cambios" : "Guardar"}
                          campos={[
                            {
                              name: "empleadoId",
                              label: "Empleado",
                              options: editandoPeriodo ? opciones.filter((o) => o.value === editandoPeriodo.datos.empleadoId) : opciones,
                              value: editandoPeriodo?.datos.empleadoId,
                            },
                            { name: "desde", label: "Desde", type: "date", value: editandoPeriodo?.datos.desde },
                            { name: "hasta", label: "Hasta", type: "date", value: editandoPeriodo?.datos.hasta },
                            {
                              name: "fechaProgramada",
                              label: "Fecha programada del pago",
                              type: "date",
                              value: editandoPeriodo?.datos.fechaProgramada,
                            },
                            {
                              name: "revisado",
                              label:
                                "El responsable de nómina revisó los conceptos, novedades y fundamentos de cada deducción.",
                              type: "checkbox",
                            },
                          ]}
                          onSubmit={async (d) => {
                            const sinImporte = conceptos.find((c) => !(Number(importeCop(c.monto)) > 0));
                            if (sinImporte) {
                              // Salario básico vacío: se propone el proporcional a los días del periodo y se pide revisarlo.
                              const empleado = empleados.find((e) => e.id === d.empleadoId);
                              const dias = d.desde && d.hasta ? diasComerciales(d.desde, d.hasta) : 0;
                              if (sinImporte.codigo === "SAL001" && empleado?.datos.salarioCentavos && dias > 0) {
                                const valor = Math.round((empleado.datos.salarioCentavos / 100) * dias / 30);
                                setConceptos((cs) => cs.map((c) => (c === sinImporte ? { ...c, monto: String(valor), cantidad: String(dias) } : c)));
                                throw Error(`Calculamos el salario básico de ${dias} días: ${money(valor * 100)}. Revísalo en los conceptos de arriba y vuelve a guardar.`);
                              }
                              throw Error(`Escribe el importe de "${sinImporte.nombre || "un concepto"}" en los conceptos de arriba.`);
                            }
                            const cuerpo = { ...d, conceptos: conceptos.map((c) => ({ ...c, monto: importeCop(c.monto) })) };
                            if (editandoPeriodo) {
                              await guardar(`/personal/periodos/${editandoPeriodo.id}`, cuerpo, true);
                              cerrarEdicionPeriodo();
                            } else await guardar("/personal/periodos", cuerpo);
                          }}
                        />
                      </div>
                      <section className="space-y-4 rounded-xl border border-gray-700 p-5">
                        <h2 className="text-xl font-semibold">Pagos históricos con dinero del dueño</h2>
                        <p className="text-gray-400">Solo historial de pagos ya realizados con recursos personales. No descuenta caja, bancos ni saldos actuales; no genera gastos, cuentas por pagar ni aportes de capital en Finanzas. No constituye confirmación del empleado.</p>
                        <Formulario title="Registrar pago anterior" submitLabel="Guardar en el historial" campos={[
                          {name:"empleadoId",label:"Empleado",options:opciones},
                          {name:"desde",label:"Inicio del periodo",type:"date"},
                          {name:"hasta",label:"Fin del periodo",type:"date"},
                          {name:"fechaPago",label:"Fecha real en que recibió el dinero",type:"date"},
                          {name:"monto",label:"Valor realmente entregado (COP)",type:"number"},
                          {name:"dueno",label:"Nombre del dueño que pagó"},
                          {name:"medio",label:"Medio del pago realizado",options:[{value:"EFECTIVO",label:"Efectivo"},{value:"TRANSFERENCIA",label:"Transferencia"}]},
                          {name:"soporteId",label:"Soporte del pago (opcional)",type:"file",optional:true},
                          {name:"observacion",label:"Observaciones o detalle de descuentos realmente realizados",optional:true},
                          {name:"confirmado",label:"Confirmo que este pago ya se realizó con dinero personal del dueño y debe quedar únicamente en el historial, sin afectar las finanzas actuales.",type:"checkbox"},
                        ]} onSubmit={d=>guardar("/personal/pagos/historicos",d)} />
                        {(data?.pagosHistoricos || []).map((r:Registro)=><article key={r.id} className="rounded-lg border border-gray-700 p-4">
                          <strong>{r.datos.empleado}</strong><p>{r.datos.desde} al {r.datos.hasta} · {money(r.datos.montoCentavos)}</p>
                          <p>Pagado el {r.datos.fechaPago} · {r.datos.medio} · Recursos de {r.datos.dueno}</p>
                          <p className="text-sm text-gray-400">Histórico declarado · Sin movimiento financiero · Registrado el {String(r.datos.registradoEn || "").slice(0,10)}</p>
                          {r.datos.observacion && <p>{r.datos.observacion}</p>}
                        </article>)}
                      </section>
                      <PrimaServicios empleados={empleados} periodos={periodos} onGuardar={(d, id) => guardar(id ? `/personal/primas/${id}` : "/personal/primas", d, !!id)} />
                      <div className="grid gap-6 lg:grid-cols-2">
                        <PagoNomina
                          periodos={periodos}
                          empleados={empleados}
                          onRegistrado={async (mensaje) => {
                            setMensaje(mensaje);
                            await cargar();
                          }}
                        />
                        <section className="space-y-3">
                          <h2 className="text-xl">Saldo por periodo</h2>
                          {periodos.map((p) => (
                            <article
                              className="rounded-lg border border-gray-800 p-3"
                              key={p.id}
                            >
                              <strong>{p.datos.empleado.nombre}</strong>
                              <p>
                                {p.datos.tipoPeriodo === "PRIMA" ? "Prima · " : "Nómina · "}{p.datos.desde} al {p.datos.hasta}
                              </p>
                              <p>
                                Neto {money(p.datos.totalCentavos)} · registrado{" "}
                                {money(p.datos.pagadoCentavos)} · saldo{" "}
                                {money(
                                  p.datos.totalCentavos -
                                    p.datos.pagadoCentavos,
                                )}
                              </p>
                              {p.datos.tipoPeriodo !== "PRIMA" && p.datos.cuentaNetoId && <button type="button" className="pp-button mt-2" onClick={() => abrirEdicionPeriodo(p)}>Editar periodo</button>}
                              {p.datos.cuentaNetoId && <p className="mt-2 text-sm text-gray-400">Cuenta del neto #{p.datos.cuentaNetoId}. Deducciones por entregar: {(p.datos.cuentasDeduccionesIds || []).length ? "#" + p.datos.cuentasDeduccionesIds.join(", #") : "sin deducciones registradas"}. <a className="text-orange-300 underline" href="/administracion">Revisar cuentas por pagar</a></p>}
                            </article>
                          ))}
                        </section>
                      </div>
                    </>
                  )}
                  {tab === "seguridad" && <SeguridadSocial />}
                  {tab === "afiliaciones" && (
                    <section className="space-y-4">
                      <p>
                        Registra las entidades a las que el empleador afilia a
                        su personal. La EPS y el fondo de pensiones se registran
                        por separado en cada empleado.
                      </p>
                      <Formulario
                        key={JSON.stringify(data.afiliacionesEmpresa || {})}
                        title="Afiliaciones del empleador"
                        campos={[
                          {
                            name: "cajaCompensacion",
                            label:
                              "Caja de compensación familiar del empleador",
                            optional: true,
                            value: data.afiliacionesEmpresa?.cajaCompensacion,
                          },
                          {
                            name: "arl",
                            label: "ARL del empleador",
                            optional: true,
                            value: data.afiliacionesEmpresa?.arl,
                          },
                        ]}
                        onSubmit={(d) =>
                          guardar("/personal/afiliaciones-empresa", d)
                        }
                      />
                    </section>
                  )}
                  {tab === "contratos" && (
                    <>
                      <EditorContratos
                        empleados={empleados}
                        onEmitido={cargar}
                      />
                      <details className="rounded-xl border border-gray-700 p-4">
                        <summary className="cursor-pointer font-semibold">
                          Cargar plantillas o contratos externos en PDF
                        </summary>
                        <div className="grid gap-6 lg:grid-cols-2">
                          <Formulario
                            title="Subir plantilla revisada"
                            campos={[
                              {
                                name: "nombre",
                                label: "Nombre y versión de la plantilla",
                              },
                              {
                                name: "archivoId",
                                label: "Plantilla original PDF (hasta 5 MB)",
                                type: "file",
                              },
                              {
                                name: "revisadaPor",
                                label:
                                  "Nombre del asesor jurídico que la revisó",
                              },
                              {
                                name: "revisadaEn",
                                label: "Fecha real de revisión",
                                type: "date",
                              },
                              {
                                name: "alcance",
                                label:
                                  "Alcance de revisión y condiciones de uso",
                                type: "textarea",
                              },
                              {
                                name: "revisada",
                                label:
                                  "La plantilla fue revisada jurídicamente; subirla no genera un contrato firmado.",
                                type: "checkbox",
                              },
                            ]}
                            onSubmit={(d) => guardar("/personal/plantillas", d)}
                          />
                          <section className="space-y-3">
                            <h2 className="text-xl">Plantillas revisadas</h2>
                            {plantillas.map((p) => (
                              <article
                                className="rounded-lg border border-gray-800 p-4"
                                key={p.id}
                              >
                                <strong>{p.datos.nombre}</strong>
                                <p>
                                  {p.datos.revisadaPor} · {p.datos.revisadaEn}
                                </p>
                                <button
                                  type="button"
                                  className="text-orange-400 underline"
                                  onClick={() =>
                                    void ejecutar(() =>
                                      descargar(p.id, "documento"),
                                    )
                                  }
                                >
                                  Descargar original
                                </button>
                              </article>
                            ))}
                            <p className="text-sm text-gray-400">
                              Completa el PDF para cada empleado y haz revisar
                              su texto antes de cargarlo. La firma registrará la
                              fecha real; no se puede firmar retroactivamente ni
                              hacer renunciar al trabajador a sus derechos.
                            </p>
                          </section>
                        </div>
                        <p
                          className="my-4 rounded-lg border border-orange-700 p-4"
                          role="note"
                        >
                          Este formulario conserva el PDF tal como lo cargas.
                          Seleccionar al empleado no reemplaza campos como{" "}
                          {"{{trabajador_nombre}}"} dentro del archivo. Para
                          completar sus datos automáticamente, utiliza el
                          generador de contratos de arriba. Si cargas un PDF
                          externo, debe contener ya el nombre, la identificación
                          y todas las condiciones individuales, sin campos
                          pendientes.
                        </p>
                        <Formulario
                          title="Registrar contrato completo revisado"
                          campos={[
                            {
                              name: "empleadoId",
                              label: "Empleado",
                              options: opciones,
                            },
                            {
                              name: "plantillaId",
                              label: "Plantilla revisada utilizada",
                              options: plantillas.map((p) => ({
                                value: p.id,
                                label: p.datos.nombre,
                              })),
                            },
                            {
                              name: "archivoId",
                              label:
                                "PDF ya completado con los datos del empleado (hasta 5 MB)",
                              type: "file",
                            },
                            {
                              name: "tipo",
                              label: "Modalidad",
                              options: [
                                { value: "INDEFINIDO", label: "Indefinido" },
                                { value: "FIJO", label: "Término fijo" },
                                { value: "OBRA_LABOR", label: "Obra o labor" },
                              ],
                            },
                            {
                              name: "inicio",
                              label: "Inicio real pactado",
                              type: "date",
                            },
                            {
                              name: "fin",
                              label: "Fin (obligatorio para término fijo)",
                              type: "date",
                              optional: true,
                            },
                            {
                              name: "obra",
                              label:
                                "Obra o labor precisa (obligatoria para esa modalidad)",
                              type: "textarea",
                              optional: true,
                            },
                            {
                              name: "funciones",
                              label: "Funciones revisadas",
                              type: "textarea",
                            },
                            { name: "lugar", label: "Lugar de trabajo" },
                            {
                              name: "salario",
                              label: "Salario mensual pactado COP",
                              type: "number",
                            },
                            {
                              name: "revisadaPor",
                              label:
                                "Responsable de revisión del contrato individual",
                            },
                            {
                              name: "revisado",
                              label:
                                "El PDF individual coincide con estos datos y ha sido revisado jurídicamente, incluyendo modalidad, plazos, remuneración, jornada, prestaciones y anexos aplicables.",
                              type: "checkbox",
                            },
                          ]}
                          onSubmit={(d) => guardar("/personal/contratos", d)}
                        />
                      </details>
                    </>
                  )}
                  {(tab === "pagos" || tab === "contratos") && (
                    <section className="space-y-3">
                      <h2 className="text-xl">
                        {tab === "pagos"
                          ? "Comprobantes de pagos"
                          : "Contratos individuales"}
                      </h2>
                      {(tab === "pagos" ? pagos : contratos).map((r) => (
                        <article
                          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-800 p-4"
                          key={r.id}
                        >
                          <div>
                            <strong>{r.datos.empleado.nombre}</strong>
                            <p>
                              {r.tipo === "PAGO"
                                ? money(r.datos.montoCentavos)
                                : r.datos.tipo}{" "}
                              · {estado(r.estado)}
                            </p>
                            <p className="text-sm text-gray-400">
                              {r.datos.fechaPago || r.datos.inicio}
                            </p>
                            {r.tipo === "PAGO" && (
                              <p className="text-sm text-gray-300">
                                Comprobante inicial por correo:{" "}
                                {estado(
                                  r.comprobanteCorreo || "SIN_ENVIO_AUTOMATICO",
                                )}
                              </p>
                            )}
                            <p
                              className={
                                r.copia === "PENDIENTE"
                                  ? "text-sm text-amber-300"
                                  : "text-sm text-gray-400"
                              }
                            >
                              Copia por correo:{" "}
                              {estado(r.copia || "SIN_ENVIO_REGISTRADO")}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-3 text-sm">
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() =>
                                void ejecutar(() =>
                                  descargar(r.id, "documento"),
                                )
                              }
                            >
                              Leer PDF
                            </button>
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() =>
                                void ejecutar(() => descargar(r.id))
                              }
                            >
                              Descargar evidencias
                            </button>
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() =>
                                void ejecutar(async () =>
                                  setHistorial(
                                    (
                                      await api.get(
                                        `/personal/${r.id}/historial`,
                                      )
                                    ).data,
                                  ),
                                )
                              }
                            >
                              Historial
                            </button>
                            {r.estado === "PENDIENTE_EMPLEADOR" && (
                              <button
                                type="button"
                                className="text-orange-400"
                                onClick={() => setAccion(r)}
                              >
                                Firmar como empleador
                              </button>
                            )}
                            {[
                              "REGISTRADO_SIN_CONFIRMAR",
                              "PENDIENTE_EMPLEADO",
                            ].includes(r.estado) && (
                              <button
                                type="button"
                                className="text-orange-400"
                                disabled={ocupado}
                                onClick={() =>
                                  void ejecutar(
                                    () => api.post(`/personal/${r.id}/invitar`),
                                    "Invitación enviada al correo del empleado. El código no es visible para el administrador.",
                                  )
                                }
                              >
                                Enviar al empleado
                              </button>
                            )}
                            {[
                              "FIRMADO",
                              "RECIBIDO_FIRMADO",
                              "EN_REVISION",
                            ].includes(r.estado) && (
                              <button
                                type="button"
                                disabled={ocupado}
                                onClick={() =>
                                  void ejecutar(
                                    () => api.post(`/personal/${r.id}/copia`),
                                    "Copia enviada al correo autorizado.",
                                  )
                                }
                              >
                                Reenviar copia
                              </button>
                            )}
                          </div>
                        </article>
                      ))}
                    </section>
                  )}
                  {accion && (
                    <Formulario
                      key={accion.id}
                      title={`Firmar como empleador y enviar a ${accion.datos.empleado.email}: ${accion.datos.empleado.nombre}`}
                      submitLabel="Firmar y enviar enlace"
                      campos={[
                        {
                          name: "nombre",
                          label: "Nombre del representante autorizado",
                        },
                        {
                          name: "identificacion",
                          label: "Identificación del representante",
                        },
                        {
                          name: "facultad",
                          label: "Calidad o facultad de representación",
                        },
                        {
                          name: "password",
                          label: "Tu contraseña actual de PowerPOS",
                          type: "password",
                        },
                        {
                          name: "acepta",
                          label:
                            "He leído el PDF exacto, tengo facultad para representar al empleador y acepto su contenido. La fecha de firma es la actual.",
                          type: "checkbox",
                        },
                      ]}
                      onSubmit={async (d) => {
                        const r = (
                          await api.post(
                            `/personal/${accion.id}/firmar-enviar`,
                            d,
                          )
                        ).data;
                        setMensaje(r.mensaje);
                        setAccion(null);
                        await cargar();
                      }}
                    />
                  )}
                  {historial && (
                    <section className="rounded-xl border border-gray-700 p-4">
                      <h2 className="text-xl">Historial protegido</h2>
                      {Object.entries(historial).map(([k, rs]) => (
                        <div key={k}>
                          <h3 className="mt-3 font-semibold capitalize">{k}</h3>
                          {(rs as Registro[]).map((r) => (
                            <p key={r.id} className="py-1 text-sm">
                              {r.datos.fecha} ·{" "}
                              {r.datos.accion ||
                                r.datos.calidad ||
                                estado(r.estado)}{" "}
                              {r.datos.nombre || ""} {r.datos.reclamo || ""}{" "}
                              {r.datos.pendiente ? " · entrega pendiente" : ""}
                            </p>
                          ))}
                        </div>
                      ))}
                    </section>
                  )}
                  <p className="text-xs text-gray-500">
                    La vista muestra hasta los últimos 500 registros por
                    sección. No borres expedientes al retirar a una persona;
                    conserva los soportes conforme a la política de tu empresa.
                    El empleado puede optar por documentos en papel y pedir
                    copias.
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </main>
      {ficha&&<FichaEmpleado empleado={ficha} pagos={pagos} contratos={contratos} historicos={data?.pagosHistoricos||[]} ocupado={ocupado} onCerrar={()=>setFicha(null)} onEditar={()=>{setEditar(ficha);setTab('empleados');setFicha(null);}} onLeer={id=>void ejecutar(()=>descargar(id,'documento'))}/>}
    </>
  );
}
