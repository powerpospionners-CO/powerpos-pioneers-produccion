'use client';
import { useNotificar } from '@/components/Notificaciones';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { guardarConImagen } from '@/lib/guardarConImagen';
import { iniciarGuardado, terminarCarga } from '@/lib/cargas';
import api from '@/lib/api';
import { Plus, Edit, Trash2, X, Tag, FileSpreadsheet, Upload, Download, ImageOff } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import { useAuthStore } from '@/store/authStore';
import BotonDescripcionIA from '@/components/asistente/BotonDescripcionIA';
import { guardarTarifaProducto, SelectorIvaProducto, useIvaProductos, type TarifaIva } from '@/components/contabilidad/IvaProducto';
import ConfiguracionComandas from '@/components/ConfiguracionComandas';
import CantidadReferencia from '@/components/CantidadReferencia';
import OrigenesProductos from '@/components/OrigenesProductos';

interface Categoria {
  id: number;
  nombre: string;
  icono: string;
  color?: string;
  parentId?: number | null;
  subcategorias?: Categoria[];
}

interface IngredienteReceta {
  ingredienteId: number | null;
  nombre: string;
  unidad: string;
  cantidad: string;
  stockInicial?: string;
  stockMinimo?: string;
}

interface Adicional {
  id: number;
  nombre: string;
  precio: string;
  ingredienteId: number | null;
  cantidad: string | null;
  disponible: boolean;
  empaqueParaLlevar?: boolean;
  ingrediente?: { id: number; nombre: string; unidad: string } | null;
}

interface ComboComponente {
  id: number;
  productoId: number;
  cantidad: number;
  producto: { id: number; nombre: string; costo?: string | null };
}

interface Lote {
  id: number;
  cantidad: number;
  cantidadRestante: number;
  fechaVencimiento: string | null;
  notas: string | null;
  activo: boolean;
}

interface Presentacion {
  id: number;
  nombre: string;
  factorUnidades: number;
  precio: string;
  codigoBarras?: string | null;
}

interface CodigoBarrasVariante {
  id: number;
  codigoBarras: string;
  sabor: string;
}

interface Producto {
  id: number;
  nombre: string;
  descripcion: string;
  precio: string;
  costo?: string | null;
  imagen?: string | null;
  disponible: boolean;
  aceptaAdicionales: boolean;
  activo: boolean;
  codigoBarras?: string | null;
  controlaStock: boolean;
  stockActual: number;
  stockMinimo: number;
  ventaGranel?: boolean;
  unidadGranel?: string | null;
  esCombo?: boolean;
  componentesCombo?: ComboComponente[];
  categoria: Categoria;
  ingredientes: { ingrediente: { id: number; nombre: string; unidad: string }; cantidad: string }[];
  adicionales: { adicional: { id: number; nombre: string; precio: string } }[];
  presentaciones?: Presentacion[];
  codigosBarras?: CodigoBarrasVariante[];
}

