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

export async function comprobanteNomina(doc: any, firmas: any[], reclamos: any[], logo: Buffer | null = null): Promise<Buffer> {
  const d = doc.datos, e = d.empleado || {}, empresa = d.empresa || {};
  const clave = claveComprobante(e.identificacion);
  const money = (n: number) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: n % 100 ? 2 : 0, maximumFractionDigits: 2 }).format((n || 0) / 100);
  const totales = totalesNomina(d.conceptos || []);
  return new Promise((resolve, reject) => {
    const p = new PDFDocument({ size: 'A4', margins: { top: 34, bottom: 62, left: 34, right: 34 }, bufferPages: true,
      pdfVersion: '1.7ext3', userPassword: clave, ownerPassword: randomBytes(32).toString('hex'),
      permissions: { printing: 'highResolution', modifying: false, copying: false, annotating: false, fillingForms: false, contentAccessibility: true, documentAssembly: false },
      info: { Title: d.tipoPeriodo === 'PRIMA' ? 'Comprobante de prima de servicios' : 'Comprobante de nómina', Author: 'PowerPOS' },
    });
    const parts: Buffer[] = [];
    p.on('data', (b: Buffer) => parts.push(b)); p.on('error', reject); p.on('end', () => resolve(Buffer.concat(parts)));
    const x = 34, w = p.page.width - 68, half = w / 2;
    const texto = (s: string, xx: number, yy: number, width: number, bold = false, size = 8, align = 'left') => {
      p.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor('#111111').text(s, xx, yy, { width, lineGap: 1, align });
    };
    const medida = (s: string, width: number, bold = false, size = 8) => p.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).heightOfString(s, { width, lineGap: 1 });
    const borde = (xx: number, yy: number, ww: number, hh: number, fill?: string) => {
      p.save(); if (fill) p.rect(xx, yy, ww, hh).fill(fill);
      p.rect(xx, yy, ww, hh).lineWidth(0.45).strokeColor('#8a8a8a').stroke(); p.restore();
    };
    if (logo) p.image(logo, x, 38, { fit: [165, 65], align: 'left', valign: 'center' });
    texto(empresa.nombreLegal || empresa.nombre || 'Empresa', logo ? x + 200 : x, 45, logo ? w - 200 : w, true, 10, logo ? 'right' : 'left');
    texto(`NIT: ${empresa.nit || 'No registrado'}`, logo ? x + 200 : x, p.y + 5, logo ? w - 200 : w, false, 8, logo ? 'right' : 'left');
    let y = Math.max(130, p.y + 24);
    texto(d.tipoPeriodo === 'PRIMA' ? 'Liquidación de prima de servicios.' : 'Comprobante de pago de nómina.', x, y, w, true, 12, 'center'); y = p.y + 14;
    const cuenta = d.cuentaDestino;
    const datos: string[][] = [
      ['Nombres y Apellidos:', e.nombre || 'No registrado', 'Cargo:', e.cargo || 'No registrado'],
      ['Número de documento:', e.identificacion || '', 'Fecha de ingreso:', e.ingreso || 'No registrada'],
      ['Básico Mes:', e.salarioCentavos ? money(e.salarioCentavos) : 'No registrado', 'EPS:', e.eps || 'No registrada'],
      ['Periodicidad:', e.frecuencia || 'No registrada', 'Fondo de pensión:', e.fondoPensiones || 'No registrado'],
      ['Banco:', cuenta?.banco || 'No aplica / no registrado', 'Fecha del pago:', d.fechaPago || ''],
      ['Tipo de cuenta:', cuenta?.tipo || 'No aplica', 'Medio de pago:', d.medio || 'No registrado'],
      ['Cuenta:', cuenta ? `Terminada en ${cuenta.terminacion}` : 'No aplica / no registrada', 'Estado:', String(doc.estado).replace(/_/g, ' ')],
    ];
    if (d.tipoPeriodo === 'PRIMA' && d.prima) {
      datos.push(['Base mensual prima:', money(d.prima.baseCentavos), 'Días para prima:', String(d.prima.dias)]);
      datos.push(['Salario base:', money(d.prima.salarioCentavos), 'Auxilio transporte:', money(d.prima.transporteCentavos)]);
      datos.push(['Otros salariales:', money(d.prima.otrosCentavos), 'Cálculo:', 'Base × días / 360']);
    }
    // Un único recuadro, con etiquetas en negrita y valores alineados, como la referencia.
    let inicioBloque = y;
    const anchoEtiqueta = 111, anchoValor = half - anchoEtiqueta - 10;
    for (const [l1, v1, l2, v2] of datos) {
      const h = Math.max(13, medida(v1, anchoValor) + 3, medida(v2, anchoValor) + 3);
      if (y + h > 690) { borde(x, inicioBloque, w, y - inicioBloque + 4); p.addPage(); y = 42; inicioBloque = y; }
      texto(l1, x + 5, y + 4, anchoEtiqueta - 6, true); texto(v1, x + anchoEtiqueta, y + 4, anchoValor);
      texto(l2, x + half + 5, y + 4, anchoEtiqueta - 6, true); texto(v2, x + half + anchoEtiqueta, y + 4, anchoValor); y += h;
    }
    borde(x, inicioBloque, w, y - inicioBloque + 8); y += 24;
    if (y + 115 > 700) { p.addPage(); y = 42; }
    borde(x, y, w, 15);
    const mes = String(d.desde || '').slice(5, 7), anio = String(d.desde || '').slice(0, 4);
    texto(`Año: ${anio}`, x + 60, y + 3, 120); texto(d.tipoPeriodo === 'PRIMA' ? `Semestre: ${Number(mes) <= 6 ? 1 : 2}` : `Mes: ${mes}`, x + half - 30, y + 3, 90);
    texto(d.tipoPeriodo === 'PRIMA' ? `Días liquidados: ${d.prima?.dias || '—'}` : `Período: ${String(d.desde || '').slice(8)} al ${String(d.hasta || '').slice(8)}`, x + w - 155, y + 3, 145);
    y += 29; borde(x, y, w, 16);
    texto(`Desde: ${d.desde}`, x + 18, y + 3, half - 24, true); texto(`Hasta: ${d.hasta}`, x + half, y + 3, half - 18, true, 8, 'right');
    y += 29; borde(x, y, w, 15); texto('DETALLES', x, y + 3, w, true, 9, 'center'); y += 27;
    const encabezado = () => {
      for (let col = 0; col < 2; col++) {
        const xx = x + col * half; borde(xx, y, half, 31, '#f1f1f1');
        texto(col ? 'DEDUCCIONES' : 'DEVENGADO', xx + 5, y + 4, half - 10, true);
        texto('Código', xx + 5, y + 18, 34, true, 7.5); texto('Concepto', xx + 42, y + 18, half - 145, true, 7.5);
        texto('Hora/Día', xx + half - 99, y + 18, 42, true, 7.5); texto('Valor', xx + half - 54, y + 18, 48, true, 7.5, 'right');
      }
      y += 31;
    };
    encabezado(); let inicioTabla = y;
    const dev = (d.conceptos || []).filter((c: any) => c.tipo === 'DEVENGADO');
    const ded = (d.conceptos || []).filter((c: any) => c.tipo === 'DEDUCCION');
    const cerrarTabla = () => { borde(x, inicioTabla, half, y - inicioTabla); borde(x + half, inicioTabla, half, y - inicioTabla); };
    for (let i = 0; i < Math.max(dev.length, ded.length, 1); i++) {
      const h = Math.max(14, ...[dev[i], ded[i]].map(c => c ? Math.max(medida(c.nombre, half - 145, false, 7.5), medida(c.codigo || c.codigoLegal || '—', 34, false, 7)) + 5 : 14));
      if (y + h > 705) { cerrarTabla(); p.addPage(); y = 40; texto('Detalle de nómina — continuación', x, y, w, true, 10); y += 24; encabezado(); inicioTabla = y; }
      for (const [col, c, lista] of [[0, dev[i], dev], [1, ded[i], ded]] as const) {
        const xx = x + col * half;
        if (c) {
          texto(c.codigo || c.codigoLegal || '—', xx + 5, y + 3, 34, false, 7);
          texto(c.nombre, xx + 42, y + 3, half - 145, false, 7.5);
          texto(c.cantidad === undefined ? '—' : String(c.cantidad), xx + half - 99, y + 3, 42, false, 7.5, 'center');
          texto(money(c.montoCentavos), xx + half - 54, y + 3, 48, false, 7.5, 'right');
        } else if (!lista.length && i === 0) texto(col ? 'Sin deducciones registradas' : 'Sin devengados registrados', xx + 5, y + 3, half - 10, false, 7.5);
      }
      y += h;
    }
    y = Math.max(y + 9, inicioTabla + 72); cerrarTabla();
    if (y + 90 > 705) { p.addPage(); y = 42; }
    y += 15; borde(x, y, w, 19);
    texto(`TOTAL DEVENGADO:   ${money(totales.devengado)}`, x + 18, y + 5, half - 24, true);
    texto(`TOTAL DEDUCCIONES:   ${money(totales.deducido)}`, x + half + 6, y + 5, half - 18, true);
    y += 33; borde(x, y, w, 22); texto(`NETO A PAGAR:   ${money(totales.neto)}`, x, y + 6, w, true, 10, 'center');
    y += 34;
    texto(`Valor de este pago: ${money(d.montoCentavos)}   ·   Abonos anteriores: ${money(d.pagadoAnteriorCentavos)}   ·   Saldo: ${money(d.saldoTrasAbonoCentavos)}`, x, y, w, false, 7.5, 'center'); y = p.y + 11;
    const parrafo = (s: string) => { texto(s, x, y, w, false, 7); y = p.y + 5; };
    if (d.referenciaTransferencia) parrafo(`Referencia bancaria: ${d.referenciaTransferencia}`);
    if (doc.estado === 'REGISTRADO_SIN_CONFIRMAR') parrafo('Pago registrado por el empleador. El trabajador todavía no ha confirmado su recepción.');
    for (const c of ded) if (c.fundamento) parrafo(`${c.nombre} — ${c.fundamento}`);
    for (const f of firmas) parrafo(`Confirmación: ${f.nombre} · ${f.fecha} · ${f.metodo}. ${f.aceptacion}`);
    for (const r of reclamos) parrafo(`RECLAMACIÓN: ${r.reclamo} · ${r.fecha}`);
    parrafo('Valores en COP. Comprobante interno; no acredita transmisión DIAN. Su recepción no implica renuncia a derechos ni impide reclamar diferencias.');
    parrafo(`Referencia: ${doc.id}\nHuella del registro: ${d.documentoHash}`);
    const paginas = p.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      p.switchToPage(i); p.page.margins.bottom = 12;
      // Marca discreta y pie de empresa, sin insignias de certificación de terceros.
      p.save(); p.opacity(0.06).rotate(-43, { origin: [p.page.width / 2, p.page.height / 2] });
      p.font('Helvetica-Bold').fontSize(48).fillColor('#999999').text('CONFIDENCIAL', 55, p.page.height / 2 - 25, { width: w, align: 'center', lineBreak: false }); p.restore();
      texto(empresa.nombre || empresa.nombreLegal || 'Empresa', x, p.page.height - 57, w - 100, true, 7);
      if (empresa.direccion) texto(empresa.direccion, x, p.page.height - 45, w - 100, false, 6.5);
      texto(`Página ${i + 1} de ${paginas.count}`, x + w - 94, p.page.height - 44, 94, true, 7, 'right');
    }
    p.end();
  });
}
