# Mejoras operativas de diciembre de 2026

## Acceso y operación

- **Inicio** reúne pendientes con enlaces a los registros originales. Respeta permisos de módulos y distingue errores de consulta de saldos cero. No agrega saldos incompatibles ni genera movimientos.
- El menú conserva la preferencia de tamaño por navegador. El POS comercial y el de restaurante incorporan favoritos por usuario y sede, búsqueda y accesos F2/F4. Los favoritos usan la selección y validación originales; F4 abre el cobro, nunca confirma una venta.
- El inventario conserva los conteos físicos revisados, los lotes y las existencias por referencia existentes. No se crea otro inventario.

## Cartera y finanzas

- **Finanzas → Créditos** ofrece vencimientos, descarga CSV de la consulta y resumen de toda la cartera pendiente de la empresa en la base seleccionada. La descarga es parcial cuando hay paginación; la pantalla lo indica.
- **Autorizar cupo y plazo por cliente** permite al administrador configurar límites para nuevas ventas a crédito en la sede. El saldo pendiente existente, el saldo nuevo después de abonos y el plazo se verifican en la misma transacción de la venta, compartida por POS y aceptación de pedidos de distribuidor. El bloqueo del cliente protege las solicitudes concurrentes. La configuración queda auditada y versionada.
- **Financiero → Revisión contable** consulta el informe contable existente para identificar partidas pendientes; no crea otro libro ni modifica registros. La conciliación bancaria y la revisión del contador siguen siendo necesarias.
- La comisión continúa vinculada al distribuidor y al valor final de la venta según las reglas existentes. La meta comercial mensual no modifica comisiones, liquidaciones ni dinero.

## Personal e impresión

- **Personal y pagos → Calendario y novedades** muestra fechas registradas y permite guardar y anular novedades con historial. Se cifran en el expediente y quedan aisladas por sede. Son insumos revisados para preparar la nómina: no liquidan por sí solas vacaciones, horas extra, aportes o deducciones.
- **Inicio → Impresión** consulta estados reales de los trabajos del agente, sin enviar el contenido del ticket al resumen. Distingue confirmación del agente, error, pendiente y ausencia de confirmación. No asegura salida de papel ni conexión física por el hecho de no haber errores. Las reimpresiones continúan desde la venta original y no se ejecutan automáticamente.

## Tiendas públicas

- Se conserva la navegación por páginas, la información propia de cada negocio, referencias, filtros, seguimiento y proceso de compra existentes.
- Se añaden entradas suaves de secciones, profundidad discreta de portada, respuesta visual en tarjetas y progreso de lectura. Funcionan sin secuestrar el desplazamiento y respetan la preferencia de movimiento reducido. No requieren modelos 3D ni añaden reservas o contenido ficticio a empresas comerciales.

## Respaldos y servicios externos

- El 5 de diciembre de 2026 se comprobó en hPanel la programación diaria y la disponibilidad de copias de archivos y bases de datos, con copia mostrada de esa fecha. No se restauró producción.
- La validación continua existente prueba exportación cifrada y restauración en una base MySQL aislada. Esta prueba técnica no certifica la recuperación de todos los datos reales del alojamiento; conviene mantener un simulacro controlado con un respaldo real en un entorno separado.
- Los recordatorios automáticos de cobro por WhatsApp requieren la cuenta de Meta y las plantillas aprobadas que aún no están conectadas. Esta entrega no activa mensajes automáticos ni presume consentimiento de clientes. Los avisos de crédito por correo y sus reintentos mantienen el comportamiento existente.
- La transmisión de nómina electrónica DIAN continúa pendiente del proveedor. No debe presentarse un comprobante interno como transmisión DIAN.

## Validación

Pruebas unitarias de límites, aislamiento, novedades, metas, estados de impresión y cortes de cartera; pruebas web de rutas privadas y vencimientos; integración de créditos concurrentes e idempotencia en PostgreSQL y MySQL mediante CI. Revisión visual con datos ficticios en escritorio y móvil. La impresora física se valida en el establecimiento, sin emitir ventas ficticias en producción.
