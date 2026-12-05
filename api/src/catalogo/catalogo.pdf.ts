import PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

export type OpcionesCatalogo = {
  precios?: boolean;
  existencias?: boolean;
  columnas?: 2 | 3;
};
export type EmpresaCatalogo = {
  nombre: string;
  logo?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  tiendaSlug: string;
  color: string;
};
export type ProductoCatalogoPdf = {
  id: number;
  nombre: string;
  presentacion?: string | null;
  categoria?: string | null;
  descripcion?: string | null;
  origen?: string | null;
  precio?: unknown;
  imagen?: string | null;
  existencia?: number | null;
  unidadExistencia?: string;
};
const moneda = (n: unknown) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(n));
const limpiar = (s: unknown) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .trim();

export async function construirCatalogoPDF(
  empresa: EmpresaCatalogo,
  items: ProductoCatalogoPdf[],
  imagenes: Map<string, Buffer | null>,
  opciones: OpcionesCatalogo = {},
  fecha = new Date(),
): Promise<Buffer> {
  const color = /^#[0-9a-f]{6}$/i.test(empresa.color)
    ? empresa.color
    : '#0f766e';
  const dominio =
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ||
    process.env.ROOT_DOMAIN ||
    'powerpospioneers.com';
  const url = `https://${encodeURIComponent(empresa.tiendaSlug)}.${dominio}/tienda/productos`;
  const qr: Buffer = await QRCode.toBuffer(url, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
  const columnas = opciones.columnas === 3 ? 3 : 2;
  const fechaTexto = fecha.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const categorias = new Map<string, ProductoCatalogoPdf[]>();
  items.forEach((i) => {
    const c = limpiar(i.categoria) || 'Selección general';
    categorias.set(c, [...(categorias.get(c) || []), i]);
  });
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 38, left: 38, right: 38, bottom: 65 },
      bufferPages: true,
      info: {
        Title: `Catálogo - ${empresa.nombre}`,
        Author: empresa.nombre,
        Subject: 'Catálogo comercial de productos',
      },
    });
    const trozos: Buffer[] = [];
    doc.on('data', (c) => trozos.push(c));
    doc.on('end', () => resolve(Buffer.concat(trozos)));
    doc.on('error', reject);
    doc.page.margins.bottom = 0; // La portada usa su propio pie; las fichas reservan 65 puntos.
    const W = doc.page.width,
      H = doc.page.height,
      M = 38,
      contenido = W - M * 2;
    const texto = (
      s: unknown,
      x: number,
      y: number,
      ancho: number,
      tam = 10,
      tinta = '#182638',
      negrita = false,
    ) => {
      doc
        .font(negrita ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(tam)
        .fillColor(tinta)
        .text(limpiar(s), x, y, { width: ancho, lineGap: 2 });
      return doc.y;
    };
    const logo = empresa.logo ? imagenes.get(empresa.logo) : null;
    // Portada: identidad de cada empresa, sin usar fotografías de productos como logo.
    doc.rect(0, 0, W, H).fill('#f5f7f9');
    doc.rect(0, 0, W, 300).fill('#102535');
    doc.rect(M, M, 52, 5).fill(color);
    texto('SELECCIÓN DE PRODUCTOS', M, 72, contenido, 9, '#d3dfe5', true);
    texto('CATÁLOGO', M, 112, contenido, 43, '#ffffff', true);
    let nombreTam = 25;
    while (
      nombreTam > 14 &&
      doc
        .font('Helvetica-Bold')
        .fontSize(nombreTam)
        .heightOfString(limpiar(empresa.nombre), { width: contenido - 125 }) >
        85
    )
      nombreTam--;
    texto(empresa.nombre, M, 178, contenido - 125, nombreTam, '#ffffff', true);
    doc.roundedRect(W - M - 102, 168, 102, 102, 14).fill('#ffffff');
    if (logo)
      doc.image(logo, W - M - 94, 176, {
        fit: [86, 86],
        align: 'center',
        valign: 'center',
      });
    else
      texto(
        empresa.nombre
          .split(/\s+/)
          .slice(0, 2)
          .map((n) => n[0])
          .join(''),
        W - M - 93,
        198,
        84,
        25,
        color,
        true,
      );
    texto(
      'Encuentra tu próxima selección',
      M,
      330,
      contenido,
      23,
      '#142d3b',
      true,
    );
    texto(
      `${items.length} productos · ${categorias.size} categorías`,
      M,
      370,
      contenido,
      11,
      '#607180',
    );
    let cy = 410;
    for (const [categoria, productos] of [...categorias].slice(0, 8)) {
      doc
        .moveTo(M, cy + 23)
        .lineTo(W - M - 130, cy + 23)
        .strokeColor('#dbe2e8')
        .lineWidth(0.6)
        .stroke();
      texto(categoria, M, cy, contenido - 170, 10, '#334b5b');
      texto(String(productos.length), W - M - 165, cy, 35, 10, color, true);
      cy += 31;
    }
    if (categorias.size > 8)
      texto(
        `Y ${categorias.size - 8} categorías más en las páginas siguientes.`,
        M,
        cy,
        contenido - 145,
        9,
        '#607180',
      );
    doc.image(qr, W - M - 108, 420, { width: 108, height: 108 });
    texto('Explora la tienda', W - M - 112, 540, 116, 10, color, true);
    texto(
      'Escanea para consultar productos y disponibilidad actual.',
      W - M - 112,
      559,
      116,
      9,
      '#607180',
    );
    doc.link(W - M - 112, 415, 116, 180, url);
    const contactoY = H - 133;
    doc.rect(M, contactoY - 14, contenido, 1).fill('#dbe2e8');
    if (empresa.telefono)
      texto(
        `WhatsApp / teléfono: ${empresa.telefono}`,
        M,
        contactoY,
        contenido,
        10,
        '#334b5b',
        true,
      );
    if (empresa.direccion)
      texto(empresa.direccion, M, contactoY + 23, contenido, 9, '#607180');
    texto(`Generado el ${fechaTexto}`, M, H - 65, contenido, 8, '#607180');
    if (opciones.existencias)
      texto(
        'Las cantidades son una fotografía de las existencias físicas al generar este archivo.',
        M,
        H - 49,
        contenido,
        7,
        '#607180',
      );

    let y = 0;
    const nuevaPagina = (categoria: string) => {
      doc.addPage();
      doc.rect(0, 0, W, 7).fill(color);
      if (logo)
        doc.image(logo, M, 24, {
          fit: [38, 38],
          align: 'center',
          valign: 'center',
        });
      texto(
        empresa.nombre,
        logo ? M + 49 : M,
        27,
        contenido - 150,
        12,
        '#182638',
        true,
      );
      texto(
        'CATÁLOGO DE PRODUCTOS',
        logo ? M + 49 : M,
        46,
        contenido - 150,
        7,
        '#607180',
      );
      doc.image(qr, W - M - 42, 23, { width: 42, height: 42 });
      doc.link(W - M - 42, 23, 42, 42, url);
      texto(categoria, M, 88, contenido, 19, color, true);
      texto(
        opciones.existencias
          ? `Existencias físicas al ${fechaTexto}`
          : 'Consulta disponibilidad actual en nuestra tienda.',
        M,
        116,
        contenido,
        8,
        '#607180',
      );
      y = 140;
    };
    const gap = 14,
      ancho = (contenido - gap * (columnas - 1)) / columnas,
      imagenAlto = columnas === 2 ? 120 : 94;
    const medir = (item: ProductoCatalogoPdf) => {
      const anchoTexto = ancho - 24;
      const altoNombre = doc
        .font('Helvetica-Bold')
        .fontSize(columnas === 2 ? 11 : 10)
        .heightOfString(limpiar(item.nombre), {
          width: anchoTexto,
          lineGap: 2,
        });
      const altoPresentacion = item.presentacion
        ? doc
            .font('Helvetica')
            .fontSize(8)
            .heightOfString(limpiar(item.presentacion), {
              width: anchoTexto,
              lineGap: 2,
            }) + 6
        : 0;
      const altoDescripcion = item.descripcion
        ? doc
            .font('Helvetica')
            .fontSize(8)
            .heightOfString(limpiar(item.descripcion), {
              width: anchoTexto,
              lineGap: 2,
            }) + 6
        : 0;
      return {
        altoNombre,
        altoPresentacion,
        altoDescripcion,
        alto: Math.max(
          240,
          imagenAlto +
            altoNombre +
            altoPresentacion +
            altoDescripcion +
            70 +
            (opciones.existencias ? 18 : 0),
        ),
      };
    };
    for (const [categoria, productos] of categorias) {
      nuevaPagina(categoria);
      for (let inicio = 0; inicio < productos.length; inicio += columnas) {
        const fila = productos.slice(inicio, inicio + columnas),
          medidas = fila.map(medir);
        let alto = Math.max(...medidas.map((m) => m.alto));
        if (y + alto > H - 65 && y > 140)
          nuevaPagina(categoria + ' · continuación');
        // Un nombre o descripción excepcionalmente largo tiene su propia ficha, sin truncarse.
        if (alto > H - 205) {
          for (const item of fila) {
            if (y > 140) nuevaPagina(categoria + ' · detalle');
            const img = item.imagen ? imagenes.get(item.imagen) : null;
            if (img)
              doc.image(img, M, y, {
                fit: [contenido, 160],
                align: 'center',
                valign: 'center',
              });
            let cursor = y + (img ? 180 : 0);
            cursor =
              texto(item.nombre, M, cursor, contenido, 15, '#182638', true) + 8;
            if (item.presentacion)
              cursor =
                texto(item.presentacion, M, cursor, contenido, 10, '#607180') +
                8;
            if (opciones.precios !== false && item.precio != null)
              cursor =
                texto(
                  moneda(item.precio),
                  M,
                  cursor,
                  contenido,
                  13,
                  color,
                  true,
                ) + 8;
            if (opciones.existencias)
              cursor =
                texto(
                  item.existencia == null
                    ? 'Existencias: consultar'
                    : `Existencia física: ${item.existencia} ${item.unidadExistencia || 'unidades'}`,
                  M,
                  cursor,
                  contenido,
                  9,
                  '#607180',
                ) + 8;
            if (item.descripcion)
              texto(item.descripcion, M, cursor, contenido, 9, '#607180');
            y = doc.y + 22;
          }
          continue;
        }
        fila.forEach((item, index) => {
          const x = M + index * (ancho + gap);
          doc
            .roundedRect(x, y, ancho, alto, 10)
            .lineWidth(0.7)
            .fillAndStroke('#ffffff', '#dbe2e8');
          doc
            .roundedRect(x + 10, y + 10, ancho - 20, imagenAlto, 6)
            .fill('#f5f7f9');
          const img = item.imagen ? imagenes.get(item.imagen) : null;
          if (img)
            doc.image(img, x + 16, y + 15, {
              fit: [ancho - 32, imagenAlto - 10],
              align: 'center',
              valign: 'center',
            });
          else
            texto(
              'Fotografía no disponible',
              x + 16,
              y + imagenAlto / 2,
              ancho - 32,
              8,
              '#80909b',
            );
          let cursor = y + imagenAlto + 24;
          cursor =
            texto(
              item.nombre,
              x + 12,
              cursor,
              ancho - 24,
              columnas === 2 ? 11 : 10,
              '#182638',
              true,
            ) + 7;
          if (item.presentacion)
            cursor =
              texto(
                item.presentacion,
                x + 12,
                cursor,
                ancho - 24,
                8,
                '#607180',
              ) + 6;
          if (item.descripcion)
            cursor =
              texto(
                item.descripcion,
                x + 12,
                cursor,
                ancho - 24,
                8,
                '#607180',
              ) + 6;
          if (opciones.precios !== false && item.precio != null)
            texto(
              moneda(item.precio),
              x + 12,
              y + alto - (opciones.existencias ? 48 : 30),
              ancho - 24,
              13,
              color,
              true,
            );
          if (opciones.existencias)
            texto(
              item.existencia == null
                ? 'Existencias: consultar'
                : `Existencia física: ${item.existencia.toLocaleString('es-CO')} ${item.unidadExistencia || 'unidades'}`,
              x + 12,
              y + alto - 25,
              ancho - 24,
              8,
              '#607180',
            );
        });
        y += alto + gap;
      }
    }
    if (!items.length) {
      nuevaPagina('Nuestra selección');
      texto(
        'Aún no hay productos publicados en este catálogo.',
        M,
        170,
        contenido,
        12,
        '#607180',
      );
    }
    const rango = doc.bufferedPageRange();
    for (let i = 1; i < rango.count; i++) {
      doc.switchToPage(i);
      const margenInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .moveTo(M, H - 47)
        .lineTo(W - M, H - 47)
        .strokeColor('#dbe2e8')
        .lineWidth(0.5)
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#607180')
        .text(
          empresa.telefono
            ? `${empresa.telefono} · ${empresa.nombre}`
            : empresa.nombre,
          M,
          H - 36,
          { width: contenido - 90, lineBreak: false },
        );
      doc
        .font('Helvetica')
        .fontSize(7)
        .fillColor('#607180')
        .text(`${i + 1} / ${rango.count}`, W - M - 70, H - 36, {
          width: 70,
          align: 'right',
          lineBreak: false,
        });
      doc.page.margins.bottom = margenInferior;
    }
    doc.end();
  });
}
