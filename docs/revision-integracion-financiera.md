# Revisión de integración financiera — 29 de noviembre de 2026

Se revisaron los flujos de caja, ventas, crédito, devoluciones, compras, inventario/costo histórico, comisiones, propinas, cuentas administrativas, estados financieros y pagos laborales mediante sus servicios y pruebas automatizadas. Esto valida los flujos del software; no acredita que el efectivo, los bancos y todos los soportes reales hayan sido conciliados.

## Correcciones

- Los filtros de calendario de Financiero, estados y exportación incluyen todo el último día de Colombia, rechazan fechas inexistentes y conservan las horas de las fechas ISO con zona explícita.
- Se rechazan importes negativos, cero, no finitos, fuera de la capacidad de almacenamiento o con más de dos decimales. Los movimientos manuales no pueden simular ventas, costos ni comisiones; esas operaciones conservan su origen.
- Los egresos vinculados a liquidaciones de distribuidores no se pueden editar ni eliminar desde Financiero. Se conservan las protecciones de pagos laborales, compras, abonos y conciliaciones.
- Los nuevos períodos laborales causan el neto y las deducciones como cuentas por pagar. El pago al trabajador genera el movimiento y el abono juntos, sin duplicar gasto. La entrega de deducciones debe registrarse cuando realmente ocurra.
- El resumen reconoce los gastos por obligaciones registradas y excluye sus abonos del segundo reconocimiento del gasto, igual que los estados financieros. Las compras siguen entrando al inventario; el costo se reconoce al vender.
- Nómina ofrece un asistente para salud y pensión ordinarias del trabajador, con IBC del período confirmado, conceptos separados, fundamento y neto visible. Los comprobantes históricos conservan lo efectivamente registrado.

## Controles de operación que siguen requiriendo datos reales

Los cierres de caja y las conciliaciones bancarias deben confrontarse con efectivo y extractos bancarios. Los costos históricos desconocidos, las obligaciones patronales/prestaciones, las retenciones especiales y la clasificación PUC requieren datos y revisión contable. El asistente no calcula PILA, DIAN ni todas las situaciones laborales. Los costos de transacción o retenciones del adquirente de pagos necesitan su registro/conciliación con el proveedor. Una solicitud web pendiente no equivale a una venta ni un intento de pago a un pago confirmado.

No se registraron pagos, devoluciones, pedidos ni descuentos reales durante las pruebas. No se modificó el pago histórico de un millón recibido íntegramente por la trabajadora. Los importes y datos de las pruebas son ficticios.
