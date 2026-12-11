'use client';

import { FormEvent, useState } from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import api from '@/lib/api';

type Presentacion = { id: number; nombre: string; factorUnidades: number };
type ProductoCompra = { id: number; nombre: string; ventaGranel: boolean; unidadGranel: string | null; presentaciones: Presentacion[] };
type DetalleCompra = { productoId: number; productoNombre: string; cantidad: number | string; unidadCompra: string; factorAplicado: number; subtotal: number | string };
export type CompraEditable = {
  id: number;
  categoria: string;
  descripcion: string;
  monto: number | string;
  fecha: string;
  condicionPago?: 'CONTADO' | 'CREDITO';
  proveedorId?: number | null;
  cuentaAdministrativa?: { saldo: string; vencimiento: string } | null;
  detalles: DetalleCompra[];
};
type Linea = { id: number; productoId: string; presentacionId: string; cantidad: string; costoUnitario: string; nombre: string };

const CATEGORIAS_SIN_PRODUCTOS: { value: string; label: string }[] = [
  { value: 'COMPRA_MERCANCIA', label: 'Compra de mercancía (sin cantidades)' },
  { value: 'COMPRA_INSUMOS', label: 'Compra de insumos' },
  { value: 'NOMINA', label: 'Pago de nómina' },
  { value: 'ARRIENDO', label: 'Pago de arriendo' },
  { value: 'SERVICIOS', label: 'Pago de servicios' },
  { value: 'MANTENIMIENTO', label: 'Mantenimiento' },
  { value: 'IMPUESTOS', label: 'Impuestos' },
  { value: 'COMISION_DISTRIBUIDOR', label: 'Comisión de distribuidor' },
  { value: 'OTROS', label: 'Otro gasto' },
];

