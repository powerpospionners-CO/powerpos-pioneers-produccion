import type { Metadata } from "next";
import "./globals.css";
import "./panel.css";
import "./navegacion.css";
import ThemeProvider from "@/components/ThemeProvider";
import RegistroServiceWorker from "@/components/RegistroServiceWorker";
import { NotificacionesProvider } from "@/components/Notificaciones";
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
        <RegistroServiceWorker />
        <ThemeProvider>
          <NotificacionesProvider>
            {children}
            <ProcesandoArchivos />
          </NotificacionesProvider>
        </ThemeProvider>
        <TecladoTactilEmpresa />
      </body>
    </html>
  );
}
