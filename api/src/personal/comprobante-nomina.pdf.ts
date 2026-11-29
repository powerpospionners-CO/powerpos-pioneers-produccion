import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { totalesNomina } from './nomina-bancaria';
const PDFDocument = require('pdfkit');

export const AVISO_CLAVE_NOMINA = 'El comprobante PDF está protegido. Para abrirlo usa tu número de documento de identidad, sin puntos, espacios ni guiones.';

export function claveComprobante(identificacion: unknown) {
  const clave = typeof identificacion === 'string' ? identificacion.trim().replace(/[.\s-]/g, '') : '';
  if (!clave || clave.length > 40) throw new BadRequestException('Revisa la identificación del empleado antes de generar su comprobante protegido');
  return clave;
}

export async function comprobanteNomina(doc: any, firmas: any[], reclamos: any[]): Promise<Buffer> {
  const d = doc.datos, e = d.empleado || {}, empresa = d.empresa || {};
  const clave = claveComprobante(e.identificacion);
  const money = (n: number) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format((n || 0) / 100);
  const totales = totalesNomina(d.conceptos || []);
  return new Promise((resolve, reject) => {
    const p = new PDFDocument({ size: 'A4', margins: { top: 40, bottom: 60, left: 40, right: 40 }, bufferPages: true,
      pdfVersion: '1.7ext3', userPassword: clave, ownerPassword: randomBytes(32).toString('hex'),
      permissions: { printing: 'highResolution', modifying: false, copying: false, annotating: false, fillingForms: false, contentAccessibility: true, documentAssembly: false },
      info: { Title: 'Comprobante de nómina', Author: 'PowerPOS' },
    });
    const parts: Buffer[] = [];
    p.on('data', (b: Buffer) => parts.push(b)); p.on('error', reject); p.on('end', () => resolve(Buffer.concat(parts)));
    const x = 40, w = p.page.width - 80, half = w / 2;
    const text = (s: string, xx: number, yy: number, width: number, bold = false, size = 9) => p.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor('#142d32').text(s, xx, yy, { width, lineGap: 2 });
    const box = (xx: number, yy: number, ww: number, hh: number, fill?: string) => {
      p.save(); if (fill) p.rect(xx, yy, ww, hh).fill(fill);
      p.rect(xx, yy, ww, hh).lineWidth(0.5).strokeColor('#b8c3c5').stroke(); p.restore();
    };
    text(empresa.nombreLegal || empresa.nombre || 'Empresa', x, 40, w, true, 14);
    let y = p.y + 5;
    text(`NIT: ${empresa.nit || 'No registrado'}${empresa.direccion ? '  ·  ' + empresa.direccion : ''}`, x, y, w, false, 8);
    y = p.y + 14;
    p.moveTo(x, y).lineTo(x + w, y).lineWidth(2).strokeColor('#fa6900').stroke();
    text('COMPROBANTE DE NÓMINA', x, y + 14, w, true, 15); y = p.y + 15;
    const cuenta = d.cuentaDestino;
    const datos = [
      ['Nombres y apellidos', e.nombre || 'No registrado', 'Documento', e.identificacion || ''],
      ['Cargo', e.cargo || 'No registrado', 'Ingreso', e.ingreso || 'No registrado'],
      ['Básico mensual', e.salarioCentavos ? '$ ' + money(e.salarioCentavos) : 'No registrado', 'EPS', e.eps || 'No registrada'],
      ['Banco / medio', cuenta?.banco || d.medio || 'No registrado', 'Fondo de pensión', e.fondoPensiones || 'No registrado'],
      ['Cuenta de destino', cuenta ? `${cuenta.tipo} · terminada en ${cuenta.terminacion}` : 'No aplica / no registrada', 'Frecuencia', e.frecuencia || 'No registrada'],
    ];
    for (const [l1, v1, l2, v2] of datos) {
      p.font('Helvetica').fontSize(9);
      const h = Math.max(p.heightOfString(`${l1}: ${v1}`, { width: half - 16 }), p.heightOfString(`${l2}: ${v2}`, { width: half - 16 })) + 14;
      if (y + h > 700) { p.addPage(); y = 44; }
      box(x, y, half, h); box(x + half, y, half, h);
      text(`${l1}: ${v1}`, x + 8, y + 6, half - 16); text(`${l2}: ${v2}`, x + half + 8, y + 6, half - 16); y += h;
    }
    if (y + 100 > 700) { p.addPage(); y = 44; }
    y += 14; box(x, y, w, 28, '#edf2f3');
    text(`Desde: ${d.desde}     Hasta: ${d.hasta}     Pago real: ${d.fechaPago}`, x + 8, y + 8, w - 16, true, 9); y += 42;
    const heading = () => {
      for (const [col, titulo] of [[0, 'DEVENGADOS'], [1, 'DEDUCCIONES']] as const) {
        const xx = x + col * half;
        box(xx, y, half, 24, '#e8eff0'); text(titulo, xx + 7, y + 7, half - 14, true);
        box(xx, y + 24, half, 22, '#f5f7f7');
        text('Código', xx + 7, y + 31, 42, true, 8); text('Concepto', xx + 51, y + 31, half - 125, true, 8); text('Valor COP', xx + half - 72, y + 31, 65, true, 8);
      }
      y += 46;
    };
    heading();
    const dev = (d.conceptos || []).filter((c: any) => c.tipo === 'DEVENGADO');
    const ded = (d.conceptos || []).filter((c: any) => c.tipo === 'DEDUCCION');
    for (let i = 0; i < Math.max(dev.length, ded.length, 1); i++) {
      p.font('Helvetica').fontSize(8);
      const h = Math.max(26, ...[dev[i], ded[i]].map(c => c ? p.heightOfString(c.nombre, { width: half - 127 }) + 14 : 26));
      if (y + h > 710) { p.addPage(); y = 44; text('DETALLE DE NÓMINA · CONTINUACIÓN', x, y, w, true, 11); y += 28; heading(); }
      for (const [col, c, lista] of [[0, dev[i], dev], [1, ded[i], ded]] as const) {
        const xx = x + col * half; box(xx, y, half, h);
        if (c) {
          text(c.codigoLegal || '—', xx + 7, y + 7, 42, false, 7);
          text(c.nombre, xx + 51, y + 7, half - 127, false, 8);
          p.font('Helvetica').fontSize(8).fillColor('#142d32').text(money(c.montoCentavos), xx + half - 75, y + 7, { width: 68, align: 'right' });
        } else if (!lista.length && i === 0) text('Sin conceptos registrados', xx + 7, y + 7, half - 14, false, 8);
      }
      y += h;
    }
    if (y + 145 > 730) { p.addPage(); y = 44; }
    y += 14;
    box(x, y, half, 34, '#edf2f3'); box(x + half, y, half, 34, '#edf2f3');
    text(`TOTAL DEVENGADO: $ ${money(totales.devengado)}`, x + 8, y + 11, half - 16, true);
    text(`TOTAL DEDUCCIONES: $ ${money(totales.deducido)}`, x + half + 8, y + 11, half - 16, true);
    y += 46; box(x, y, w, 37, '#fff1e6'); text(`NETO DEL PERÍODO: $ ${money(totales.neto)}`, x + 12, y + 11, w - 24, true, 12);
    y += 49;
    text(`VALOR DE ESTE PAGO: $ ${money(d.montoCentavos)}   ·   Abonos anteriores: $ ${money(d.pagadoAnteriorCentavos)}   ·   Saldo: $ ${money(d.saldoTrasAbonoCentavos)}`, x, y, w, true, 9);
    y = p.y + 12;
    const parrafo = (s: string, bold = false) => { text(s, x, y, w, bold, 8); y = p.y + 8; };
    if (d.referenciaTransferencia) parrafo(`Referencia bancaria: ${d.referenciaTransferencia}`);
    parrafo(`Estado: ${String(doc.estado).replace(/_/g, ' ')}. ${doc.estado === 'REGISTRADO_SIN_CONFIRMAR' ? 'Registrado por el empleador; el trabajador todavía no ha confirmado la recepción.' : ''}`);
    for (const c of ded) if (c.fundamento) parrafo(`${c.nombre} — Fundamento: ${c.fundamento}`);
    for (const f of firmas) parrafo(`Confirmación: ${f.nombre} · ${f.fecha} · ${f.metodo}. ${f.aceptacion}`);
    for (const r of reclamos) parrafo(`RECLAMACIÓN: ${r.reclamo} · ${r.fecha}`);
    parrafo('Valores expresados en COP. Este comprobante no acredita transmisión de nómina electrónica DIAN. Conservarlo o confirmar su recepción no implica renuncia a derechos laborales ni impide presentar diferencias.');
    parrafo(`Referencia: ${doc.id}\nHuella del registro: ${d.documentoHash}`);
    const paginas = p.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      p.switchToPage(i); p.page.margins.bottom = 20;
      p.font('Helvetica').fontSize(8).fillColor('#53696d').text(`CONFIDENCIAL · Página ${i + 1} de ${paginas.count} · Generado con PowerPOS`, x, p.page.height - 39, { width: w, lineBreak: false, align: 'center' });
    }
    p.end();
  });
}
