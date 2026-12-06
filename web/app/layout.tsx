import type { Metadata } from "next";
import "./globals.css";
import "./panel.css";
import "./navegacion.css";
import ThemeProvider from "@/components/ThemeProvider";
import RegistroServiceWorker from "@/components/RegistroServiceWorker";
import { NotificacionesProvider } from "@/components/Notificaciones";
import TransparenciaSistema from "@/components/TransparenciaSistema";
import ProcesandoArchivos from "@/components/ProcesandoArchivos";
import TecladoTactilEmpresa from "@/components/TecladoTactilEmpresa";

export const metadata: Metadata = {
  title: "PowerPOS",
  description: "Punto de venta, tienda web y administración de tu empresa.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "PowerPOS",
  },
  icons: {
    icon: "/icons/icon-512.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport = {
  themeColor: "#f97316",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {process.env.NEXT_PUBLIC_CAPACITACION === 'true' && <div role="status" style={{background:'#fbbf24',color:'#111827',padding:'12px',textAlign:'center',fontWeight:800}}>ENTORNO DE PRUEBAS / CAPACITACIÓN — DATOS FICTICIOS — SIN VALIDEZ COMERCIAL</div>}
        <RegistroServiceWorker />
        <ThemeProvider>
          <NotificacionesProvider>
            <a className="pp-skip-link" href="#powerpos-contenido">Saltar al contenido</a>
            <div id="powerpos-contenido" tabIndex={-1} className="flex-1 min-w-0">{children}</div>
            <TransparenciaSistema />
            <ProcesandoArchivos />
          </NotificacionesProvider>
        </ThemeProvider>
        <TecladoTactilEmpresa />
      </body>
    </html>
  );
}
