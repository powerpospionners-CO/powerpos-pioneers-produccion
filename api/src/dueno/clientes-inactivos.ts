import { BadRequestException } from '@nestjs/common';

const DIA = 86400000;

export type CompraSede = {
  sede: string;
  cliente: { id: number; nombre: string; documento: string | null; telefono: string | null; email: string | null };
  compras: number;
  gastado: number;
  primera: Date;
  ultima: Date;
};

export function diasInactivo(valor: unknown) {
  const dias = valor === undefined || valor === '' ? 45 : Number(valor);
  if (!Number.isInteger(dias) || dias < 14 || dias > 365) throw new BadRequestException('Los días sin comprar deben estar entre 14 y 365');
  return dias;
}

// Teléfono para abrir WhatsApp: los celulares colombianos de 10 dígitos llevan el indicativo 57.
// Un fijo no tiene WhatsApp.
export function telefonoWhatsapp(telefono: string | null) {
  const d = (telefono || '').replace(/\D/g, '');
  if (/^3\d{9}$/.test(d)) return `57${d}`;
  if (/^573\d{9}$/.test(d)) return d;
  // Números de otros países solo si vienen escritos con su indicativo (+).
  return /^\s*\+/.test(telefono || '') && /^[1-9]\d{10,14}$/.test(d) ? d : null;
}

// La misma persona puede estar registrada en varias sedes: se une por documento, teléfono o correo.
function clave(c: CompraSede) {
  const doc = c.cliente.documento?.replace(/\W/g, '').toLowerCase();
  if (doc) return `d:${doc}`;
  const tel = (c.cliente.telefono || '').replace(/\D/g, '').slice(-10);
  if (tel.length >= 7) return `t:${tel}`;
  const correo = c.cliente.email?.trim().toLowerCase();
  if (correo) return `e:${correo}`;
  return `s:${c.sede}:${c.cliente.id}`;
}

// Clientes que compraban con frecuencia y llevan más de lo normal sin volver. Un cliente
// cuenta si compró al menos 2 veces y su ausencia supera los días pedidos y el doble de su
// intervalo habitual entre compras (así no aparece quien compra cada mes y lleva 35 días).
export function clientesInactivos(filas: CompraSede[], dias: number, ahora = new Date()) {
  const personas = new Map<string, { nombre: string; telefono: string | null; email: string | null; sedes: Set<string>; compras: number; gastado: number; primera: Date; ultima: Date }>();
  for (const f of filas) {
    const k = clave(f);
    const p = personas.get(k);
    if (!p) {
      personas.set(k, { nombre: f.cliente.nombre, telefono: f.cliente.telefono, email: f.cliente.email, sedes: new Set([f.sede]), compras: f.compras, gastado: f.gastado, primera: f.primera, ultima: f.ultima });
      continue;
    }
    p.sedes.add(f.sede);
    p.compras += f.compras;
    p.gastado += f.gastado;
    if (f.primera < p.primera) p.primera = f.primera;
    if (f.ultima > p.ultima) { p.ultima = f.ultima; p.nombre = f.cliente.nombre; }
    p.telefono ||= f.cliente.telefono;
    p.email ||= f.cliente.email;
  }
  const lista = [];
  for (const p of personas.values()) {
    if (p.compras < 2) continue;
    const sinComprar = Math.floor((ahora.getTime() - p.ultima.getTime()) / DIA);
    const intervalo = Math.max(1, Math.round((p.ultima.getTime() - p.primera.getTime()) / DIA / (p.compras - 1)));
    if (sinComprar < Math.max(dias, intervalo * 2)) continue;
    lista.push({
      nombre: p.nombre,
      telefono: p.telefono,
      whatsapp: telefonoWhatsapp(p.telefono),
      email: p.email,
      sedes: [...p.sedes],
      compras: p.compras,
      gastado: Math.round(p.gastado),
      ticketPromedio: Math.round(p.gastado / p.compras),
      intervaloDias: intervalo,
      ultimaCompra: p.ultima.toISOString(),
      diasSinComprar: sinComprar,
    });
  }
  // Primero los que más dinero dejaban.
  lista.sort((a, b) => b.gastado - a.gastado || a.diasSinComprar - b.diasSinComprar);
  return lista;
}
