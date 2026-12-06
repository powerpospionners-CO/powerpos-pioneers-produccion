# Privacidad, transparencia y accesibilidad

Revisión técnica del 5 de diciembre de 2026. Alcance: API y web de este repositorio. La landing comercial en otro repositorio no queda certificada ni modificada por estos cambios. No es un dictamen legal ni una certificación WCAG. No acredita licencias ni contratos de terceros que no se aportaron.

## Panel de control

Superadmin tiene navegación separada para empresas, soporte/horarios, planes, documentos legales y actividad. Los horarios se seleccionan por día y franjas de 15 minutos; el servidor valida y produce el texto del Centro de ayuda. Se conserva el horario anterior hasta configurar los selectores. Colombia es la zona horaria informada.

## Los veinte puntos

| Punto | Implementación y límite |
|---|---|
| 1. Privacidad | Documentos del operador editables en Superadmin → Privacidad y condiciones. Borradores privados; publicación requiere responsable, identificación, dirección, correo, teléfono y revisión. La persona responsable puede ser natural: no se inventa una sociedad. Cada tienda conserva sus políticas en Mi tienda. |
| 2. Términos | Texto base editable que distingue suscripción PowerPOS de venta de productos de una tienda. Se deben revisar condiciones comerciales reales. |
| 3. Reembolsos | Base que diferencia retracto, garantía y reversión, con referencia a Ley 1480/2011 y Ley 2439/2024. No se aplica automáticamente a todos los alimentos ni se promete devolución automática por Bold. |
| 4. Cookies | Información de almacenamiento técnico y proveedores; documento editable del operador. Tiendas tienen información técnica pública adicional. |
| 5. Banner | Medición optativa desactivada de inicio; aceptar/rechazar con controles equivalentes. Preferencias permiten retirar y recargar para detener scripts ya ejecutados. Sin medición configurada se informa solo del almacenamiento necesario. El panel no instala GA/Meta. |
| 6. Formularios | Pedidos públicos requieren aceptación en API y web; evidencia atómica con fecha, versión del formulario, textos vigentes y SHA-256. Publicidad/avisos son independientes. Registro, reserva y boletín ya verifican autorización. No se genera consentimiento retroactivo. |
| 7. Minimización | Recoger en tienda no envía dirección ni ciudad de domicilio; el pedido no exige documento, fecha de nacimiento ni datos de tarjeta. Fotografías se normalizan sin EXIF. Recursos humanos mantiene sus controles específicos. |
| 8. SDK | GA y Meta solo tras consentimiento; mapa de Google solo tras clic; Bold se carga para un pago solicitado. WhatsApp/redes son enlaces externos. Visor PDF y recursos de marca locales. El responsable debe revisar acuerdos, transferencias y retención con Hostinger, correo, Meta, Google y Bold. |
| 9. Patrones oscuros | Publicidad sin premarcar, rechazar sin impedir compra, retirar desde pie de página; no se equipara consentimiento técnico con publicidad. |
| 10. Cargos | Checkout muestra productos, descuentos, domicilio y total; API contrasta total esperado. Propina requiere decisión existente; soporte opcional figura separado en suscripción. Revisar facturación e impuestos comerciales reales antes de publicar. |
| 11. Opiniones | Reseñas requieren cuenta asociada a producto en pedido entregado y moderación. Testimonios editoriales requieren autorización, no se presentan como compra verificada. Su autenticidad documental corresponde al vendedor. |
| 12. Afirmaciones | No se agregan cifras de clientes, ahorros garantizados ni garantías jurídicas. Promociones existentes tienen fechas y condiciones. Contenido libre requiere revisión del vendedor. |
| 13. Alternativas | Imágenes informativas conservan nombre/descripcion; marca decorativa usa alternativa vacía cuando su nombre ya está en texto. La galería permite descripción. Revisar cada imagen que se publique. |
| 14. Colores | Foco visible, texto legible en navegación nueva y naranja de acción con texto oscuro; tema claro diferencia superficies. No sustituye una medición exhaustiva del contraste en todo contenido configurable. |
| 15. Teclado | Botones nativos, selectores etiquetados, enlace para saltar al contenido, foco visible; diálogos existentes gestionan foco/Escape. Se respeta movimiento reducido. |
| 16. Identidad | Operador separado del vendedor. Publicación legal bloqueada con identidad incompleta. Tiendas tienen razón social, NIT, dirección y correo propios. |
| 17. Menores | Aviso de que no es un servicio dirigido a menores. No se implementa una casilla ficticia como prueba parental. Cualquier atención deliberada a menores requiere procedimiento y verificación del representante antes de habilitarla. |
| 18. Baja | Boletín ya tiene baja sin contraseña y enlace en campañas. Avisos transaccionales se distinguen de publicidad. |
| 19. Licencias | Guía de publicación responsable junto a fotos/testimonios en Mi tienda. Pendiente aportar y conservar licencias/permisos: el software no demuestra propiedad intelectual. |
| 20. Supresión | Cuenta web ya permite eliminación autenticada. Políticas enlazan contacto para acceso, corrección y supresión adicional. No se destruyen automáticamente ventas ni soportes sujetos a conservación legal. |

