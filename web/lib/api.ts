import axios from "axios";
import { contieneArchivo, iniciarCarga, terminarCarga } from "./cargas";
import { useAuthStore } from "@/store/authStore";
import { sesionInactiva } from "./sesion-inactiva";
import { rutaImpresionEscritorio } from "./escritorio";
import { salirDeSoporte } from "./soporte";

const cargasPeticiones = new WeakMap<object, number>();

const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000",
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = window.localStorage.getItem("token");
    const sesion = useAuthStore.getState();
    if (
      token &&
      sesion.hydrated &&
      sesion.inicioSesion &&
      (sesion.token !== token ||
        sesionInactiva(window.localStorage, sesion.inicioSesion))
    ) {
      sesion.logout();
      window.location.replace("/login");
      throw new axios.CanceledError("Sesión cerrada por inactividad");
    }
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      const escritorio = window.powerposDesktop;
      if (
        escritorio &&
        config.method?.toLowerCase() === "post" &&
        rutaImpresionEscritorio(config.url || "")
      ) {
        config.adapter = async (peticion) => {
          const datos =
            typeof peticion.data === "string"
              ? JSON.parse(peticion.data)
              : peticion.data || {};
          const r = await escritorio.imprimir({
            ruta: peticion.url!,
            token,
            datos,
          });
          const respuesta = {
            data: r.data,
            status: r.status,
            statusText: String(r.status),
            headers: {},
            config: peticion,
          };
          if (r.status >= 400)
            throw new axios.AxiosError(
              r.data?.message || "No se pudo completar la solicitud",
              undefined,
              peticion,
              undefined,
              respuesta,
            );
          return respuesta;
        };
      }
    }
  }
  if (typeof window !== "undefined") {
    if (contieneArchivo(config.data)) {
      const archivos=[...(config.data as FormData).values()].filter((v):v is File=>typeof File!=='undefined' && v instanceof File);
      const imagenes=archivos.length>0 && archivos.every(f=>f.type.startsWith('image/'));
      cargasPeticiones.set(config,iniciarCarga(700,'archivo',imagenes?'Subiendo y procesando imágenes…':'Subiendo y procesando documentos…'));
    } else if (['post','put','patch','delete'].includes(config.method?.toLowerCase() || '') && !/^\/(auth|actividad|impresion|eventos|seguridad|soporte|asistente)(\/|$)/.test(config.url||'') && config.url !== '/tienda-admin/campanas/vista-previa') {
      cargasPeticiones.set(config,iniciarCarga(700,'guardado','Guardando la información…'));
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    terminarCarga(cargasPeticiones.get(response.config));
    if (typeof window !== "undefined")
      window.dispatchEvent(
        new CustomEvent("powerpos:mantenimiento", { detail: "" }),
      );
    return response;
  },
  (error) => {
    if (error.config) terminarCarga(cargasPeticiones.get(error.config), true);
    if (
      error.response?.status === 503 &&
      typeof window !== "undefined" &&
      String(error.response?.data?.message || "").startsWith(
        "Estamos verificando las bases de datos",
      )
    ) {
      window.dispatchEvent(
        new CustomEvent("powerpos:mantenimiento", {
          detail:
            "Mantenimiento temporal: estamos verificando las bases de datos. Espera para reintentar tu operación.",
        }),
      );
    }
    if (
      error.response?.status === 403 &&
      error.response?.data?.error === "SUBSCRIPTION_EXPIRED" &&
      typeof window !== "undefined" &&
      useAuthStore.getState().token &&
      window.location.pathname !== "/suscripcion"
    ) {
      window.location.href = "/suscripcion";
    }
    // La empresa exige la verificación en dos pasos: solo se permite activarla.
    if (
      error.response?.status === 403 &&
      error.response?.data?.error === "DOS_PASOS_REQUERIDO" &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/seguridad"
    ) {
      window.location.href = "/seguridad";
    }
    // Una sesión de soporte vencida vuelve a la sesión del superadministrador.
    if (error.response?.status === 401 && typeof window !== "undefined" && (useAuthStore.getState().usuario as any)?.soporte) {
      salirDeSoporte();
      return Promise.reject(error);
    }
    // En el inicio de sesión un 401 significa datos incorrectos, no una sesión vencida.
    if (
      error.response?.status === 401 &&
      typeof window !== "undefined" &&
      !String(error.config?.url || "").startsWith("/auth/login")
    ) {
      useAuthStore.getState().logout();
      window.location.href = "/login";
    }
    return Promise.reject(error);
  },
);

export default api;