const diaBogota = (fecha: string) => new Date(fecha).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const COP = (valor: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(valor || 0);
const campo = 'mt-1 w-full rounded border border-gray-700 bg-gray-900 px-2 py-2 text-sm text-white';

// Formulario para corregir una compra ya registrada. El servidor ajusta existencias,
// costo promedio, egreso o cuenta por pagar solo por la diferencia.
export default function EditarCompra({ compra, productos, proveedores, administracion, onCancelar, onGuardada }: {
  compra: CompraEditable;
  productos: ProductoCompra[];
  proveedores: { id: number; nombre: string; activo: boolean }[];
  administracion: boolean;
  onCancelar: () => void;
  onGuardada: (mensaje: string) => void;
}) {
  const conProductos = compra.detalles.length > 0;
  const credito = compra.condicionPago === 'CREDITO';
  const [descripcion, setDescripcion] = useState(compra.descripcion);
  const [fecha, setFecha] = useState(diaBogota(compra.fecha));
  const [categoria, setCategoria] = useState(compra.categoria);
  const [monto, setMonto] = useState(String(Number(compra.monto)));
  const [proveedorId, setProveedorId] = useState(compra.proveedorId ? String(compra.proveedorId) : '');
  const [vencimiento, setVencimiento] = useState(compra.cuentaAdministrativa?.vencimiento ? diaBogota(compra.cuentaAdministrativa.vencimiento) : '');
  const [lineas, setLineas] = useState<Linea[]>(() => compra.detalles.map((d, i) => {
    const producto = productos.find(p => p.id === d.productoId);
    const presentacion = producto?.presentaciones.find(p => p.nombre === d.unidadCompra && p.factorUnidades === d.factorAplicado);
    // El costo guardado ya incluye la parte del envío; se edita como costo final por unidad de compra.
    return { id: i + 1, productoId: String(d.productoId), presentacionId: presentacion ? String(presentacion.id) : '', cantidad: String(Number(d.cantidad)), costoUnitario: String(Math.round(Number(d.subtotal) / Number(d.cantidad) * 100) / 100), nombre: d.productoNombre };
  }));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  // Solo se envían las líneas si cambiaron, para no mover existencias ni centavos sin necesidad.
  const [lineasIniciales] = useState(() => JSON.stringify(lineas));

  const actualizar = (id: number, cambio: Partial<Linea>) => setLineas(ls => ls.map(l => l.id === id ? { ...l, ...cambio } : l));
  const total = conProductos ? lineas.reduce((t, l) => t + (Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0), 0) : Number(monto) || 0;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (conProductos && lineas.some(l => !l.productoId || !(Number(l.cantidad) > 0) || !(Number(l.costoUnitario) > 0))) {
      setError('Completa producto, cantidad y costo de cada línea.');
      return;
    }
    setGuardando(true);
    try {
      await api.patch(`/compras/${compra.id}`, {
        descripcion: descripcion.trim(),
        fecha: diaBogota(compra.fecha) === fecha ? undefined : `${fecha}T12:00:00-05:00`,
        ...(conProductos
          ? JSON.stringify(lineas) === lineasIniciales ? {} : { items: lineas.map(l => ({ productoId: Number(l.productoId), presentacionId: l.presentacionId ? Number(l.presentacionId) : null, cantidad: Number(l.cantidad), costoUnitario: Number(l.costoUnitario) })) }
          : { categoria, monto: Number(monto) }),
        ...(administracion && (proveedorId || !credito) ? { proveedorId: proveedorId ? Number(proveedorId) : null } : {}),
        ...(credito && vencimiento ? { vencimiento } : {}),
      });
      onGuardada(conProductos ? 'Compra corregida: se ajustaron las existencias, el costo y el valor por la diferencia.' : 'Compra corregida.');
    } catch (err: any) {
      const mensaje = err?.response?.data?.message;
      setError(Array.isArray(mensaje) ? mensaje.join(' ') : mensaje || 'No se pudo corregir la compra.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="mt-3 space-y-3 border-t border-orange-500/40 pt-3 text-sm">
      <p className="font-semibold text-orange-200">Editar compra #{compra.id}</p>
      <label className="block text-xs text-gray-400">Descripción<input required maxLength={500} value={descripcion} onChange={e => setDescripcion(e.target.value)} className={campo} /></label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs text-gray-400">Fecha<input required type="date" max={diaBogota(new Date().toISOString())} value={fecha} onChange={e => setFecha(e.target.value)} className={campo} /></label>
        {!conProductos && <label className="block text-xs text-gray-400">Categoría<select value={categoria} onChange={e => setCategoria(e.target.value)} className={campo}>{CATEGORIAS_SIN_PRODUCTOS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>}
        {administracion && <label className="block text-xs text-gray-400">Proveedor<select required={credito} value={proveedorId} onChange={e => setProveedorId(e.target.value)} className={campo}><option value="">{credito ? 'Selecciona un proveedor' : 'Sin proveedor'}</option>{proveedores.filter(p => p.activo || String(p.id) === proveedorId).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>}
        {credito && <label className="block text-xs text-gray-400">Vencimiento<input type="date" value={vencimiento} onChange={e => setVencimiento(e.target.value)} className={campo} /></label>}
      </div>

      {conProductos ? (
        <div className="space-y-2">
          {lineas.map(linea => {
            const producto = productos.find(p => p.id === Number(linea.productoId));
            return (
              <div key={linea.id} className="grid gap-2 rounded border border-gray-800 p-2 sm:grid-cols-2">
                <label className="text-xs text-gray-400 sm:col-span-2">Producto
                  <select required value={linea.productoId} onChange={e => actualizar(linea.id, { productoId: e.target.value, presentacionId: '' })} className={campo}>
                    <option value="">Selecciona un producto</option>
                    {!producto && linea.productoId && <option value={linea.productoId}>{linea.nombre}</option>}
                    {productos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                </label>
                {producto && producto.presentaciones.length > 0 && (
                  <label className="text-xs text-gray-400 sm:col-span-2">Presentación de compra
                    <select value={linea.presentacionId} onChange={e => actualizar(linea.id, { presentacionId: e.target.value })} className={campo}>
                      <option value="">{producto.ventaGranel ? producto.unidadGranel || 'g' : 'Unidad'}</option>
                      {producto.presentaciones.map(p => <option key={p.id} value={p.id}>{p.nombre} (×{p.factorUnidades})</option>)}
                    </select>
                  </label>
                )}
                <label className="text-xs text-gray-400">Cantidad<input required type="number" min="0.001" step="0.001" value={linea.cantidad} onChange={e => actualizar(linea.id, { cantidad: e.target.value })} className={campo} /></label>
                <label className="text-xs text-gray-400">Costo por presentación · IVA y envío incluidos<input required type="number" min="0.01" step="0.01" value={linea.costoUnitario} onChange={e => actualizar(linea.id, { costoUnitario: e.target.value })} className={campo} /></label>
                {lineas.length > 1 && <button type="button" onClick={() => setLineas(ls => ls.filter(l => l.id !== linea.id))} className="flex items-center gap-1 justify-self-end text-xs text-red-300"><Trash2 size={14} />Quitar</button>}
              </div>
            );
          })}
          <button type="button" onClick={() => setLineas(ls => [...ls, { id: Math.max(0, ...ls.map(l => l.id)) + 1, productoId: '', presentacionId: '', cantidad: '1', costoUnitario: '', nombre: '' }])} className="flex items-center gap-1 text-xs text-orange-300"><Plus size={14} />Agregar producto</button>
          <p className="text-xs text-gray-400">Al guardar, las existencias y el costo de cada producto se ajustan solo por la diferencia con lo registrado.</p>
        </div>
      ) : (
        <label className="block text-xs text-gray-400">Valor<input required type="number" min="0.01" step="0.01" value={monto} onChange={e => setMonto(e.target.value)} className={campo} /></label>
      )}

      <p className="flex justify-between font-semibold"><span>Nuevo total</span><span className="text-orange-300">{COP(total)}</span></p>
      {error && <p role="alert" className="rounded border border-red-800 bg-red-950/50 p-2 text-red-200">{error}</p>}
      <div className="flex gap-2">
        <button disabled={guardando} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-orange-600 px-3 py-2 font-semibold hover:bg-orange-500 disabled:opacity-50"><Save size={16} />{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
        <button type="button" onClick={onCancelar} className="flex items-center gap-1 rounded-lg border border-gray-700 px-3 py-2 text-gray-300"><X size={16} />Cancelar</button>
      </div>
    </form>
  );
}