## Documentos legales completos (6 de diciembre de 2026)

Superadmin → Privacidad y condiciones ofrece cinco textos base completos para Colombia, en `web/lib/legalPowerpos.ts`:

| Documento | Contenido principal |
|---|---|
| Política de tratamiento de datos personales | Responsable, papeles de responsable y encargado, datos, finalidades, sensibles y menores, autorización, derechos, consultas (10 + 5 días hábiles), reclamos (15 + 8), proveedores y transferencias, seguridad, conservación, Ley 2300 de 2023 y vigencia (Ley 1581 de 2012 y Decreto 1074 de 2015, art. 2.2.2.25.3.1). |
| Términos y condiciones del servicio | Objeto del SaaS y lo que no incluye (DIAN, asesoría), cuentas, planes y pagos sin renovación automática, uso permitido, tiendas en línea, disponibilidad, propiedad intelectual, responsabilidad, terminación con exportación en 30 días, cambios y ley aplicable. |
| Cancelaciones, retracto y reembolsos | Cancelación sin penalidad, retracto de 5 días hábiles con devolución en 15 días calendario (Ley 2439 de 2024 y Sentencia C-192 de 2026), cobros erróneos, planes mensual y anual, reversión del pago (art. 51 Ley 1480). |
| Política de cookies y almacenamiento | Almacenamiento necesario real del sistema, medición opcional solo en tiendas tras consentimiento y terceros cargados a demanda. |
| Acuerdo de tratamiento de datos para empresas | Contrato de transmisión (art. 2.2.2.25.5.2 Decreto 1074 de 2015): datos y titulares, deberes de la empresa y de PowerPOS, subencargados, incidentes, terminación y verificación. |

Los textos usan los marcadores `{responsable}`, `{identificacion}`, `{direccion}`, `{correo}`, `{telefono}` y `{fecha}`, que la página `/legal` reemplaza con la identidad publicada y la fecha de publicación. Formato simple: `## ` título, `- ` viñeta y línea vacía entre párrafos; no se interpreta HTML. Cada documento tiene el botón **Usar texto base actualizado**, que pide confirmación y no guarda hasta pulsar Guardar. La publicación exige ahora los cinco documentos.

Decisiones comerciales que el titular debe confirmar antes de publicar: no prorratear planes mensuales ni anuales salvo falla atribuible al operador, 5 días de gracia, aviso de 30 días para cambios de precio y 15 días para cambios de términos, límite de responsabilidad a lo pagado en 12 meses y plazo de 30 días para exportar datos al terminar. Los textos no son un dictamen legal; conviene una revisión final con abogado.

## Publicación y responsabilidades pendientes

No se publicaron políticas en nombre de una sociedad inexistente ni se marcaron revisiones del titular. Completar los datos del operador, revisar borradores y publicar desde el panel. Revisar por empresa las políticas de compra, bases de legitimación, plazos, encargados y permisos de contenido. La atención efectiva de solicitudes y el cumplimiento de obligaciones dependen también de la operación.

Fuentes normativas consultadas: [Ley 1581 de 2012](https://www.cancilleria.gov.co/normograma/compilacion/docs/ley_1581_2012.htm), [Ley 1480 de 2011](https://www.cancilleria.gov.co/normograma/compilacion/docs/ley_1480_2011.htm), [Ley 2439 de 2024](https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php/norma.php?i=257116). El reel indicado no pudo consultarse; no se usa como fuente jurídica.
