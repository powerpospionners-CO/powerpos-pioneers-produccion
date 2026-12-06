'use client';
import { useCallback, useEffect, useState } from 'react';
import { MessageCircle, UserX, Wallet } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { exportarCsv } from '@/lib/csv';
import { Aviso, Indicador, Tarjeta, Vacio, ui } from '@/components/ui/Panel';

const OPCIONES = [30, 45, 60, 90, 180];
const MENSAJE = 'Hola {nombre}, hace un tiempo no te vemos y te extrañamos. Te esperamos pronto: tenemos novedades para ti.';
const GUARDADO = 'powerpos-mensaje-reactivar';

type Cliente = { nombre: string; telefono: string | null; whatsapp: string | null; email: string | null; sedes: string[]; compras: number; gastado: number; ticketPromedio: number; intervaloDias: number; ultimaCompra: string; diasSinComprar: number };

const primerNombre = (n: string) => n.trim().split(/\s+/)[0] || '';
const cadaCuanto = (d: number) => (d <= 1 ? 'a diario' : d < 14 ? `cada ${d} días` : d < 60 ? `cada ${Math.round(d / 7)} semanas` : `cada ${Math.round(d / 30)} meses`);

export default function ClientesInactivos() {
  const [dias, setDias] = useState(45);
  const [datos, setDatos] = useState<{ clientes: Cliente[]; total: number; conWhatsapp: number; gastadoHistorico: number; sedesSinDatos: string[] } | null>(null);
  const [falla, setFalla] = useState('');
  const [mensaje, setMensaje] = useState(MENSAJE);
  const [escritos, setEscritos] = useState<string[]>([]);

  useEffect(() => { try { const m = localStorage.getItem(GUARDADO); if (m) setMensaje(m); } catch { /* sin almacenamiento */ } }, []);
  const cambiarMensaje = (m: string) => { setMensaje(m); try { localStorage.setItem(GUARDADO, m); } catch { /* sin almacenamiento */ } };

  const cargar = useCallback(() => {
    setDatos(null);
    api.get('/dueno/clientes-inactivos', { params: { dias } })
      .then(({ data }) => { setDatos(data); setFalla(''); })
      .catch((e) => setFalla(e?.response?.data?.message || 'No se pudo consultar'));
  }, [dias]);
  useEffect(() => { cargar(); }, [cargar]);

  const enlace = (c: Cliente) => `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(mensaje.replaceAll('{nombre}', primerNombre(c.nombre)))}`;
  const clave = (c: Cliente) => `${c.nombre}|${c.telefono}|${c.email}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className={ui.etiqueta}>Sin comprar hace al menos</label>
          <select className={ui.input} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            {OPCIONES.map((d) => <option key={d} value={d}>{d} días</option>)}
          </select>
        </div>
        {!!datos?.clientes.length && (
          <button type="button" className={ui.secundario} onClick={() => exportarCsv(`clientes-sin-comprar-${dias}-dias.csv`, ['Cliente', 'Teléfono', 'Correo', 'Sedes', 'Compras', 'Gastado', 'Ticket promedio', 'Compraba', 'Última compra', 'Días sin comprar'], datos.clientes.map((c) => [c.nombre, c.telefono || '', c.email || '', c.sedes.join(', '), c.compras, c.gastado, c.ticketPromedio, cadaCuanto(c.intervaloDias), new Date(c.ultimaCompra).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }), c.diasSinComprar]))}>Exportar CSV</button>
        )}
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {!!datos?.sedesSinDatos.length && <Aviso tipo="alerta">Sin datos de: {datos.sedesSinDatos.join(', ')}.</Aviso>}
      {datos && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Indicador icono={UserX} etiqueta="Clientes que dejaron de venir" valor={datos.total} tono={datos.total ? 'amarillo' : 'gris'} />
          <Indicador icono={Wallet} etiqueta="Lo que te habían comprado" valor={moneda(datos.gastadoHistorico)} />
          <Indicador icono={MessageCircle} etiqueta="Con WhatsApp para escribirles" valor={datos.conWhatsapp} tono={datos.conWhatsapp ? 'verde' : 'gris'} />
        </div>
      )}

      <Tarjeta titulo="Mensaje para invitarlos a volver">
        <textarea value={mensaje} maxLength={500} rows={2} onChange={(e) => cambiarMensaje(e.target.value)} aria-label="Mensaje de WhatsApp" className={`${ui.input} w-full resize-y`} />
        <p className="mt-2 text-xs text-gray-500">{'{nombre}'} se cambia por el primer nombre de cada cliente. El botón abre WhatsApp con el mensaje listo; tú decides si lo envías. Escríbeles solo a quienes aceptaron que los contactes.</p>
      </Tarjeta>

      <Tarjeta sinRelleno titulo="Clientes habituales que no han vuelto">
        <p className="border-b border-gray-800 px-4 py-3 text-xs text-gray-500">Aparecen quienes compraron al menos 2 veces y llevan más de {dias} días sin volver, y además más del doble de lo que solían tardar entre compras. Ordenados por lo que te compraban.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead>
              <tr><th className={ui.th}>Cliente</th><th className={ui.th}>Compraba</th><th className={ui.th}>Última compra</th><th className={ui.thNum}>Gastado</th><th className={ui.th}><span className="sr-only">Acción</span></th></tr>
            </thead>
            <tbody>
              {(datos?.clientes || []).map((c) => (
                <tr key={clave(c)} className={ui.fila}>
                  <td className={ui.td}>
                    <div className="font-medium text-white">{c.nombre}</div>
                    <div className="text-xs text-gray-500">{[c.telefono, c.email].filter(Boolean).join(' · ') || 'Sin datos de contacto'}{c.sedes.length > 1 ? ` · ${c.sedes.join(', ')}` : ''}</div>
                  </td>
                  <td className={ui.td}>{cadaCuanto(c.intervaloDias)}<div className="text-xs text-gray-500">{c.compras} compras · ticket {moneda(c.ticketPromedio)}</div></td>
                  <td className={ui.td}>hace {c.diasSinComprar} días<div className="text-xs text-gray-500">{new Date(c.ultimaCompra).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric' })}</div></td>
                  <td className={ui.tdNum}>{moneda(c.gastado)}</td>
                  <td className={`${ui.td} text-right`}>
                    {c.whatsapp ? (
                      <a href={enlace(c)} target="_blank" rel="noopener noreferrer" onClick={() => setEscritos((e) => e.includes(clave(c)) ? e : [...e, clave(c)])}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] ${escritos.includes(clave(c)) ? 'bg-gray-800 text-gray-400' : 'bg-green-600 text-white hover:bg-green-500'}`}>
                        <MessageCircle size={14} />{escritos.includes(clave(c)) ? 'Escrito' : 'WhatsApp'}
                      </a>
                    ) : <span className="text-xs text-gray-600">Sin celular</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {datos && !datos.clientes.length && <Vacio>Ningún cliente habitual lleva más de {dias} días sin volver.</Vacio>}
          {datos && datos.total > datos.clientes.length && <p className="px-4 py-3 text-xs text-gray-500">Se muestran los {datos.clientes.length} que más te compraban de {datos.total}.</p>}
          {!datos && !falla && <Vacio>Cargando…</Vacio>}
        </div>
      </Tarjeta>
    </div>
  );
}
