'use client';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, ChartNoAxesCombined, ChartPie, FolderTree, Landmark, Layers3, Plus, UsersRound } from 'lucide-react';

export default function PanelContable({ registrar, puedeNomina }: { registrar: () => void; puedeNomina: boolean }) {
  const accesos = [
    { titulo: 'Créditos de clientes', detalle: 'Consulta cliente, venta, saldo, vencimiento y abonos.', etiqueta: 'Cartera', href: '/creditos', icono: Landmark },
    { titulo: 'Plan de cuentas', detalle: 'Organiza y edita las cuentas de tu empresa.', etiqueta: 'PUC', href: '/financiero/puc', icono: FolderTree },
    { titulo: 'Estado de resultados', detalle: 'Consulta ingresos, costos y gastos por cuenta.', etiqueta: 'Resultados', href: '/financiero/puc?vista=resultado', icono: ChartNoAxesCombined },
    { titulo: 'Balance general', detalle: 'Revisa activos, pasivos y patrimonio registrados.', etiqueta: 'Balance', href: '/financiero/puc?vista=balance', icono: ChartPie },
    { titulo: 'Clasificar movimientos', detalle: 'Asigna ingresos y gastos a su cuenta contable.', etiqueta: 'Organización', href: '/financiero/puc?vista=clasificar', icono: Layers3 },
    { titulo: 'Cartera y conciliación', detalle: 'Cuentas por pagar, cobros y saldos iniciales.', etiqueta: 'Administración', href: '/administracion', icono: Landmark },
    { titulo: 'Libro diario', detalle: 'Consulta los comprobantes y sus partidas.', etiqueta: 'Contabilidad', href: '/contabilidad', icono: BookOpen },
    ...(puedeNomina ? [{ titulo: 'Personal y nómina', detalle: 'Prepara conceptos y registra pagos con comprobante.', etiqueta: 'Equipo', href: '/personal', icono: UsersRound }] : []),
  ];
  const tarjeta = 'group flex min-w-0 flex-col rounded-2xl border border-gray-800 bg-gray-950/60 p-5 text-left transition hover:-translate-y-0.5 hover:border-orange-500/50 hover:bg-gray-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-500';
  return <section aria-label="Panel contable" className="overflow-hidden rounded-2xl border border-gray-800 bg-gray-900/70">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-800 px-5 py-5 sm:px-6">
      <div><p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-orange-400">Gestión financiera</p><h2 className="text-xl font-semibold text-white">Panel contable</h2><p className="mt-1 text-sm text-gray-400">Tus cuentas, informes y obligaciones en un solo lugar.</p></div>
      <span className="rounded-full border border-gray-700 px-3 py-1 text-xs text-gray-400">Accesos rápidos</span>
    </div>
    <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-4">
      {accesos.map(({ icono: Icono, ...a }) => <Link href={a.href} key={a.href} className={tarjeta}>
        <div className="mb-5 flex items-start justify-between gap-2"><span className="rounded-xl bg-orange-500/10 p-2.5 text-orange-400"><Icono size={20} aria-hidden="true" /></span><ArrowUpRight size={17} aria-hidden="true" className="text-gray-600 transition group-hover:text-orange-400" /></div>
        <span className="mb-1 text-[11px] font-medium uppercase tracking-wider text-gray-500">{a.etiqueta}</span><h3 className="font-semibold text-white">{a.titulo}</h3><p className="mt-2 text-sm leading-relaxed text-gray-400">{a.detalle}</p>
      </Link>)}
      <button type="button" onClick={registrar} className={`${tarjeta} border-orange-500/30 bg-orange-500/5`}><span className="mb-5 self-start rounded-xl bg-orange-500 p-2.5 text-gray-950"><Plus size={20} aria-hidden="true" /></span><span className="mb-1 text-[11px] font-medium uppercase tracking-wider text-orange-400">Nuevo registro</span><span className="font-semibold text-white">Registrar movimiento</span><span className="mt-2 text-sm leading-relaxed text-gray-400">Agrega un ingreso o egreso manual con su referencia.</span></button>
    </div>
  </section>;
}
