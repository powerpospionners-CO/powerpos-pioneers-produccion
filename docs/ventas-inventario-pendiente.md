# Ventas de caja con inventario pendiente

Opción desactivada por defecto, guardada por empresa y sede mediante AjustesService. Solo el administrador de la sede puede habilitarla o deshabilitarla en Configuración → Empresa → Ventas con inventario pendiente.

Al habilitarla, una venta de mostrador puede descontar productos aun si el saldo llega a negativo. No desactiva controlaStock: conserva el consumo original por producto/presentación/componente. Las unidades base de productos pesados se conservan. El decremento condicional es atómico y limita el saldo inferior a -9.999.999 para mantener compatibilidad con el historial Decimal(10,3).

Ejemplo: saldo 0, venta de 3 → saldo -3. Entrada de 1 → -2. Entrada de 9 → 7. Registrar una compra recibida también suma al saldo existente. No se vuelve a ejecutar la venta, cobrar o registrar costo por el hecho de ingresar mercancía.

Para sumar mercancía usar Entrada en Inventario o recepción desde Compras. Ajuste significa cantidad física final; reemplaza el saldo. Importar o editar directamente una cantidad tampoco equivale a una entrada y no debe usarse para este flujo. El formulario advierte esto cuando el saldo es negativo.

La autorización de mostrador se establece en el servidor, nunca desde el cuerpo enviado por el navegador. Web, aceptación de pedidos web y distribuidores mantienen su control de existencias. Los restaurantes conservan su lógica de ingredientes. Deshabilitar la opción no borra saldos negativos: bloquea nuevas ventas sin stock hasta que las entradas cubran el pendiente.

La venta conserva los costos configurados y sus alertas de costo desconocido; recibir mercancía posteriormente no inventa ni recalcula costos históricos. Las devoluciones y anulaciones reponen el consumo original, también cuando el saldo fue negativo. Los reintentos usan la idempotencia existente del POS.

Validación: pruebas de venta y entrada parcial y completa sin duplicación financiera, canales restringidos, habilitación por sede, tipos inválidos, granel, combos y circuito de entrada POS. Pruebas existentes de devoluciones, reintentos, compras y permisos.
