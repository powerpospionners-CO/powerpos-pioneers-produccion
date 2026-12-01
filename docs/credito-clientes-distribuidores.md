# Crédito de clientes en pedidos de distribuidores

El distribuidor selecciona al cliente registrado al preparar el pedido. Se conserva su ID junto con el control del pedido. El pedido mantiene su distribuidor y su porcentaje de comisión.

En caja se revisa el cliente, el descuento y la condición de pago. Al seleccionar un cliente puede dejarse saldo a crédito e indicarse plazo en días o fecha de vencimiento. La cuenta por cobrar pertenece al cliente; el distribuidor sigue relacionado con la venta y conserva la comisión sobre el total después del descuento. La comisión no se libera para liquidación hasta completar el pago, según el flujo existente.

La entrega utiliza una sola transacción de venta, inventario y cartera. Los abonos iniciales y posteriores usan el flujo de caja existente; no debe crearse una cuenta manual por el mismo pedido. Administración bloquea el abono manual de cuentas del POS. Los reintentos conservan la clave original, y cambiar cliente o importes en una entrega ya confirmada se rechaza.

Financiero → Créditos de clientes y la entrada Créditos del menú muestran cliente, venta, referencia del distribuidor, monto, saldo, fecha de vencimiento y abonos. La consulta usa las mismas cuentas del POS, con páginas de 200 pendientes. Los créditos históricos mantienen su deudor original; no se reasignan sin conciliación.

Al confirmar un nuevo crédito del cliente se encola un aviso dentro de esa misma transacción. Un proceso posterior usa el correo del registro Cliente, sin sustituirlo por el del distribuidor ni por un identificador de acceso. Informa productos, valor original, abono inicial, saldo al registrar y vencimiento. Los datos financieros no se modifican si falla el envío.

Estados del correo: PENDIENTE, ENVIANDO, ENVIADO (aceptado por el servidor, no confirmación de lectura), SIN_CORREO y REVISAR. Un resultado incierto no se reenvía automáticamente para evitar mensajes duplicados. El proceso respeta BACKGROUND_JOBS_ENABLED y el contexto de cada sede. Se necesita SMTP configurado y correo válido del cliente.

El administrador puede reintentar SIN_CORREO o REVISAR desde el panel, después de corregir el correo o la configuración. El botón indica que un resultado incierto podría repetir el mensaje; el reintento no altera la venta ni la deuda. ENVIADO y ENVIANDO no se reencolan por este botón.