function SeccionCodigosBarras({ producto, onCambio }: { producto: Producto; onCambio: (producto: Producto) => void }) {
  const { confirmar } = useNotificar();
  const [codigoBarras, setCodigoBarras] = useState('');
  const [sabor, setSabor] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const codigos = producto.codigosBarras || [];
  const [saldos, setSaldos] = useState<{id:number;cantidad:number|null;reservada:number}[]>([]);
  const [errorSaldos,setErrorSaldos] = useState('');
  useEffect(()=>{let vigente=true; api.get(`/productos/${producto.id}/referencias`).then(r=>{if(vigente){setSaldos(r.data);setErrorSaldos('');}}).catch(()=>{if(vigente)setErrorSaldos('No se pudieron cargar las cantidades por referencia. Cierra y abre el producto para reintentar.');});return()=>{vigente=false;};},[producto.id,producto.codigosBarras]);

  const recargar = async () => {
    const { data } = await api.get(`/productos/${producto.id}`);
    onCambio(data);
  };

  const agregar = async () => {
    if (!codigoBarras.trim() || !sabor.trim()) return;
    setOcupado(true);
    setError('');
    try {
      await api.post(`/productos/${producto.id}/codigos-barras`, {
        codigoBarras: codigoBarras.trim(),
        sabor: sabor.trim(),
      });
      setCodigoBarras('');
      setSabor('');
      await recargar();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudo agregar el código de barras.');
    } finally {
      setOcupado(false);
    }
  };

  const quitar = async (codigo: CodigoBarrasVariante) => {
    if (!(await confirmar(`Se quitará el código ${codigo.codigoBarras} (${codigo.sabor}).`, { titulo: 'Quitar código alternativo', textoConfirmar: 'Sí, quitar', peligroso: true }))) return;
    setError('');
    try {
      await api.delete(`/productos/${producto.id}/codigos-barras/${codigo.id}`);
      await recargar();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudo quitar el código de barras.');
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-gray-800 p-3">
      <div>
        <p className="text-sm font-semibold text-gray-300">Códigos de barras por sabor</p>
        <p className="text-xs text-gray-500">Escanea cada sabor para identificarlo en la venta. Comparten el precio del producto. Reparte las existencias totales entre sus sabores; guardar cantidades aquí no crea una nueva entrada de inventario.</p>
      </div>
      {codigos.length > 0 && (
        <ul className="space-y-2">
          {codigos.map((codigo) => (
            <li key={codigo.id} className="rounded-lg bg-gray-800 px-3 py-2 text-sm">
              <span className="min-w-0 truncate text-gray-200">{codigo.sabor} · {codigo.codigoBarras}</span>
              {saldos.some(r=>r.id===codigo.id) && <CantidadReferencia productoId={producto.id} referenciaId={codigo.id} sabor={codigo.sabor} cantidad={saldos.find(r=>r.id===codigo.id)?.cantidad ?? null} reservada={saldos.find(r=>r.id===codigo.id)?.reservada || 0} onGuardado={saldo=>setSaldos(actual=>actual.map(r=>r.id===codigo.id?{...r,...saldo}:r))} />}
              <button type="button" onClick={() => quitar(codigo)} aria-label={`Quitar sabor ${codigo.sabor}`} className="shrink-0 text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input value={codigoBarras} onChange={(e) => setCodigoBarras(e.target.value)} maxLength={80} placeholder="Código de barras" className="min-w-0 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <input value={sabor} onChange={(e) => setSabor(e.target.value)} maxLength={80} placeholder="Sabor (ej. Mango)" className="min-w-0 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <button type="button" disabled={ocupado || !codigoBarras.trim() || !sabor.trim()} onClick={agregar} className="rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{ocupado ? 'Guardando…' : 'Agregar'}</button>
      </div>
      {errorSaldos && <p role="alert" className="text-sm text-red-400">{errorSaldos}</p>}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
    </section>
  );
}

// Para un producto a granel, precio y stock siempre se guardan en la
// unidad base de su familia (gramos o mililitros) — kg/l son solo para
// que el admin cargue y vea el producto en la unidad que le resulte más
// natural. FACTOR_UNIDAD_GRANEL convierte esa unidad a la base.
const FACTOR_UNIDAD_GRANEL: Record<string, number> = { g: 1, kg: 1000, ml: 1, l: 1000 };
const ETIQUETA_UNIDAD_GRANEL: Record<string, string> = { g: 'Gramos', kg: 'Kilogramos', ml: 'Mililitros', l: 'Litros' };

function textoStockGranel(producto: { stockActual: number; unidadGranel?: string | null }): string {
  const unidad = producto.unidadGranel || 'g';
  const factor = FACTOR_UNIDAD_GRANEL[unidad] || 1;
  const valor = Math.round((producto.stockActual / factor) * 100) / 100;
  return `${valor} ${unidad}`;
}

const ICONOS_CATEGORIA_RESTAURANTE = [
  '🥓', '🌭', '🍔', '🍟', '🍕', '🌮', '🥪', '🍗', '🍖', '🥖', '🥯',
  '🍤', '🍣', '🍜', '🍝', '🍲', '🥗', '🥟', '🍛', '🍱', '🍙',
  '🥤', '☕', '🧃', '🍹', '🍋', '🍉', '🍑', '🍓', '🍰', '🧁',
  '🍦', '🍪', '🥨', '🥐', '🍞', '🍳', '🥚', '🍢', '🥡', '🍵',
  '🍷', '🍺', '🥃', '🌯', '🥑', '🍴', '🥬', '🥒', '🌽', '🧂',
  '🌶️', '🥙', '🥩', '🍽️', '🍟', '🍔', '☕', '🥤', '🌮', '🍖',
].filter((icono, indice, arreglo) => arreglo.indexOf(icono) === indice);

const ICONOS_CATEGORIA_COMERCIO = [
  '🛒', '📦', '🥫', '🍞', '🥛', '🧀', '🥚', '🍚', '🍬', '🍫',
  '🧃', '🥤', '☕', '🍺', '🍷', '🧊', '🧴', '🧻', '🧹', '🧺',
  '🧼', '🪣', '🧽', '🪥', '💄', '💊', '🩹', '🧷', '🔌', '🔋',
  '💡', '📱', '💻', '🔧', '🔩', '🪛', '🧰', '👕', '👟', '🧦',
  '👜', '🧢', '🍼', '🐾', '✏️', '📓', '🎁', '🧸', '🗞️', '🔑',
  '🕯️', '🚬', '🧵', '🪒', '🎈', '🧊',
].filter((icono, indice, arreglo) => arreglo.indexOf(icono) === indice);

function SeccionPresentaciones({ producto, onCambio }: { producto: Producto; onCambio: (producto: Producto) => void }) {
  const { aviso, confirmar } = useNotificar();
  const [nuevo, setNuevo] = useState({ nombre: '', factorUnidades: '', precio: '', codigoBarras: '' });
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const presentaciones = producto.presentaciones || [];

  const recargar = async () => {
    const { data } = await api.get(`/productos/${producto.id}`);
    onCambio(data);
  };

  const guardar = async () => {
    if (!nuevo.nombre.trim() || !nuevo.factorUnidades || !nuevo.precio) return;
    setOcupado(true); setError('');
    try {
      const payload = { nombre: nuevo.nombre.trim(), factorUnidades: Number(nuevo.factorUnidades), precio: Number(nuevo.precio), codigoBarras: nuevo.codigoBarras.trim() || null };
      if (editandoId) await api.patch(`/productos/${producto.id}/presentaciones/${editandoId}`, payload);
      else await api.post(`/productos/${producto.id}/presentaciones`, payload);
      setNuevo({ nombre: '', factorUnidades: '', precio: '', codigoBarras: '' });
      setEditandoId(null);
      await recargar();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudo guardar la presentación.');
    } finally { setOcupado(false); }
  };

  const editar = (p: Presentacion) => {
    setEditandoId(p.id);
    setNuevo({ nombre: p.nombre, factorUnidades: String(p.factorUnidades), precio: p.precio, codigoBarras: p.codigoBarras || '' });
  };

  const eliminar = async (id: number) => {
    if (!(await confirmar('Esta presentación ya no se podrá vender. Las ventas anteriores no cambian.', { titulo: 'Quitar presentación', textoConfirmar: 'Sí, quitar', peligroso: true }))) return;
    setError('');
    try { await api.delete(`/productos/${producto.id}/presentaciones/${id}`); await recargar(); }
    catch (e: any) { setError(e?.response?.data?.message || 'No se pudo quitar la presentación.'); }
  };

  return (
    <div className="space-y-3 rounded-xl border border-gray-800 p-3">
      <div>
        <p className="text-sm font-semibold text-gray-300">Presentaciones (opcional)</p>
        <p className="text-xs text-gray-500">Para vender este producto de varias formas que comparten las mismas existencias — ej. &quot;Tarro&quot; (50 unidades) y &quot;Unidad&quot; (1 unidad). Al vender una, se descuenta sola del mismo inventario.</p>
      </div>
      {presentaciones.length > 0 && (
        <div className="space-y-2">
          {presentaciones.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium text-white">{p.nombre} · {p.factorUnidades} {p.factorUnidades === 1 ? 'unidad' : 'unidades'}</div>
                <div className="text-xs text-gray-400">${Number(p.precio).toLocaleString()}{p.codigoBarras ? ` · ${p.codigoBarras}` : ''}</div>
              </div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => editar(p)} className="text-gray-400 hover:text-orange-400"><Edit size={14} /></button>
                <button type="button" onClick={() => eliminar(p.id)} className="text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <input value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Nombre (ej. Tarro)" className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <input type="number" min="1" step="1" value={nuevo.factorUnidades} onChange={(e) => setNuevo({ ...nuevo, factorUnidades: e.target.value })} placeholder="Unidades que trae" className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <input type="number" min="0" step="1" value={nuevo.precio} onChange={(e) => setNuevo({ ...nuevo, precio: e.target.value })} placeholder="Precio de venta" className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <input value={nuevo.codigoBarras} onChange={(e) => setNuevo({ ...nuevo, codigoBarras: e.target.value })} placeholder="Código de barras (opcional)" className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={ocupado} onClick={guardar} className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50">{editandoId ? 'Guardar cambios' : 'Agregar presentación'}</button>
        {editandoId && <button type="button" onClick={() => { setEditandoId(null); setNuevo({ nombre: '', factorUnidades: '', precio: '', codigoBarras: '' }); }} className="rounded-lg border border-gray-700 px-3 py-1.5 text-sm text-gray-300">Cancelar</button>}
      </div>
    </div>
  );
}

function SeccionComboComponentes({ producto, productosDisponibles, onCambio }: { producto: Producto; productosDisponibles: Producto[]; onCambio: (producto: Producto) => void }) {
  const { aviso, confirmar } = useNotificar();
  const [productoIdNuevo, setProductoIdNuevo] = useState('');
  const [cantidadNueva, setCantidadNueva] = useState('');
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const componentes = producto.componentesCombo || [];
  const idsUsados = new Set(componentes.map((c) => c.productoId));
  const disponibles = productosDisponibles.filter((p) => !idsUsados.has(p.id));

  const recargar = async () => {
    const { data } = await api.get(`/productos/${producto.id}`);
    onCambio(data);
  };

  const guardar = async () => {
    if (!cantidadNueva || (!editandoId && !productoIdNuevo)) return;
    setOcupado(true); setError('');
    try {
      if (editandoId) await api.patch(`/productos/${producto.id}/combo-componentes/${editandoId}`, { cantidad: Number(cantidadNueva) });
      else await api.post(`/productos/${producto.id}/combo-componentes`, { productoId: Number(productoIdNuevo), cantidad: Number(cantidadNueva) });
      setProductoIdNuevo(''); setCantidadNueva(''); setEditandoId(null);
      await recargar();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudo guardar el componente.');
    } finally { setOcupado(false); }
  };

  const editar = (c: ComboComponente) => { setEditandoId(c.id); setCantidadNueva(String(c.cantidad)); };

  const eliminar = async (id: number) => {
    if (!(await confirmar('Este componente se quitará de la canasta.', { titulo: 'Quitar componente', textoConfirmar: 'Sí, quitar', peligroso: true }))) return;
    setError('');
    try { await api.delete(`/productos/${producto.id}/combo-componentes/${id}`); await recargar(); }
    catch (e: any) { setError(e?.response?.data?.message || 'No se pudo quitar el componente.'); }
  };

  const costoSugerido = componentes.reduce((s, c) => s + (c.producto.costo ? Number(c.producto.costo) : 0) * c.cantidad, 0);

  return (
    <div className="space-y-3 rounded-xl border border-gray-800 p-3">
      <div>
        <p className="text-sm font-semibold text-gray-300">Componentes de la canasta/combo</p>
        <p className="text-xs text-gray-500">Productos que la componen (ej. &quot;Canasta básica&quot; = 2 lb tomate + 1 lb cebolla). Al vender la canasta se descuenta el inventario de cada uno por separado.</p>
      </div>
      {componentes.length > 0 && (
        <div className="space-y-2">
          {componentes.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm">
              <div className="min-w-0 truncate font-medium text-white">{c.cantidad} × {c.producto.nombre}</div>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => editar(c)} className="text-gray-400 hover:text-orange-400"><Edit size={14} /></button>
                <button type="button" onClick={() => eliminar(c.id)} className="text-gray-400 hover:text-red-400"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
          {costoSugerido > 0 && <p className="text-xs text-gray-500">Costo sugerido de la canasta (suma de componentes): ${costoSugerido.toLocaleString()}</p>}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        {!editandoId && (
          <select value={productoIdNuevo} onChange={(e) => setProductoIdNuevo(e.target.value)} className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white">
            <option value="">Selecciona un producto...</option>
            {disponibles.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        )}
        <input type="number" min="1" step="1" value={cantidadNueva} onChange={(e) => setCantidadNueva(e.target.value)} placeholder="Cantidad" className={`rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white ${editandoId ? 'col-span-2' : ''}`} />
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={ocupado} onClick={guardar} className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50">{editandoId ? 'Guardar cambios' : 'Agregar componente'}</button>
        {editandoId && <button type="button" onClick={() => { setEditandoId(null); setCantidadNueva(''); }} className="rounded-lg border border-gray-700 px-3 py-1.5 text-sm text-gray-300">Cancelar</button>}
      </div>
    </div>
  );
}

function SeccionLotes({ productoId }: { productoId: number }) {
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cantidad, setCantidad] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = async () => {
    setCargando(true);
    try { const { data } = await api.get(`/productos/${productoId}/lotes`); setLotes(data); }
    catch { setLotes([]); }
    finally { setCargando(false); }
  };
  useEffect(() => { void cargar(); }, [productoId]); // eslint-disable-line react-hooks/exhaustive-deps

  const agregar = async () => {
    if (!cantidad) return;
    setOcupado(true); setError('');
    try {
      await api.post(`/productos/${productoId}/lotes`, { cantidad: Number(cantidad), fechaVencimiento: fechaVencimiento || undefined, notas: notas || undefined });
      setCantidad(''); setFechaVencimiento(''); setNotas('');
      await cargar();
    } catch (e: any) {
      setError(e?.response?.data?.message || 'No se pudo registrar el lote.');
    } finally { setOcupado(false); }
  };

  const marcarAgotado = async (lote: Lote) => {
    setError('');
    try { await api.patch(`/productos/${productoId}/lotes/${lote.id}`, { cantidadRestante: 0, activo: false }); await cargar(); }
    catch (e: any) { setError(e?.response?.data?.message || 'No se pudo actualizar el lote.'); }
  };

  const ahora = Date.now();
  const diasPara = (fecha: string) => Math.ceil((new Date(fecha).getTime() - ahora) / 86400000);
  const lotesActivos = lotes.filter((l) => l.activo);

  return (
    <div className="space-y-3 rounded-xl border border-gray-800 p-3">
      <div>
        <p className="text-sm font-semibold text-gray-300">Lotes y vencimiento (opcional)</p>
        <p className="text-xs text-gray-500">Para productos perecederos: registra cada compra con su fecha de vencimiento y el sistema avisa antes de que se dañe. No cambia las existencias que usa el POS.</p>
      </div>
      {cargando ? <p className="text-xs text-gray-500">Cargando...</p> : lotesActivos.length > 0 && (
        <div className="space-y-2">
          {lotesActivos.map((l) => {
            const dias = l.fechaVencimiento ? diasPara(l.fechaVencimiento) : null;
            return (
              <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-gray-800 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium text-white">{l.cantidadRestante} de {l.cantidad}{l.notas ? ` · ${l.notas}` : ''}</div>
                  {l.fechaVencimiento && (
                    <div className={`text-xs ${dias !== null && dias <= 3 ? 'text-red-400' : dias !== null && dias <= 7 ? 'text-yellow-400' : 'text-gray-400'}`}>
                      Vence {new Date(l.fechaVencimiento).toLocaleDateString('es-CO')}{dias !== null ? ` (${dias < 0 ? 'vencido' : `${dias} días`})` : ''}
                    </div>
                  )}
                </div>
                <button type="button" onClick={() => marcarAgotado(l)} className="shrink-0 rounded-lg border border-gray-700 px-2 py-1 text-xs text-gray-300 hover:text-white">Marcar agotado</button>
              </div>
            );
          })}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="grid grid-cols-3 gap-2">
        <input type="number" min="1" step="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} placeholder="Cantidad recibida" className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <input type="date" value={fechaVencimiento} onChange={(e) => setFechaVencimiento(e.target.value)} className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
        <input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Notas (opcional)" className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white" />
      </div>
      <button type="button" disabled={ocupado || !cantidad} onClick={agregar} className="rounded-lg bg-orange-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50">Registrar lote</button>
    </div>
  );
}

export default function ProductosPage() {
  const { aviso, confirmar } = useNotificar();
  const tipoNegocio = useAuthStore((state) => state.usuario?.tipoNegocio);
  const esRestaurante = !tipoNegocio || tipoNegocio === 'RESTAURANTE';
  const esEnchilaMarket = useAuthStore((state) => state.usuario?.empresaId) === 2;
  const rolUsuario = useAuthStore((state) => state.usuario?.rol);
  // IVA del producto: lo ve el administrador o el gerente; solo el administrador lo cambia.
  const { config: ivaConfig, recargar: recargarIva } = useIvaProductos(rolUsuario === 'ADMIN_EMPRESA' || rolUsuario === 'GERENTE');
  const [tarifaIva, setTarifaIva] = useState<TarifaIva | ''>('');
  const usuario = useAuthStore(state => state.usuario);
  const esTrailer = usuario?.empresaId === 1;
  const puedeGestionarAdicionales = !esTrailer || usuario?.rol === 'ADMIN_EMPRESA';
  const puedeConfigurarComandas = usuario?.empresaId === 1 && ['ADMIN_EMPRESA', 'GERENTE'].includes(usuario.rol);
  const [mostrarComandas, setMostrarComandas] = useState(false);
  const [descargandoExcel, setDescargandoExcel] = useState(false);
  const descargarExcel = async () => {
    setDescargandoExcel(true);
    try {
      const respuesta = await api.get('/productos/exportar-excel', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([respuesta.data]));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = 'productos.xlsx';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    } finally {
      setDescargandoExcel(false);
    }
  };
  const iconosCategoria = esRestaurante ? ICONOS_CATEGORIA_RESTAURANTE : ICONOS_CATEGORIA_COMERCIO;
  const iconoCategoriaDefecto = esRestaurante ? '🍽️' : '📦';
  const [productos, setProductos] = useState<Producto[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const normalizarBusqueda = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const terminoBusqueda = normalizarBusqueda(busqueda);
  const productosFiltrados = productos.filter((producto) =>
    normalizarBusqueda(producto.nombre).includes(terminoBusqueda) ||
    normalizarBusqueda(producto.codigoBarras || '').includes(terminoBusqueda),
  );
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [ingredientesDisponibles, setIngredientesDisponibles] = useState<any[]>([]);
  const [adicionalesCatalogo, setAdicionalesCatalogo] = useState<Adicional[]>([]);
  const [modal, setModal] = useState(false);
  const [modalCategoria, setModalCategoria] = useState(false);
  const [modalImportar, setModalImportar] = useState(false);
  const [archivoImportar, setArchivoImportar] = useState<File | null>(null);
  const [importando, setImportando] = useState(false);
  const [resultadoImportar, setResultadoImportar] = useState<{ creados: number; totalFilas: number; errores: { fila: number; motivo: string }[] } | null>(null);
  const [errorImportar, setErrorImportar] = useState('');
  const [modalAdicionales, setModalAdicionales] = useState(false);
  const [errorAdicional, setErrorAdicional] = useState('');
  const [editando, setEditando] = useState<Producto | null>(null);
  const [editandoCategoria, setEditandoCategoria] = useState<Categoria | null>(null);
  const [selectorIconoAbierto, setSelectorIconoAbierto] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    nombre: '',
    descripcion: '',
    precio: '',
    costo: '',
    margenDeseado: '',
    categoriaId: '',
    disponible: true,
    aceptaAdicionales: true,
    codigoBarras: '',
    controlaStock: false,
    stockActual: '0',
    stockMinimo: '0',
    ventaGranel: false,
    unidadGranel: 'g',
    esCombo: false,
  });
  const [archivoImagenProducto, setArchivoImagenProducto] = useState<File | null>(null);
  const [previewImagenProducto, setPreviewImagenProducto] = useState('');
  const [recetaTemp, setRecetaTemp] = useState<IngredienteReceta[]>([]);
  const [adicionalIdsTemp, setAdicionalIdsTemp] = useState<number[]>([]);
  const [formCategoria, setFormCategoria] = useState({ nombre: '', icono: iconoCategoriaDefecto, color: '#FF6B35', parentId: '' });
  const [formAdicional, setFormAdicional] = useState<{ id: number | null; nombre: string; precio: string; ingredienteId: string; cantidad: string; empaqueParaLlevar?: boolean }>({
    id: null,
    nombre: '',
    precio: '',
    ingredienteId: '',
    cantidad: '',
  });
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; title: string; message: string; onConfirm?: () => void | Promise<void>; confirmText?: string }>({
    open: false,
    title: '',
    message: '',
    confirmText: 'Confirmar',
  });

  useEffect(() => {
    cargarDatos();
  }, []);

  useEffect(() => {
    // Al volver de Mi tienda, muestra la foto y el precio actuales sin tocar el formulario abierto.
    const actualizarCatalogo = () => {
      void api.get<Producto[]>('/productos').then(({ data }) => setProductos(data)).catch(() => {});
    };
    window.addEventListener('focus', actualizarCatalogo);
    return () => window.removeEventListener('focus', actualizarCatalogo);
  }, []);

  const cargarDatos = async () => {
    const [prods, cats, ings, adic] = await Promise.all([
      api.get('/productos'),
      api.get('/categorias'),
      api.get('/inventario'),
      api.get('/adicionales'),
    ]);
    setProductos(prods.data);
    setCategorias(cats.data);
    setIngredientesDisponibles(ings.data);
    setAdicionalesCatalogo(adic.data);
  };

  const abrirModal = (producto?: Producto) => {
    if (producto) {
      setEditando(producto);
      const costoInicial = producto.costo ? Number(producto.costo) : 0;
      const precioInicial = Number(producto.precio) || 0;
      const margenInicial = costoInicial > 0 && precioInicial > 0 ? ((precioInicial - costoInicial) / costoInicial) * 100 : 0;
      const unidadGranel = producto.unidadGranel || 'g';
      const factorGranel = FACTOR_UNIDAD_GRANEL[unidadGranel] || 1;
      // precio/stock vienen del servidor en la unidad base (g o ml); se
      // convierten a la unidad elegida (ej. kg) solo para mostrarlos en el
      // formulario — se vuelve a convertir a la base al guardar.
      setTarifaIva(ivaConfig?.tarifas[producto.id]?.confirmada ? ivaConfig.tarifas[producto.id].tarifa : '');
      setForm({
        nombre: producto.nombre,
        descripcion: producto.descripcion || '',
        precio: producto.ventaGranel ? String(Number(producto.precio) * factorGranel) : producto.precio,
        costo: producto.costo !== null && producto.costo !== undefined ? String(Number(producto.costo) * (producto.ventaGranel ? factorGranel : 1)) : '',
        margenDeseado: margenInicial > 0 ? String(Math.round(margenInicial * 10) / 10) : '',
        categoriaId: String(producto.categoria.id),
        disponible: producto.disponible,
        aceptaAdicionales: producto.aceptaAdicionales ?? true,
        codigoBarras: producto.codigoBarras || '',
        controlaStock: producto.controlaStock ?? false,
        stockActual: producto.ventaGranel ? String((producto.stockActual ?? 0) / factorGranel) : String(producto.stockActual ?? 0),
        stockMinimo: producto.ventaGranel ? String((producto.stockMinimo ?? 0) / factorGranel) : String(producto.stockMinimo ?? 0),
        ventaGranel: producto.ventaGranel ?? false,
        unidadGranel,
        esCombo: producto.esCombo ?? false,
      });
      setRecetaTemp(
        producto.ingredientes.map((pi) => ({
          ingredienteId: pi.ingrediente.id,
          nombre: pi.ingrediente.nombre,
          unidad: pi.ingrediente.unidad,
          cantidad: String(pi.cantidad),
        }))
      );
      setAdicionalIdsTemp((producto.adicionales || []).map((pa) => pa.adicional.id));
      setPreviewImagenProducto(producto.imagen || '');
    } else {
      setEditando(null);
      setTarifaIva('');
      setForm({ nombre: '', descripcion: '', precio: '', costo: '', margenDeseado: '', categoriaId: '', disponible: true, aceptaAdicionales: true, codigoBarras: '', controlaStock: !esRestaurante, stockActual: '0', stockMinimo: '0', ventaGranel: false, unidadGranel: 'g', esCombo: false });
      setRecetaTemp([]);
      setAdicionalIdsTemp([]);
      setPreviewImagenProducto('');
    }
    setArchivoImagenProducto(null);
    setModal(true);
  };

  const seleccionarImagenProducto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivoImagenProducto(file);
    setPreviewImagenProducto(URL.createObjectURL(file));
  };

  const toggleAdicionalProducto = (id: number) => {
    setAdicionalIdsTemp((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const abrirCatalogoAdicionales = async () => {
    if (!puedeGestionarAdicionales) return;
    setErrorAdicional('');
    setFormAdicional({ id: null, nombre: '', precio: '', ingredienteId: '', cantidad: '' });
    setModalAdicionales(true);
    if (!esTrailer) return;
    setLoading(true);
    try {
      await api.post('/adicionales/sincronizar-ingredientes');
      const { data } = await api.get('/adicionales');
      setAdicionalesCatalogo(data);
    } catch { setErrorAdicional('No se pudieron preparar los adicionales de ingredientes. Cierra y vuelve a abrir el catálogo para reintentar.'); }
    finally { setLoading(false); }
  };

  const guardarAdicional = async () => {
    setErrorAdicional('');
    if (!formAdicional.nombre.trim() || formAdicional.precio.trim() === '' || !Number.isFinite(Number(formAdicional.precio)) || Number(formAdicional.precio) < 0) {
      setErrorAdicional('Escribe el nombre y un precio válido. Puedes usar 0 si está incluido.');
      return;
    }
    if ((formAdicional.empaqueParaLlevar || (esTrailer && formAdicional.ingredienteId)) && (!formAdicional.ingredienteId || !Number.isFinite(Number(formAdicional.cantidad)) || Number(formAdicional.cantidad) <= 0)) {
      setErrorAdicional('Indica cuánto descontar del ingrediente por cada adicional: por ejemplo, 30 gramos de queso o 1 unidad de empaque.');
      return;
    }
    setLoading(true);
    try {
      const payload = {
        nombre: formAdicional.nombre.trim(),
        precio: Number(formAdicional.precio),
        ingredienteId: formAdicional.ingredienteId ? Number(formAdicional.ingredienteId) : null,
        cantidad: formAdicional.cantidad ? Number(formAdicional.cantidad) : null,
        empaqueParaLlevar: formAdicional.empaqueParaLlevar ?? false,
      };
      if (formAdicional.id) {
        await api.patch(`/adicionales/${formAdicional.id}`, payload);
      } else {
        await api.post('/adicionales', payload);
      }
      setFormAdicional({ id: null, nombre: '', precio: '', ingredienteId: '', cantidad: '' });
      cargarDatos();
    } catch (e: unknown) {
      const respuesta = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setErrorAdicional(Array.isArray(respuesta) ? respuesta.join('. ') : respuesta || 'No se pudo guardar el adicional. Inténtalo nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  const editarAdicional = (adicional: Adicional) => {
    setErrorAdicional('');
    setFormAdicional({
      id: adicional.id,
      nombre: adicional.nombre,
      precio: String(adicional.precio),
      ingredienteId: adicional.ingredienteId ? String(adicional.ingredienteId) : '',
      cantidad: adicional.cantidad ? String(adicional.cantidad) : '',
      empaqueParaLlevar: adicional.empaqueParaLlevar ?? false,
    });
  };

  const abrirModalImportar = () => {
    setArchivoImportar(null);
    setResultadoImportar(null);
    setErrorImportar('');
    setModalImportar(true);
  };

  const importarExcel = async () => {
    if (!archivoImportar) return;
    setImportando(true);
    setErrorImportar('');
    setResultadoImportar(null);
    try {
      const formData = new FormData();
      formData.append('archivo', archivoImportar);
      const { data } = await api.post('/productos/importar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResultadoImportar(data);
      setArchivoImportar(null);
      if (data.creados > 0) cargarDatos();
    } catch (e: any) {
      setErrorImportar(e?.response?.data?.message || 'No se pudo importar el archivo');
    } finally {
      setImportando(false);
    }
  };

  const abrirConfirmacion = (title: string, message: string, onConfirm: () => void | Promise<void>, confirmText = 'Confirmar') => {
    setConfirmDialog({ open: true, title, message, onConfirm, confirmText });
  };

  const eliminarAdicional = async (id: number) => {
    abrirConfirmacion(
      'Desactivar adicional',
      '¿Deseas desactivar este adicional? Esta acción lo dejará no disponible para los clientes.',
      async () => {
        await api.delete(`/adicionales/${id}`);
        setAdicionalIdsTemp((prev) => prev.filter((x) => x !== id));
        cargarDatos();
      },
      'Desactivar'
    );
  };

  const agregarIngredienteReceta = () => {
    setRecetaTemp([...recetaTemp, { ingredienteId: null, nombre: '', unidad: 'gramos', cantidad: '' }]);
  };

  const quitarIngredienteReceta = (index: number) => {
    setRecetaTemp(recetaTemp.filter((_, i) => i !== index));
  };

  const actualizarIngredienteReceta = (index: number, campo: string, valor: any) => {
    const nuevo = [...recetaTemp];
    if (campo === 'ingredienteExistente') {
      const ing = ingredientesDisponibles.find((i) => i.id === Number(valor));
      if (ing) {
        nuevo[index] = { ...nuevo[index], ingredienteId: ing.id, nombre: ing.nombre, unidad: ing.unidad };
      }
    } else {
      (nuevo[index] as any)[campo] = valor;
    }
    setRecetaTemp(nuevo);
  };

  const guardar = async () => {
    if (!form.nombre || !form.precio || !form.categoriaId) return;
    setLoading(true);
    const proceso = iniciarGuardado();
    let registroGuardado = false;
    try {
      const ingredientesPayload = recetaTemp
        .filter((r) => r.cantidad)
        .map((r) => ({
          ingredienteId: r.ingredienteId,
          nombre: r.nombre,
          unidad: r.unidad,
          cantidad: Number(r.cantidad),
          stockInicial: r.stockInicial ? Number(r.stockInicial) : 0,
          stockMinimo: r.stockMinimo ? Number(r.stockMinimo) : 0,
        }));

      // El formulario muestra precio/stock en la unidad elegida (ej. kg);
      // se convierten a la unidad base (g o ml) antes de guardar, que es
      // como el servidor siempre los espera.
      const factorGranelGuardar = form.ventaGranel ? (FACTOR_UNIDAD_GRANEL[form.unidadGranel] || 1) : 1;
      const payload: any = {
        nombre: form.nombre,
        descripcion: form.descripcion,
        precio: factorGranelGuardar !== 1 ? Number(form.precio) / factorGranelGuardar : Number(form.precio),
        categoriaId: Number(form.categoriaId),
        disponible: form.disponible,
        aceptaAdicionales: form.aceptaAdicionales,
        adicionalIds: adicionalIdsTemp,
        ...(!esRestaurante ? {
          costo: form.costo ? Math.round(Number(form.costo) / factorGranelGuardar * 100) / 100 : null,
          codigoBarras: form.codigoBarras,
          controlaStock: form.controlaStock,
          ...(editando && editando.stockActual < 0 ? {} : { stockActual: Math.round(Number(form.stockActual) * factorGranelGuardar) }),
          stockMinimo: Math.round(Number(form.stockMinimo) * factorGranelGuardar),
          aceptaAdicionales: false,
          ventaGranel: form.ventaGranel,
          unidadGranel: form.ventaGranel ? form.unidadGranel : null,
          esCombo: form.esCombo,
        } : {}),
      };
      if (ingredientesPayload.length > 0) {
        payload.ingredientes = ingredientesPayload;
      }

      let guardadoId: number | null = null;
      await guardarConImagen({
        guardar: async () => (editando
          ? await api.patch(`/productos/${editando.id}`, payload)
          : await api.post('/productos', payload)).data,
        recordar: registro => { setEditando(registro); registroGuardado = true; guardadoId = registro.id; },
        subirImagen: archivoImagenProducto ? async registro => {
          const archivo = new FormData(); archivo.append('imagen', archivoImagenProducto);
          await api.post(`/productos/${registro.id}/imagen`, archivo, { headers: { 'Content-Type': 'multipart/form-data' } });
        } : undefined,
      });

      if (guardadoId && rolUsuario === 'ADMIN_EMPRESA') {
        try {
          await guardarTarifaProducto(ivaConfig, guardadoId, tarifaIva);
          recargarIva();
        } catch {
          aviso('El producto se guardó, pero no su tarifa de IVA. Puedes ajustarla en Contabilidad → Tarifas de IVA.', 'error');
        }
      }
      setModal(false);
      cargarDatos();
    } catch (e: any) {
      aviso(registroGuardado
        ? `El producto se guardó, pero su imagen no se pudo cargar. Puedes reintentar sobre este mismo producto. ${e?.response?.data?.message || ''}`
        : e?.response?.data?.message || 'No se pudo guardar el producto. Revisa los datos e inténtalo de nuevo.', 'error');
    } finally {
      // Cierra la ventana "Guardando cambios" pase lo que pase.
      terminarCarga(proceso);
      setLoading(false);
    }
  };

  const quitarImagen = async (producto: Producto) => {
    if (!(await confirmar(`Se quitará la imagen de "${producto.nombre}". El producto queda sin foto.`, { titulo: 'Quitar imagen', textoConfirmar: 'Sí, quitar' }))) return;
    await api.patch(`/productos/${producto.id}`, { imagen: null });
    cargarDatos();
  };

  const eliminar = async (id: number) => {
    abrirConfirmacion(
      'Eliminar producto',
      '¿Deseas desactivar este producto? Ya no estará disponible para la venta.',
      async () => {
        await api.delete(`/productos/${id}`);
        cargarDatos();
      },
      'Eliminar'
    );
  };

  const toggleDisponible = async (producto: Producto) => {
    await api.patch(`/productos/${producto.id}`, { disponible: !producto.disponible });
    cargarDatos();
  };

  const abrirModalCategoria = (categoria?: Categoria) => {
    if (categoria) {
      setEditandoCategoria(categoria);
      setFormCategoria({
        nombre: categoria.nombre,
        icono: categoria.icono || iconoCategoriaDefecto,
        color: categoria.color || '#FF6B35',
        parentId: categoria.parentId ? String(categoria.parentId) : '',
      });
    } else {
      setEditandoCategoria(null);
      setFormCategoria({ nombre: '', icono: iconoCategoriaDefecto, color: '#FF6B35', parentId: '' });
    }
    setSelectorIconoAbierto(false);
    setModalCategoria(true);
  };

  const guardarCategoria = async () => {
    if (!formCategoria.nombre) return;
    setLoading(true);
    try {
      if (editandoCategoria) {
        await api.patch(`/categorias/${editandoCategoria.id}`, formCategoria);
      } else {
        await api.post('/categorias', formCategoria);
      }
      setModalCategoria(false);
      setEditandoCategoria(null);
      setFormCategoria({ nombre: '', icono: iconoCategoriaDefecto, color: '#FF6B35', parentId: '' });
      cargarDatos();
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const eliminarCategoria = async (categoria: Categoria) => {
    abrirConfirmacion(
      'Eliminar categoría',
      `¿Deseas eliminar la categoría "${categoria.nombre}"? Esta acción puede afectar los productos asociados.`,
      async () => {
        setLoading(true);
        try {
          await api.delete(`/categorias/${categoria.id}`);
          cargarDatos();
        } catch (e) {
          console.error(e);
        } finally {
          setLoading(false);
        }
      },
      'Eliminar'
    );
  };

  return (
    <AuthGuard>
    <div className="min-h-screen bg-gray-950 flex flex-col">
      <Navbar />

      <div className="flex-1 p-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-white text-xl font-bold">Gestión de productos</h2>
            <Link href="/productos/historial-ventas" className="mt-2 inline-block text-sm font-medium text-orange-300 hover:underline">Historial de ventas por producto</Link>
            <p className="text-gray-500 text-sm mt-1">{productos.length} productos registrados · {categorias.length} categorías</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => abrirModalCategoria()}
              className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-white font-medium rounded-lg px-4 py-2 transition-colors"
            >
              <Tag size={16} />
              Nueva categoría
            </button>
            {esRestaurante && <button
              onClick={() => void abrirCatalogoAdicionales()} disabled={!puedeGestionarAdicionales || loading}
              className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-white font-medium rounded-lg px-4 py-2 transition-colors"
            >
              <Plus size={16} />
              Adicionales
            </button>}
            {!esRestaurante && <button
              onClick={abrirModalImportar}
              className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-white font-medium rounded-lg px-4 py-2 transition-colors"
            >
              <FileSpreadsheet size={16} />
              Importar Excel
            </button>}
            {esEnchilaMarket && (
              <button
                onClick={descargarExcel}
                disabled={descargandoExcel}
                className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 text-white font-medium rounded-lg px-4 py-2 transition-colors"
              >
                <Download size={16} />
                {descargandoExcel ? 'Generando...' : 'Descargar lista (Excel)'}
              </button>
            )}
            <button
              onClick={() => abrirModal()}
              className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-semibold rounded-lg px-4 py-2 transition-colors"
            >
              <Plus size={18} />
              Nuevo producto
            </button>
          </div>
        </div>

        {puedeConfigurarComandas && <div className="mb-4"><button type="button" onClick={() => setMostrarComandas(v => !v)} className="min-h-12 rounded-lg bg-orange-600 px-5 font-semibold text-white">{mostrarComandas ? 'Cerrar distribución de comandas' : 'Plancha y vaporera · agrupar productos'}</button></div>}
        {puedeConfigurarComandas && mostrarComandas && <ConfiguracionComandas productos={productos} />}
        {/* Chips de categorías */}
        {categorias.length > 0 && (
          <div className="flex gap-2 mb-4 flex-wrap">
            {categorias
              .filter((cat) => !cat.parentId)
              .map((cat) => (
                <div key={cat.id} className="flex flex-wrap items-center gap-2">
                  <div
                    className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full border"
                    style={{
                      backgroundColor: `${cat.color}1A`,
                      borderColor: `${cat.color}40`,
                      color: cat.color,
                    }}
                  >
                    <span>{cat.icono} {cat.nombre}</span>
                    <button
                      type="button"
                      onClick={() => abrirModalCategoria(cat)}
                      className="hover:text-white transition-colors"
                      aria-label={`Editar categoría ${cat.nombre}`}
                    >
                      <Edit size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => eliminarCategoria(cat)}
                      className="hover:text-red-400 transition-colors"
                      aria-label={`Eliminar categoría ${cat.nombre}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  {(cat.subcategorias || []).map((sub) => (
                    <div
                      key={sub.id}
                      className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                    >
                      <span>↳ {sub.nombre}</span>
                      <button
                        type="button"
                        onClick={() => abrirModalCategoria(sub)}
                        className="hover:text-white transition-colors"
                        aria-label={`Editar subcategoría ${sub.nombre}`}
                      >
                        <Edit size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => eliminarCategoria(sub)}
                        className="hover:text-red-400 transition-colors"
                        aria-label={`Eliminar subcategoría ${sub.nombre}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              ))}
          </div>
        )}

        <div className="mb-4">
          <label htmlFor="buscar-productos" className="mb-2 block text-sm text-gray-300">Buscar productos</label>
          <div className="flex items-center gap-2">
            <input
              id="buscar-productos"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre o código de barras"
              className="w-full rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-white placeholder:text-gray-500 focus:border-orange-500 focus:outline-none"
            />
            {busqueda && <button type="button" onClick={() => setBusqueda('')} className="rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:bg-gray-800">Limpiar</button>}
          </div>
          <p role="status" className="mt-2 text-xs text-gray-500">{productosFiltrados.length} de {productos.length} productos</p>
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-800">
                <th className="text-left text-gray-500 text-sm font-medium px-4 py-3">Producto</th>
                <th className="text-left text-gray-500 text-sm font-medium px-4 py-3">Categoría</th>
                <th className="text-left text-gray-500 text-sm font-medium px-4 py-3">Precio</th>
                <th className="text-left text-gray-500 text-sm font-medium px-4 py-3">Disponible</th>
                <th className="text-left text-gray-500 text-sm font-medium px-4 py-3">{esRestaurante ? 'Receta' : 'Código / existencias'}</th>
                <th className="text-right text-gray-500 text-sm font-medium px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {productosFiltrados.map((producto) => (
                <tr key={producto.id} className="hover:bg-gray-800/50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="text-white font-medium text-sm">{producto.nombre}</div>
                    {producto.descripcion && (
                      <div className="text-gray-500 text-xs mt-0.5">{producto.descripcion}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-gray-400 text-sm">
                      {producto.categoria?.icono} {producto.categoria?.nombre}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-orange-500 font-bold text-sm">
                      ${Number(producto.precio).toLocaleString()}
                    </span>
                    {!esRestaurante && producto.costo && Number(producto.costo) > 0 && (
                      <div className="text-xs text-gray-500 mt-0.5">
                        Costo ${Number(producto.costo).toLocaleString()} · Ganancia {(((Number(producto.precio) - Number(producto.costo)) / Number(producto.precio)) * 100).toFixed(0)}%
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleDisponible(producto)}
                      className={`text-xs px-2 py-1 rounded-full border transition-colors ${
                        producto.disponible
                          ? 'bg-green-500/10 border-green-500/20 text-green-400'
                          : 'bg-red-500/10 border-red-500/20 text-red-400'
                      }`}
                    >
                      {producto.disponible ? '● Disponible' : '● No disponible'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-gray-500 text-xs">
                      {esRestaurante ? `${producto.ingredientes?.length || 0} ingredientes` : `${producto.codigoBarras || 'Sin código'} · ${producto.controlaStock ? (producto.ventaGranel ? textoStockGranel(producto) : `${producto.stockActual} unidades`) : 'Sin control'}`}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      {producto.imagen && (
                        <button
                          onClick={() => quitarImagen(producto)}
                          title="Quitar imagen"
                          className="text-gray-500 hover:text-yellow-400 transition-colors"
                        >
                          <ImageOff size={16} />
                        </button>
                      )}
                      <button
                        onClick={() => abrirModal(producto)}
                        className="text-gray-500 hover:text-white transition-colors"
                      >
                        <Edit size={16} />
                      </button>
                      <button
                        onClick={() => eliminar(producto.id)}
                        className="text-gray-500 hover:text-red-400 transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {productosFiltrados.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">{terminoBusqueda ? 'No se encontraron productos con ese nombre o código de barras.' : 'No hay productos registrados.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {confirmDialog.open && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-[60]">
          <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-gray-900 p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-500/10 text-red-400">
                <Trash2 size={20} />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-bold text-white">{confirmDialog.title}</h3>
                <p className="mt-2 text-sm text-gray-300 leading-relaxed">{confirmDialog.message}</p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
                className="rounded-lg border border-gray-700 bg-gray-800 px-4 py-2 text-sm font-medium text-gray-200 hover:bg-gray-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (confirmDialog.onConfirm) {
                    await confirmDialog.onConfirm();
                  }
                  setConfirmDialog((prev) => ({ ...prev, open: false }));
                }}
                className="rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600"
              >
                {confirmDialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal producto */}
      {modal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-lg border border-gray-800 max-h-[90vh] overflow-y-auto">
            <h3 className="text-white font-bold text-lg mb-4">
              {editando ? 'Editar producto' : 'Nuevo producto'}
            </h3>

            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-gray-800 border border-gray-700 flex items-center justify-center flex-shrink-0">
                  {previewImagenProducto ? (
                    <img src={previewImagenProducto} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-3xl">📦</span>
                  )}
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1.5">Imagen del producto</label>
                  <input type="file" id="imagen-producto" accept="image/*" onChange={seleccionarImagenProducto} className="hidden" />
                  <button
                    type="button"
                    onClick={() => document.getElementById('imagen-producto')?.click()}
                    className="bg-gray-800 hover:bg-gray-700 text-white text-sm font-medium rounded-lg px-3 py-1.5 transition-colors"
                  >
                    {previewImagenProducto ? 'Cambiar imagen' : 'Subir imagen'}
                  </button>
                  <p className="text-gray-600 text-xs mt-1.5">Se muestra en el catálogo de tu tienda en línea</p>
                </div>
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Nombre</label>
                <input
                  type="text"
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                  placeholder="Nombre del producto"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label className="block text-sm text-gray-400">Descripción</label>
                  <BotonDescripcionIA productoId={editando?.id} nombre={form.nombre} categoriaId={form.categoriaId} onDescripcion={(descripcion) => setForm((f) => ({ ...f, descripcion }))} />
                </div>
                <input
                  type="text"
                  value={form.descripcion}
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                  placeholder="Descripción opcional"
                />
              </div>

              {editando && <OrigenesProductos productoId={editando.id} />}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm text-gray-400 mb-1">{form.ventaGranel ? `Precio por ${ETIQUETA_UNIDAD_GRANEL[form.unidadGranel].toLowerCase().replace(/s$/, '')}` : 'Precio'}</label>
                  <input
                    type="number"
                    value={form.precio}
                    onChange={(e) => setForm({ ...form, precio: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                    placeholder="0"
                  />
                </div>
                {ivaConfig?.responsable && (
                  <SelectorIvaProducto config={ivaConfig} valor={tarifaIva} onCambio={setTarifaIva} precio={Number(form.precio) || 0} editable={rolUsuario === 'ADMIN_EMPRESA'} />
                )}
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Categoría</label>
                  <select
                    value={form.categoriaId}
                    onChange={(e) => setForm({ ...form, categoriaId: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Selecciona</option>
                    {categorias
                      .filter((cat) => !cat.parentId)
                      .map((cat) => (
                        <optgroup key={cat.id} label={`${cat.icono || '📦'} ${cat.nombre}`}>
                          <option value={cat.id}>{cat.icono} {cat.nombre}</option>
                          {(cat.subcategorias || []).map((sub) => (
                            <option key={sub.id} value={sub.id}>↳ {sub.nombre}</option>
                          ))}
                        </optgroup>
                      ))}
                  </select>
                </div>
              </div>

              {!esRestaurante && (() => {
                const precioNum = Number(form.precio) || 0;
                const costoNum = Number(form.costo) || 0;
                const ganancia = precioNum - costoNum;
                // El margen de un producto ya hecho se piensa como "cuánto le subo al costo", no como % del precio de venta.
                const margen = costoNum > 0 && precioNum > 0 ? (ganancia / costoNum) * 100 : null;

                const actualizarCosto = (valor: string) => {
                  const costo = Number(valor) || 0;
                  const margenActual = Number(form.margenDeseado) || 0;
                  if (valor && margenActual > 0) {
                    const precioCalculado = Math.round(costo * (1 + margenActual / 100));
                    setForm({ ...form, costo: valor, precio: String(precioCalculado) });
                  } else {
                    setForm({ ...form, costo: valor });
                  }
                };
                const actualizarMargen = (valor: string) => {
                  const margenPct = Number(valor) || 0;
                  if (valor && costoNum > 0) {
                    const precioCalculado = Math.round(costoNum * (1 + margenPct / 100));
                    setForm({ ...form, margenDeseado: valor, precio: String(precioCalculado) });
                  } else {
                    setForm({ ...form, margenDeseado: valor });
                  }
                };

                return (
                  <div className="space-y-3 rounded-xl border border-gray-800 p-3">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-sm text-gray-400">Costo con IVA y envío{form.ventaGranel ? ` por ${form.unidadGranel}` : ' por unidad'}
                        <input type="number" min="0" step="0.01" value={form.costo} onChange={(e) => actualizarCosto(e.target.value)} placeholder="0" className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white" />
                      </label>
                      <label className="text-sm text-gray-400">% de ganancia que quieres
                        <input type="number" min="0" step="1" value={form.margenDeseado} onChange={(e) => actualizarMargen(e.target.value)} placeholder="Ej: 40" disabled={!form.costo} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white disabled:opacity-50" />
                      </label>
                    </div>
                    <p className="text-xs text-gray-500 -mt-1">Incluye en el costo lo pagado por el producto y su parte del envío. El IVA ya incluido no se suma otra vez. El porcentaje es tu ganancia sobre ese costo; también puedes conservar o escribir el precio de venta.</p>
                    <div className="text-sm text-gray-400">
                      Ganancia por unidad
                      <div className={`mt-1 w-full rounded-lg border px-3 py-2 font-semibold ${costoNum > 0 && precioNum > 0 ? (ganancia >= 0 ? 'border-green-500/30 bg-green-500/10 text-green-400' : 'border-red-500/30 bg-red-500/10 text-red-400') : 'border-gray-700 bg-gray-800/50 text-gray-500'}`}>
                        {costoNum > 0 && precioNum > 0 ? `$${ganancia.toLocaleString()} · ${margen!.toFixed(0)}% sobre el costo` : 'Ingresa costo y precio'}
                      </div>
                    </div>
                    <label className="block text-sm text-gray-400">Código de barras o SKU<input value={form.codigoBarras} onChange={(e) => setForm({ ...form, codigoBarras: e.target.value })} placeholder="Escanea o escribe el código" className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white" /></label>
                    {editando && <SeccionCodigosBarras producto={editando} onCambio={(actualizado) => { setEditando(actualizado); setProductos((prev) => prev.map((p) => p.id === actualizado.id ? actualizado : p)); }} />}
                    <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={form.controlaStock} onChange={(e) => setForm({ ...form, controlaStock: e.target.checked })} /> Controlar existencias</label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-sm text-gray-400">Existencias actuales{form.ventaGranel ? ` (${ETIQUETA_UNIDAD_GRANEL[form.unidadGranel].toLowerCase()})` : ''}<input type="number" min="0" step={form.ventaGranel ? '0.01' : '1'} value={form.stockActual} disabled={!!editando && editando.stockActual < 0} onChange={(e) => setForm({ ...form, stockActual: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white" /></label>
                      {editando && editando.stockActual < 0 && <p className="text-xs text-amber-200">Las existencias negativas se conservan al editar este producto. Registra lo recibido desde Inventario → Entrada o Compras para compensar las ventas pendientes.</p>}
                      <label className="text-sm text-gray-400">Mínimo para alerta{form.ventaGranel ? ` (${ETIQUETA_UNIDAD_GRANEL[form.unidadGranel].toLowerCase()})` : ''}<input type="number" min="0" step={form.ventaGranel ? '0.01' : '1'} value={form.stockMinimo} onChange={(e) => setForm({ ...form, stockMinimo: e.target.value })} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white" /></label>
                    </div>
                    <p className="text-xs text-gray-500">Las existencias se reducen al registrar la venta. Edita este valor al recibir mercancía.</p>
                    <label className="flex items-start gap-2 rounded-lg border border-gray-700 bg-gray-800/50 p-3 text-sm text-gray-300">
                      <input type="checkbox" checked={form.ventaGranel} onChange={(e) => setForm({ ...form, ventaGranel: e.target.checked })} className="mt-0.5" />
                      <span>Se vende al granel (por peso o volumen)
                        <span className="block text-xs text-gray-500">El cajero pesa o mide la cantidad exacta que pide el cliente. El precio y las existencias de arriba pasan a ser por la unidad elegida abajo. Puede combinarse con presentaciones empacadas (ej. bolsas de 250 g).</span>
                      </span>
                    </label>
                    {form.ventaGranel && (
                      <label className="block text-sm text-gray-400">Unidad de medida
                        <select
                          value={form.unidadGranel}
                          onChange={(e) => {
                            const nuevaUnidad = e.target.value;
                            const factorAnterior = FACTOR_UNIDAD_GRANEL[form.unidadGranel] || 1;
                            const factorNuevo = FACTOR_UNIDAD_GRANEL[nuevaUnidad] || 1;
                            const precioBase = Number(form.precio || 0) / factorAnterior;
                            const stockBase = Number(form.stockActual || 0) * factorAnterior;
                            const stockMinBase = Number(form.stockMinimo || 0) * factorAnterior;
                            setForm({
                              ...form,
                              unidadGranel: nuevaUnidad,
                              costo: form.costo ? String(Number(form.costo) / factorAnterior * factorNuevo) : '',
                              precio: String(precioBase * factorNuevo),
                              stockActual: String(stockBase / factorNuevo),
                              stockMinimo: String(stockMinBase / factorNuevo),
                            });
                          }}
                          className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white"
                        >
                          {Object.entries(ETIQUETA_UNIDAD_GRANEL).map(([valor, etiqueta]) => (
                            <option key={valor} value={valor}>{etiqueta}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <label className="flex items-start gap-2 rounded-lg border border-gray-700 bg-gray-800/50 p-3 text-sm text-gray-300">
                      <input type="checkbox" checked={form.esCombo} onChange={(e) => setForm({ ...form, esCombo: e.target.checked, controlaStock: e.target.checked ? false : form.controlaStock })} className="mt-0.5" />
                      <span>Es una canasta/combo (agrupa varios productos)
                        <span className="block text-xs text-gray-500">Se vende como un solo producto, pero está armado con otros de tu catálogo (ej. una canasta de verduras). Al venderla se descuenta el inventario de cada uno — no necesita existencias propias.</span>
                      </span>
                    </label>
                  </div>
                );
              })()}

              {!esRestaurante && editando && !form.esCombo && (
                <SeccionPresentaciones producto={editando} onCambio={(actualizado) => { setEditando(actualizado); setProductos((prev) => prev.map((p) => p.id === actualizado.id ? actualizado : p)); }} />
              )}

              {!esRestaurante && editando && form.esCombo && (
                <SeccionComboComponentes
                  producto={editando}
                  productosDisponibles={productos.filter((p) => p.id !== editando.id && !p.esCombo)}
                  onCambio={(actualizado) => { setEditando(actualizado); setProductos((prev) => prev.map((p) => p.id === actualizado.id ? actualizado : p)); }}
                />
              )}

              {!esRestaurante && editando && form.controlaStock && !form.esCombo && (
                <SeccionLotes productoId={editando.id} />
              )}

              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="disponible"
                  checked={form.disponible}
                  onChange={(e) => setForm({ ...form, disponible: e.target.checked })}
                  className="w-4 h-4 accent-orange-500"
                />
                <label htmlFor="disponible" className="text-gray-400 text-sm">Disponible para venta</label>
              </div>

              {esRestaurante && !esTrailer && <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="aceptaAdicionales"
                  checked={form.aceptaAdicionales}
                  onChange={(e) => setForm({ ...form, aceptaAdicionales: e.target.checked })}
                  className="w-4 h-4 accent-orange-500"
                />
                <label htmlFor="aceptaAdicionales" className="text-gray-400 text-sm">
                  Acepta adicionales en el POS <span className="text-gray-600">(desmárcalo en bebidas)</span>
                </label>
              </div>}

              {/* Receta / ingredientes */}
              {esRestaurante && <div className="border-t border-gray-800 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm text-gray-400">Receta (ingredientes)</label>
                  <button
                    onClick={agregarIngredienteReceta}
                    className="text-orange-500 text-xs font-medium hover:text-orange-400 transition-colors flex items-center gap-1"
                  >
                    <Plus size={14} /> Agregar ingrediente
                  </button>
                </div>

                {recetaTemp.length === 0 ? (
                  <p className="text-gray-600 text-xs text-center py-3">Sin ingredientes — útil para bebidas o productos sin receta</p>
                ) : (
                  <div className="space-y-2">
                    {recetaTemp.map((ing, index) => (
                      <div key={index} className="bg-gray-800 rounded-lg p-3 space-y-2">
                        <div className="flex items-center gap-2">
                          <select
                            value={ing.ingredienteId || ''}
                            onChange={(e) => actualizarIngredienteReceta(index, 'ingredienteExistente', e.target.value)}
                            className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                          >
                            <option value="">— Elegir ingrediente existente —</option>
                            {ingredientesDisponibles.map((opt) => (
                              <option key={opt.id} value={opt.id}>{opt.nombre} ({opt.unidad})</option>
                            ))}
                          </select>
                          <button onClick={() => quitarIngredienteReceta(index)} className="text-gray-500 hover:text-red-400 transition-colors">
                            <X size={16} />
                          </button>
                        </div>

                        {!ing.ingredienteId && (
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={ing.nombre}
                              onChange={(e) => actualizarIngredienteReceta(index, 'nombre', e.target.value)}
                              placeholder="O escribe uno nuevo"
                              className="bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                            />
                            <select
                              value={ing.unidad}
                              onChange={(e) => actualizarIngredienteReceta(index, 'unidad', e.target.value)}
                              className="bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                            >
                              <option value="gramos">Gramos</option>
                              <option value="unidad">Unidad</option>
                              <option value="mililitros">Mililitros</option>
                              <option value="lonchas">Lonchas</option>
                              <option value="porciones">Porciones</option>
                              <option value="litros">Litros</option>
                            </select>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-gray-500 text-xs">Cantidad por unidad vendida</label>
                            <input
                              type="number"
                              value={ing.cantidad}
                              onChange={(e) => actualizarIngredienteReceta(index, 'cantidad', e.target.value)}
                              placeholder={`Ej: 150 ${ing.unidad}`}
                              className="w-full bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                            />
                          </div>
                          {!ing.ingredienteId && (
                            <div>
                              <label className="text-gray-500 text-xs">Stock inicial</label>
                              <input
                                type="number"
                                value={ing.stockInicial || ''}
                                onChange={(e) => actualizarIngredienteReceta(index, 'stockInicial', e.target.value)}
                                placeholder="0"
                                className="w-full bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>}

              {/* Adicionales disponibles para este producto */}
              {esRestaurante && <div className="border-t border-gray-800 pt-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-sm text-gray-400">Adicionales disponibles en el POS</label>
                  <button
                    type="button"
                    onClick={() => void abrirCatalogoAdicionales()} disabled={!puedeGestionarAdicionales || loading}
                    className="text-orange-500 text-xs font-medium hover:text-orange-400 transition-colors flex items-center gap-1"
                  >
                    <Plus size={14} /> Gestionar catálogo
                  </button>
                </div>

                <p className="text-gray-600 text-xs mb-2">
                  {esTrailer ? 'Los adicionales de comida son globales y no se asignan aquí. Solo marca los empaques automáticos que usa este producto. Las bebidas no ofrecen adicionales.' : <>Si no marcas ninguno y el producto &quot;Acepta adicionales&quot;, en el POS se ofrecen todos los
                  adicionales de la empresa. Si marcas algunos, solo se ofrecen esos.</>}
                </p>

                {adicionalesCatalogo.length === 0 ? (
                  <p className="text-gray-600 text-xs text-center py-3">
                    Aún no hay adicionales. Crea el catálogo con &quot;Gestionar catálogo&quot;.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {adicionalesCatalogo.filter(ad => !esTrailer || ad.empaqueParaLlevar).map((ad) => (
                      <button
                        type="button"
                        key={ad.id}
                        onClick={() => toggleAdicionalProducto(ad.id)}
                        className={`px-3 py-2 rounded-lg text-xs transition-colors text-left ${
                          adicionalIdsTemp.includes(ad.id)
                            ? 'bg-green-500/20 border border-green-500/50 text-green-400'
                            : 'bg-gray-800 border border-gray-700 text-gray-300 hover:border-gray-600'
                        }`}
                      >
                        {adicionalIdsTemp.includes(ad.id) ? '✓ ' : ''}
                        {ad.nombre}
                        <span className="text-gray-500"> · ${Number(ad.precio).toLocaleString()}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>}
            </div>

            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setModal(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg py-3 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={guardar}
                disabled={loading}
                className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-500/50 text-white font-bold rounded-lg py-3 transition-colors"
              >
                {loading ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal importar desde Excel */}
      {modalImportar && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-md border border-gray-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-white font-bold text-lg flex items-center gap-2">
                <FileSpreadsheet size={20} className="text-orange-500" />
                Importar productos desde Excel
              </h3>
              <button onClick={() => setModalImportar(false)} className="text-gray-500 hover:text-white transition-colors">
                <X size={20} />
              </button>
            </div>
            <p className="text-gray-500 text-sm mb-4">
              Sube un archivo .xlsx con tus productos en vez de crearlos uno por uno. Cada fila debe tener al menos nombre y precio. Para un producto que se vende a granel (por gramos), pon &quot;si&quot; en la columna &quot;granel&quot; — el precio y el stock de esa fila se interpretan en gramos.
            </p>

            <a
              href="/plantillas/plantilla-productos.xlsx"
              download
              className="flex items-center gap-2 text-orange-400 hover:text-orange-300 text-sm font-medium mb-5"
            >
              <Download size={15} />
              Descargar plantilla de ejemplo
            </a>

            <div className="mb-4">
              <label className="block text-sm text-gray-400 mb-1">Archivo Excel (.xlsx)</label>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => { setArchivoImportar(e.target.files?.[0] || null); setResultadoImportar(null); setErrorImportar(''); }}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-gray-700 file:text-white file:text-sm"
              />
            </div>

            {errorImportar && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-lg p-3 mb-4 text-sm">
                {errorImportar}
              </div>
            )}

            {resultadoImportar && (
              <div className="mb-4 space-y-2">
                <div className="bg-green-500/10 border border-green-500/20 text-green-400 rounded-lg p-3 text-sm">
                  ✅ {resultadoImportar.creados} de {resultadoImportar.totalFilas} producto(s) importado(s) correctamente.
                </div>
                {resultadoImportar.errores.length > 0 && (
                  <div className="bg-yellow-500/10 border border-yellow-500/20 text-yellow-400 rounded-lg p-3 text-sm max-h-40 overflow-y-auto">
                    <p className="font-medium mb-1">{resultadoImportar.errores.length} fila(s) con problemas:</p>
                    <ul className="space-y-0.5">
                      {resultadoImportar.errores.map((err, i) => (
                        <li key={i}>Fila {err.fila}: {err.motivo}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-3 mt-2">
              <button
                onClick={() => setModalImportar(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg py-3 transition-colors"
              >
                Cerrar
              </button>
              <button
                onClick={importarExcel}
                disabled={!archivoImportar || importando}
                className="flex-1 flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-500/50 text-white font-bold rounded-lg py-3 transition-colors"
              >
                <Upload size={16} />
                {importando ? 'Importando...' : 'Importar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal categoría */}
      {modalCategoria && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-sm border border-gray-800">
            <h3 className="text-white font-bold text-lg mb-4">
              {editandoCategoria ? 'Editar categoría' : 'Nueva categoría'}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Nombre</label>
                <input
                  type="text"
                  value={formCategoria.nombre}
                  onChange={(e) => setFormCategoria({ ...formCategoria, nombre: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                  placeholder="Ej: Postobón, Hamburguesas..."
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Pertenece a</label>
                <select
                  value={formCategoria.parentId}
                  onChange={(e) => setFormCategoria({ ...formCategoria, parentId: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                >
                  <option value="">Categoría principal</option>
                  {categorias
                    .filter((cat) => !cat.parentId)
                    .map((cat) => (
                      <option key={cat.id} value={String(cat.id)}>
                        {cat.icono || '📦'} {cat.nombre}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-sm text-gray-400 mb-2">Ícono</label>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSelectorIconoAbierto((prev) => !prev)}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500 flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <span className="text-lg">{formCategoria.icono}</span>
                        <span>Seleccionar ícono</span>
                      </span>
                      <span className="text-gray-400">▾</span>
                    </button>

                    {selectorIconoAbierto && (
                      <div className="absolute z-20 mt-2 w-full rounded-xl border border-gray-700 bg-gray-900 p-2 shadow-2xl">
                        <div className="grid grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1">
                          {iconosCategoria.map((icono, index) => (
                            <button
                              key={`${icono}-${index}`}
                              type="button"
                              onClick={() => {
                                setFormCategoria({ ...formCategoria, icono });
                                setSelectorIconoAbierto(false);
                              }}
                              className={`w-10 h-10 rounded-lg border text-xl flex items-center justify-center transition-colors ${
                                formCategoria.icono === icono
                                  ? 'border-orange-500 bg-orange-500/10 ring-1 ring-orange-500/60'
                                  : 'border-gray-700 bg-gray-800 hover:border-gray-500'
                              }`}
                              title={icono}
                            >
                              {icono}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Color</label>
                  <input
                    type="color"
                    value={formCategoria.color}
                    onChange={(e) => setFormCategoria({ ...formCategoria, color: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg h-[38px] cursor-pointer"
                  />
                </div>
              </div>
              <div className="rounded-lg p-3 flex items-center gap-2" style={{ backgroundColor: `${formCategoria.color}1A` }}>
                <span style={{ color: formCategoria.color }} className="text-sm font-medium">
                  Vista previa: {formCategoria.icono} {formCategoria.nombre || 'Nombre categoría'}
                </span>
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setModalCategoria(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg py-3 transition-colors">
                Cancelar
              </button>
              <button onClick={guardarCategoria} disabled={loading} className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-500/50 text-white font-bold rounded-lg py-3 transition-colors">
                {loading ? (editandoCategoria ? 'Guardando...' : 'Creando...') : (editandoCategoria ? 'Guardar cambios' : 'Crear categoría')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal catálogo de adicionales */}
      {modalAdicionales && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-lg border border-gray-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-white font-bold text-lg">Catálogo de adicionales</h3>
              <button onClick={() => setModalAdicionales(false)} className="text-gray-500 hover:text-white transition-colors">
                <X size={18} />
              </button>
            </div>

            {esTrailer && <p className="mb-4 rounded-lg border border-orange-800 bg-orange-950/30 p-3 text-sm text-orange-100">Cada ingrediente tiene su adicional. Completa el precio y la cantidad en la unidad del inventario; al guardar queda disponible en todos los productos de comida. Las bebidas no muestran adicionales. Los empaques automáticos se asignan aparte a los productos que los usan.</p>}

            {/* Formulario alta / edición */}
            <div className="bg-gray-800 rounded-lg p-3 space-y-3 mb-4">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-gray-500 text-xs">Nombre</label>
                  <input
                    type="text"
                    value={formAdicional.nombre}
                    onChange={(e) => setFormAdicional({ ...formAdicional, nombre: e.target.value })}
                    placeholder="Ej: Extra queso"
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="text-gray-500 text-xs">Precio</label>
                  <input
                    type="number"
                    value={formAdicional.precio}
                    onChange={(e) => setFormAdicional({ ...formAdicional, precio: e.target.value })}
                    placeholder="0"
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-gray-500 text-xs">Ingrediente (opcional)</label>
                  <select
                    value={formAdicional.ingredienteId}
                    onChange={(e) => setFormAdicional({ ...formAdicional, ingredienteId: e.target.value })}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500"
                  >
                    <option value="">— Sin descuento de inventario —</option>
                    {ingredientesDisponibles.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.nombre} ({opt.unidad})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-gray-500 text-xs">Cantidad a descontar</label>
                  <input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={formAdicional.cantidad}
                    disabled={!formAdicional.ingredienteId}
                    onChange={(e) => setFormAdicional({ ...formAdicional, cantidad: e.target.value })}
                    placeholder={formAdicional.empaqueParaLlevar ? 'Ej: 1 porta por hamburguesa' : 'Ej: 20'}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-orange-500 disabled:opacity-40"
                  />
                  <label className="flex gap-2 mt-3 text-gray-300 text-xs">
                    <input type="checkbox" checked={formAdicional.empaqueParaLlevar ?? false}
                      onChange={e => setFormAdicional({ ...formAdicional, empaqueParaLlevar: e.target.checked })} />
                    Empaque automático solo para llevar
                  </label>
                  <p className="text-gray-400 text-xs mt-1">Asócialo a los productos que lo usan. Se descuenta por cada unidad para llevar. No lo incluyas también en la receta base. Precio $0 si está incluido.</p>
                </div>
              </div>
              {errorAdicional && <p role="alert" className="mb-3 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{errorAdicional}</p>}
              <div className="flex gap-2">
                {formAdicional.id && (
                  <button
                    onClick={() => setFormAdicional({ id: null, nombre: '', precio: '', ingredienteId: '', cantidad: '' })}
                    className="flex-1 bg-gray-700 hover:bg-gray-600 text-white rounded-lg py-2 text-xs transition-colors"
                  >
                    Cancelar edición
                  </button>
                )}
                <button
                  onClick={guardarAdicional}
                  disabled={loading || !formAdicional.nombre || !formAdicional.precio}
                  className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-500/40 text-white font-bold rounded-lg py-2 text-xs transition-colors"
                >
                  {formAdicional.id ? 'Guardar cambios' : 'Agregar adicional'}
                </button>
              </div>
            </div>

            {/* Lista */}
            {adicionalesCatalogo.length === 0 ? (
              <p className="text-gray-600 text-xs text-center py-4">Todavía no hay adicionales en el catálogo</p>
            ) : (
              <div className="space-y-2">
                {adicionalesCatalogo.map((ad) => (
                  <div key={ad.id} className="flex items-center gap-2 bg-gray-800 rounded-lg px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-white text-sm font-medium">
                        {ad.nombre} <span className="text-orange-500">${Number(ad.precio).toLocaleString()}</span>
                        {esTrailer && !ad.disponible && <span className="ml-2 text-amber-400">Pendiente de configurar</span>}
                      </div>
                      <div className="text-gray-500 text-xs">
                        {ad.ingrediente
                          ? `Descuenta ${ad.cantidad ?? 0} ${ad.ingrediente.unidad} de ${ad.ingrediente.nombre}`
                          : 'Sin descuento de inventario'}
                      </div>
                    </div>
                    <button aria-label={`Editar adicional ${ad.nombre}`} onClick={() => editarAdicional(ad)} className="text-gray-500 hover:text-white transition-colors">
                      <Edit size={15} />
                    </button>
                    <button onClick={() => eliminarAdicional(ad.id)} className="text-gray-500 hover:text-red-400 transition-colors">
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
    </AuthGuard>
  );
}
