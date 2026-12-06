# Cumplimiento legal de PowerPOS (Colombia)

Revisión técnica del 5 de diciembre de 2026 sobre la API y la web de este repositorio. No es un dictamen jurídico: reduce riesgos concretos y deja evidencia, pero la revisión final de textos y prácticas corresponde a un abogado. La landing comercial (`powerpospioneers.com`, otro repositorio) no se revisó.

## 1, 2 y 6. Términos, privacidad y reembolsos

| Quién | Dónde | Estado |
|---|---|---|
| Operador de PowerPOS | `/legal`, editable en Superadmin → Privacidad y condiciones | Cinco textos base completos: tratamiento de datos, términos del servicio, cancelaciones/retracto/reembolsos, cookies y acuerdo de tratamiento de datos para empresas. **Pendiente:** el titular debe completar su identidad, revisar y publicar. |
| Cada tienda | Políticas de compra de la tienda, editables en Mi tienda | Si la empresa no escribe términos o privacidad, la tienda muestra un texto base con su razón social, NIT (si lo publica), dirección, teléfono y correo. Las demás políticas (envíos, cambios, devoluciones) siguen siendo de la empresa. |

## 3. Cookies y consentimiento

Colombia no tiene una ley específica de cookies; se aplica la Ley 1581 de 2012 a la información que identifica personas.

- **Almacenamiento necesario** (sesión, seguridad, carrito, preferencias, pago en curso): no requiere consentimiento, solo informar. Está informado en la política de cookies y en el pie del panel.
- **Medición y publicidad** (Google Analytics y Meta Pixel, solo en tiendas que los configuren): sí requiere autorización previa. Ya están apagados hasta que el visitante acepta, con aceptar y rechazar equivalentes y retiro desde "Preferencias de cookies".
- El panel no carga herramientas de medición, así que no necesita banner.
- **Pendiente:** si la landing comercial usa analítica o píxeles, necesita su propio banner.

## 4. Dos casillas separadas en cada formulario

Componente `web/components/legal/CasillasLegales.tsx`: dos casillas obligatorias, nunca premarcadas, cada una con su enlace al documento al lado.

| Formulario | Casillas | Documento enlazado |
|---|---|---|
| Pedido de la tienda (domicilio, recoger y mesa por QR) | Términos + privacidad | Políticas de compra de la tienda |
| Reserva | Términos + privacidad | Ídem |
| Boletín (la publicidad es la finalidad declarada) | Términos + privacidad | Ídem |
| Cuenta de cliente | Términos + privacidad | Ídem |
| Registro de clientes por QR (`/registro/[slug]`) | Términos + privacidad | Textos desplegables en la misma página. **Antes no pedía ninguna autorización.** |
| Usuarios del panel (todos menos superadmin y soporte) | Términos + privacidad de PowerPOS; los administradores ven además el acuerdo de tratamiento | `/legal`. Se pide al publicar los documentos y cada vez que cambian. |

La API rechaza cada formulario si falta cualquiera de las dos aceptaciones (`exigirAceptaciones`), así que no se puede saltar desde fuera del navegador. Un formulario viejo en caché recibe "Actualiza la página".

## 5. Registro trazable de aceptaciones

- **Tiendas** (`tienda_registros`, tipo `ACEPTACION`, cifrado AES-256-GCM): formulario, fecha y hora, IP, navegador, referencia (pedido, reserva, suscriptor, cuenta o cliente) y, por separado, la aceptación de términos y de privacidad con la huella SHA-256 del texto exacto y si era texto base. El texto de cada versión se guarda una sola vez (tipo `DOC_LEGAL`). En pedidos y registro por QR la evidencia se guarda en la misma transacción que los datos: sin evidencia no hay registro.
- **Consulta:** Mi tienda → Registro de autorizaciones (solo administrador): tabla, texto exacto aceptado y descarga CSV.
- **Panel** (`ajustes_registros` de la base de control, clave `acepta-legal:<usuario>:<versión>`): usuario, rol, empresa, sede, fecha, IP, navegador y huellas de términos, privacidad y acuerdo. La copia de cada versión publicada queda en `legal-version:<versión>`.
- Las aceptaciones anteriores a este cambio (solo con fecha, o `CONSENT_PEDIDO`) se conservan; no se crea consentimiento retroactivo.

## 7. Datos mínimos

| Formulario | Obligatorio | Opcional (con su finalidad) | Cambio |
|---|---|---|---|
| Pedido | Nombre, teléfono; dirección solo para domicilio | Observaciones, correo para avisos | Sin cambio (ya era mínimo). |
| Reserva | Nombre, teléfono, fecha, hora, personas | Correo | Sin cambio. |
| Boletín | Correo o WhatsApp | Nombre | Sin cambio. |
| Cuenta de cliente | Nombre, correo, contraseña | Teléfono | **El teléfono pasó a ser opcional.** |
| Registro por QR | Nombre | Teléfono o documento (para encontrarte en caja), correo y fecha de nacimiento (saludo de cumpleaños) | **Se quitó la dirección** y se explica para qué sirve cada dato. |

Los datos de trabajadores (nómina, contratos) los define la empresa y no son formularios públicos; quedan cubiertos por el acuerdo de tratamiento.

## 8. Derechos de las imágenes

No es posible acreditar desde el código que existan licencias. Inventario:

| Imágenes | Origen | Riesgo | Acción necesaria |
|---|---|---|---|
| `web/public/catalogo-imagenes/` (271, catálogo de Enchila Market) | `api/catalogo-enchila-imagenes.json` registra 269 como "fotografía de referencia" tomadas de unos 200 sitios (MercadoLibre, Walmart, Bodega Aurrera, tiendas de otros países, recetas) y 2 generadas | **Alto.** Son fotos de terceros sin licencia. | Reemplazarlas por fotos propias o por imágenes del fabricante o distribuidor con autorización escrita. Conservar esas autorizaciones. |
| `web/public/efectivo/` (billetes y monedas) | Sin registro de fuente | Medio. El Banco de la República regula la reproducción de billetes. | Verificar las condiciones de reproducción del Banco de la República o usar ilustraciones propias. |
| `web/public/pagos/` (Nequi, Daviplata, Davivienda) | Logos de marcas | Bajo si solo indican el medio de pago aceptado. | Revisar los manuales de marca de cada entidad. |
| `web/public/tienda/portada-ingredientes.png` | Sin registro de fuente (plantilla de tienda) | Por confirmar | Confirmar autoría o licencia. |
| `web/public/marca/`, `icons/`, `icon.png`, `desktop/logo.png`, `api/src/notificaciones/assets/logo-powerpos.png` | Marca PowerPOS | Bajo | Confirmar quién creó el logo y que la titularidad es tuya. Considerar registrar la marca ante la SIC. |
| `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` | Plantilla de Next.js | Bajo | Se pueden borrar si no se usan. |
| Imágenes que suben las empresas (logos, productos, galería, testimonios) | Cada empresa | De la empresa | Los términos obligan a tener los derechos; Mi tienda tiene la guía de publicación responsable. |

## 9. Normas revisadas

| Norma | Qué exige | Estado |
|---|---|---|
| Ley 1581 de 2012 y Decreto 1074 de 2015 (Cap. 25 y 26) | Política con contenido mínimo, autorización previa e informada, prueba de la autorización, derechos, plazos (10 y 15 días hábiles), contrato de transmisión con encargados | Cubierto en textos, casillas, evidencias y acuerdo de tratamiento. Pendiente publicar. |
| Registro Nacional de Bases de Datos (Decreto 090 de 2018) | Obligatorio para sociedades y entidades sin ánimo de lucro con activos superiores a 100.000 UVT | Verificar si el titular o cada empresa está obligado. |
| Ley 1480 de 2011 (Estatuto del Consumidor) | Información veraz, precio total con impuestos, identidad del proveedor, términos visibles, retracto (art. 47), reversión del pago (art. 51), garantía, publicidad no engañosa | La tienda muestra el total antes de pagar; los textos base cubren retracto, garantía y reversión. |
| Ley 2439 de 2024 y Sentencia C-192 de 2026 | Devolución del dinero por retracto en máximo 15 días calendario | Incluido en los textos. |
| Ley 527 de 1999 | Validez de la aceptación electrónica | La evidencia guarda fecha, IP, navegador y texto exacto. |
| Ley 2300 de 2023 | Canales, horarios y frecuencia de contactos comerciales | Mencionada en la política; las campañas por correo deben respetarla. |
| Ley 1098 de 2006 (Infancia y Adolescencia) | Protección reforzada de datos de menores | El servicio no está dirigido a menores. |
| Ley 23 de 1982, Decisión Andina 351 de 1993 y Decisión 486 de 2000 | Derechos de autor y marcas | Ver punto 8: riesgo alto en el catálogo de Enchila. |
| Facturación electrónica DIAN | Los vendedores obligados deben facturar electrónicamente | PowerPOS no factura ante la DIAN; cada empresa obligada necesita su proveedor. Así lo dicen los términos. |
| Ley 1266 de 2008 (habeas data financiero) | Reglas para reportar a centrales de riesgo | No aplica mientras la cartera no se reporte a centrales. |
| Ley 1618 de 2013 y Resolución MinTIC 1519 de 2020 | Accesibilidad web, obligatoria para entidades públicas | Recomendada; ver `privacidad-transparencia-accesibilidad.md`. |

## Lo que el titular debe hacer

1. Superadmin → Privacidad y condiciones: completar la identidad, revisar los cinco textos, marcar la revisión y publicar. Al publicar, cada usuario del panel deberá aceptar en su siguiente ingreso.
2. Pedir a cada empresa que escriba sus propios términos y privacidad en Mi tienda o que confirme los textos base.
3. Reemplazar o licenciar las fotos del catálogo de Enchila y verificar las de billetes y monedas.
4. Revisar la obligación de inscribir bases de datos en el RNBD y de facturar electrónicamente.
5. Hacer una revisión final con un abogado.

Fuentes: [Ley 1581 de 2012](https://www.cancilleria.gov.co/normograma/compilacion/docs/ley_1581_2012.htm), [Ley 1480 de 2011](https://www.cancilleria.gov.co/normograma/compilacion/docs/ley_1480_2011.htm), [Ley 2439 de 2024](https://www1.funcionpublica.gov.co/eva/gestornormativo/norma_pdf.php?i=257116), [Sentencia C-192 de 2026](https://www.corteconstitucional.gov.co/relatoria/2026/C-192-26.htm), [Ley 2300 de 2023](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=213990).
