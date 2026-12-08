import { BadRequestException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { nombreFestivo } from '../dueno/pronostico';

// Horarios y asistencia. Todas las horas se interpretan en hora de Colombia (UTC-5, sin horario de verano).
const DESFASE_MS = 5 * 3600000;
// Trabajo nocturno: de 7:00 p. m. a 6:00 a. m. (Ley 2466 de 2025).
export const INICIO_NOCHE = 19 * 60;
export const FIN_NOCHE = 6 * 60;
// Jornada máxima semanal desde el 15 de julio de 2026 (Ley 2101 de 2021).
export const JORNADA_SEMANAL_MIN = 42 * 60;
// Sin turno programado, las horas extra se cuentan como referencia sobre 8 horas en el día.
export const JORNADA_DIARIA_REFERENCIA_MIN = 8 * 60;
export const TOLERANCIA_TARDE_MIN = 5;
export const TURNO_MAXIMO_MIN = 16 * 60;
// Una entrada abierta más tiempo que esto se considera olvidada (sin salida).
export const SESION_MAXIMA_MIN = 18 * 60;
export const REPETICION_MIN_MS = 60000;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function fechaValida(v: unknown, campo = 'fecha'): string {
  if (typeof v !== 'string' || !FECHA.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v)
    throw new BadRequestException(`La ${campo} no es válida`);
  return v;
}

// Fecha (AAAA-MM-DD) y minuto del día en Colombia.
export function local(d: Date) {
  const l = new Date(d.getTime() - DESFASE_MS);
  return { fecha: l.toISOString().slice(0, 10), minuto: l.getUTCHours() * 60 + l.getUTCMinutes(), dia: l.getUTCDay() };
}

export const hoyColombia = (ahora = new Date()) => local(ahora).fecha;
export const aInstante = (fecha: string, hhmm: string) => new Date(Date.parse(`${fecha}T${hhmm}:00Z`) + DESFASE_MS);
export const sumarDias = (fecha: string, n: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const hhmm = (d: Date) => { const m = local(d).minuto; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const esDescanso = (fecha: string) => new Date(`${fecha}T00:00:00Z`).getUTCDay() === 0 || !!nombreFestivo(fecha);
// Lunes de la semana de `fecha`.
export const lunes = (fecha: string) => sumarDias(fecha, -((new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7));

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validarTurno(body: any) {
  const fecha = fechaValida(body?.fecha);
  if (typeof body?.empleadoId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.empleadoId)) throw new BadRequestException('Elige la persona del turno');
  if (!HORA.test(body?.inicio ?? '') || !HORA.test(body?.fin ?? '')) throw new BadRequestException('Indica la hora de inicio y de fin (HH:MM)');
  const inicio = aInstante(fecha, body.inicio);
  // Un fin igual o anterior al inicio termina al día siguiente (turno de noche).
  let fin = aInstante(fecha, body.fin);
  if (fin <= inicio) fin = new Date(fin.getTime() + 86400000);
  const minutos = (fin.getTime() - inicio.getTime()) / 60000;
  if (minutos < 30 || minutos > TURNO_MAXIMO_MIN) throw new BadRequestException('Un turno dura entre 30 minutos y 16 horas');
  return { empleadoId: body.empleadoId as string, fecha, inicio, fin, nota: texto(body?.nota, 120) };
}

export function validarPin(v: unknown) {
  const pin = typeof v === 'string' ? v.trim() : '';
  if (!/^\d{4,6}$/.test(pin)) throw new BadRequestException('El PIN debe tener de 4 a 6 números');
  if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) throw new BadRequestException('Elige un PIN menos obvio (no repetido ni consecutivo)');
  return pin;
}

// El PIN no se guarda: se guarda una huella con la clave del servidor, única por sede.
export function huellaPin(secreto: string, empresaId: number, sucursalId: number, pin: string) {
  return createHmac('sha256', secreto).update(`asistencia:${empresaId}:${sucursalId}:${pin}`).digest('hex');
}

export function validarNombre(v: unknown) {
  const n = texto(v, 80);
  if (n.length < 2) throw new BadRequestException('Escribe el nombre de la persona');
  return n;
}

export type Intervalo = { inicio: Date; fin: Date };
export type Clasificacion = { total: number; diurnas: number; nocturnas: number; descanso: number; extraDiurna: number; extraNocturna: number };
export const SIN_MINUTOS: Clasificacion = { total: 0, diurnas: 0, nocturnas: 0, descanso: 0, extraDiurna: 0, extraNocturna: 0 };

// Clasifica minuto a minuto lo trabajado en una jornada: diurno o nocturno, en domingo o festivo,
// y extra lo que supere los minutos ordinarios de ese día (los últimos minutos trabajados).
export function clasificar(intervalos: Intervalo[], ordinarios: number): Clasificacion {
  const r = { ...SIN_MINUTOS };
  const orden = [...intervalos].sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  for (const { inicio, fin } of orden) {
    for (let t = Math.floor(inicio.getTime() / 60000) * 60000; t < fin.getTime(); t += 60000) {
      const { fecha, minuto } = local(new Date(t));
      const noche = minuto >= INICIO_NOCHE || minuto < FIN_NOCHE;
      r.total++;
      if (esDescanso(fecha)) r.descanso++;
      if (r.total > ordinarios) { if (noche) r.extraNocturna++; else r.extraDiurna++; }
      else if (noche) r.nocturnas++;
      else r.diurnas++;
    }
  }
  return r;
}

const sumar = (a: Clasificacion, b: Clasificacion): Clasificacion => ({
  total: a.total + b.total, diurnas: a.diurnas + b.diurnas, nocturnas: a.nocturnas + b.nocturnas, descanso: a.descanso + b.descanso,
  extraDiurna: a.extraDiurna + b.extraDiurna, extraNocturna: a.extraNocturna + b.extraNocturna,
});

export type Turno = { id: string; empleadoId: string; fecha: string; inicio: Date; fin: Date };
export type Marca = { id: string; empleadoId: string; fecha: string; inicio: Date; fin: Date | null; estado: string };

export type Dia = {
  fecha: string; programado: number; turnos: { inicio: string; fin: string }[]; marcas: { id: string; entrada: string; salida: string | null; estado: string }[];
  tarde: number; ausente: boolean; sinSalida: boolean; minutos: Clasificacion;
};

// Resumen de una persona en un rango: día a día y totales.
export function resumir(turnos: Turno[], marcas: Marca[], desde: string, hasta: string, ahora = new Date()) {
  const dias: Dia[] = [];
  const hoy = hoyColombia(ahora);
  let totales = { ...SIN_MINUTOS };
  let programado = 0, tardanzas = 0, minutosTarde = 0, ausencias = 0, sinSalida = 0;
  const semanas = new Map<string, number>();
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    const ts = turnos.filter((t) => t.fecha === f).sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
    const ms = marcas.filter((m) => m.fecha === f && m.estado !== 'ANULADA').sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
    if (!ts.length && !ms.length) continue;
    const prog = ts.reduce((s, t) => s + Math.round((t.fin.getTime() - t.inicio.getTime()) / 60000), 0);
    const cerradas = ms.filter((m) => m.fin) as (Marca & { fin: Date })[];
    const minutos = clasificar(cerradas.map((m) => ({ inicio: m.inicio, fin: m.fin })), prog || JORNADA_DIARIA_REFERENCIA_MIN);
    const primera = ms[0];
    const tarde = ts[0] && primera ? Math.max(0, Math.round((primera.inicio.getTime() - ts[0].inicio.getTime()) / 60000)) : 0;
    const esTarde = tarde > TOLERANCIA_TARDE_MIN;
    const terminoTurno = ts.length > 0 && ts[ts.length - 1].fin.getTime() < ahora.getTime();
    const ausente = ts.length > 0 && !ms.length && (f < hoy || terminoTurno);
    const abiertaVieja = ms.some((m) => !m.fin && (m.estado === 'SIN_SALIDA' || ahora.getTime() - m.inicio.getTime() > SESION_MAXIMA_MIN * 60000));
    dias.push({
      fecha: f, programado: prog, turnos: ts.map((t) => ({ inicio: hhmm(t.inicio), fin: hhmm(t.fin) })),
      marcas: ms.map((m) => ({ id: m.id, entrada: m.inicio.toISOString(), salida: m.fin ? m.fin.toISOString() : null, estado: m.estado })),
      tarde: esTarde ? tarde : 0, ausente, sinSalida: abiertaVieja, minutos,
    });
    totales = sumar(totales, minutos);
    programado += prog;
    if (esTarde) { tardanzas++; minutosTarde += tarde; }
    if (ausente) ausencias++;
    if (abiertaVieja) sinSalida++;
    semanas.set(lunes(f), (semanas.get(lunes(f)) ?? 0) + minutos.total);
  }
  const semanasSobreJornada = [...semanas].filter(([, m]) => m > JORNADA_SEMANAL_MIN).map(([semana, minutos]) => ({ semana, minutos }));
  return { dias, totales, programado, tardanzas, minutosTarde, ausencias, sinSalida, diasTrabajados: dias.filter((d) => d.minutos.total > 0).length, semanasSobreJornada };
}

export type EstadoHoy = 'TRABAJANDO' | 'TERMINO' | 'TARDE' | 'PENDIENTE' | 'AUSENTE' | 'SIN_TURNO';

// Estado actual de una persona para el tablero del día.
export function estadoHoy(turnos: Turno[], marcas: Marca[], ahora = new Date()): { estado: EstadoHoy; desde?: string; turno?: { inicio: string; fin: string }; tarde?: number } {
  const abierta = marcas.find((m) => !m.fin && m.estado === 'ABIERTA');
  const t = [...turnos].sort((a, b) => a.inicio.getTime() - b.inicio.getTime()).find((x) => x.fin.getTime() > ahora.getTime()) ?? turnos[turnos.length - 1];
  const turno = t ? { inicio: hhmm(t.inicio), fin: hhmm(t.fin) } : undefined;
  if (abierta) {
    const tarde = t ? Math.round((abierta.inicio.getTime() - t.inicio.getTime()) / 60000) : 0;
    return { estado: 'TRABAJANDO', desde: abierta.inicio.toISOString(), turno, ...(tarde > TOLERANCIA_TARDE_MIN ? { tarde } : {}) };
  }
  if (marcas.some((m) => m.fin && m.estado !== 'ANULADA')) return { estado: 'TERMINO', turno };
  if (!t) return { estado: 'SIN_TURNO' };
  if (ahora.getTime() >= t.fin.getTime()) return { estado: 'AUSENTE', turno };
  const retraso = Math.round((ahora.getTime() - t.inicio.getTime()) / 60000);
  if (retraso > TOLERANCIA_TARDE_MIN) return { estado: 'TARDE', turno, tarde: retraso };
  return { estado: 'PENDIENTE', turno };
}

// Código del QR de marcación de la sede. FIJO: se imprime y se pega en el local (se puede renovar).
// DINAMICO: se muestra en una pantalla del local y cambia cada minuto, así una foto no sirve después.
export const MODOS_QR = ['FIJO', 'DINAMICO'] as const;
export type ModoQr = (typeof MODOS_QR)[number];
export const VENTANA_QR_MS = 60000;
// Ventanas anteriores que se aceptan, para quien escanea justo cuando cambia el código.
const VENTANAS_TOLERADAS = 2;

export function codigoQr(secreto: string, modo: ModoQr, ahora = Date.now()) {
  if (modo === 'FIJO') return createHmac('sha256', secreto).update('fijo').digest('hex').slice(0, 24);
  return createHmac('sha256', secreto).update(`ventana:${Math.floor(ahora / VENTANA_QR_MS)}`).digest('hex').slice(0, 24);
}

export function codigoQrValido(secreto: string, modo: ModoQr, codigo: unknown, ahora = Date.now()) {
  if (typeof codigo !== 'string' || !/^[a-f0-9]{24}$/.test(codigo)) return false;
  if (modo === 'FIJO') return codigo === codigoQr(secreto, 'FIJO');
  for (let i = 0; i <= VENTANAS_TOLERADAS; i++) if (codigo === codigoQr(secreto, 'DINAMICO', ahora - i * VENTANA_QR_MS)) return true;
  return false;
}

// ---- Productividad y turnos sugeridos ----
// Horas laborales al mes con la jornada de 42 h semanales (42 × 52 / 12).
export const HORAS_MES = 182;

// Reparte minutos trabajados por fecha y hora de Colombia: clave `AAAA-MM-DD|H`.
export function minutosPorHora(intervalos: Intervalo[]) {
  const m = new Map<string, number>();
  for (const { inicio, fin } of intervalos)
    for (let t = Math.floor(inicio.getTime() / 60000) * 60000; t < fin.getTime(); t += 60000) {
      const l = local(new Date(t));
      const k = `${l.fecha}|${Math.floor(l.minuto / 60)}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  return m;
}

const mediana = (v: number[]) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b); const i = Math.floor(s.length / 2); return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

// Ventas por persona-hora en las horas con gente trabajando y ventas: referencia de productividad del local.
export function productividadHistorica(ventasHora: Map<string, number>, minutosHora: Map<string, number>) {
  const v: number[] = [];
  for (const [k, minutos] of minutosHora) {
    const ventas = ventasHora.get(k) ?? 0;
    if (minutos >= 30 && ventas > 0) v.push(ventas / (minutos / 60));
  }
  const m = mediana(v);
  return m === null ? null : Math.round(m);
}

// Personas sugeridas por día de la semana (0 = domingo) y hora, según las ventas promedio de las últimas semanas.
export function sugerirPersonal(ventasHora: Map<string, number>, semanas: number, ventasPorPersona: number, minimo = 1) {
  const suma = new Map<string, number>();
  for (const [k, ventas] of ventasHora) {
    const [fecha, hora] = k.split('|');
    const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay();
    const clave = `${dia}|${hora}`;
    suma.set(clave, (suma.get(clave) ?? 0) + ventas);
  }
  const salida: { dia: number; hora: number; ventasEsperadas: number; personas: number }[] = [];
  for (const [k, total] of suma) {
    const [dia, hora] = k.split('|').map(Number);
    const esperadas = total / Math.max(1, semanas);
    if (esperadas <= 0) continue;
    salida.push({ dia, hora, ventasEsperadas: Math.round(esperadas), personas: Math.max(minimo, Math.ceil(esperadas / ventasPorPersona)) });
  }
  return salida.sort((a, b) => a.dia - b.dia || a.hora - b.hora);
}
