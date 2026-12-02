# Revisión del módulo financiero — 1 de diciembre de 2026

Revisión de código y pruebas automatizadas. No es una conciliación de los registros reales de producción ni certificación contable. No se modificaron pagos, ventas o deudas de clientes durante la revisión.

## Conexiones revisadas

| Flujo | Control revisado y evidencia de pruebas |
| --- | --- |
| Ventas, caja y créditos | Una venta causa ingreso y cuenta por cobrar; el cobro entra a caja sin volver a causar la venta. Los abonos iniciales usan operaciones de cobro. |
| Distribuidores | El cliente conserva la deuda y el distribuidor la atribución del pedido. La comisión usa el total después del descuento y solo se liquida con pago completo. El bloqueo de la liquidación y su vínculo al pedido evitan repetir el egreso. |
| Compras y proveedores | Recepción, inventario y egreso u obligación comparten transacción; una compra a crédito no registra una salida de dinero anticipada. |
| Cuentas y abonos | Validación de empresa, rechazo de sobrepago, clave de operación y actualización de saldo, movimiento y auditoría en la misma transacción. Los créditos del POS se cobran desde caja. |
| Nómina | Obligaciones del neto y las deducciones; pago del neto vinculado a su comprobante. Los pagos de obligaciones no vuelven a causar gasto. Los registros históricos sin vínculo no se reconstruyen automáticamente. |
| Recaudo y conciliación | Los gastos marcados se descuentan una vez del disponible a consignar; consignar no crea un segundo gasto. Movimientos conciliados y pagos vinculados no admiten edición manual. |
| Gastos recurrentes | Una obligación por plantilla y periodo, con restricción única y bloqueo transaccional. |
| Resultados, balance y flujo | Separación de ventas devengadas, cobros y costos; exclusión de compras de inventario del gasto inmediato y de abonos de obligaciones del gasto duplicado. El balance usa saldos actuales, y el flujo solo movimientos monetarios. |
| Libro diario y PUC | Asignaciones por empresa, ventas, cartera, pagos de obligaciones, devoluciones, costos e IVA. Errores corregidos abajo. |

## Correcciones realizadas

- El libro diario ahora revierte el total de una devolución, separando el reembolso monetario de la reducción de la deuda. Antes solo contabilizaba el reembolso.
- La reposición por devolución genera el asiento de recuperación de inventario contra costo de venta. Sin reposición no se revierte el costo.
- El IVA de una devolución parcial usa los productos y valores realmente devueltos, en lugar de distribuirlo entre todos los productos originales.
- Las fechas inexistentes se rechazan antes de consultar datos, usando la validación del módulo financiero y el día de Colombia.
- Si una consulta alcanza el límite de registros del libro, se exige un periodo menor en vez de entregar silenciosamente un libro incompleto.
- Las ventas sin costo generan advertencia incluso si no hay otra venta con costo conocido en el día.

Las correcciones afectan la lectura del libro diario: no crean movimientos ni vuelven a procesar inventario o cartera.

## Límites pendientes de validación operativa

- Conciliar saldos iniciales, efectivo físico, bancos, Bold, cuentas por cobrar y por pagar contra soportes reales. Las pruebas de software no demuestran la inexistencia de duplicados históricos.
- El libro diario sigue siendo sugerido para revisión del contador. Los movimientos administrativos sin medio de pago estructurado conservan la advertencia de confirmar efectivo o banco.
- Los desgloses de IVA utilizan la configuración tributaria disponible; un cambio de tarifas requiere revisar periodos históricos. Registros antiguos sin detalle por línea conservan el respaldo disponible.
- El balance registrado no reconstruye balances históricos completos ni incorpora activos fijos o préstamos que no se hayan registrado.
- La nómina electrónica DIAN requiere su proveedor y configuración; los comprobantes internos no acreditan transmisión DIAN.
