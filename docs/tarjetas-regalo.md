# Tarjetas de regalo

## Cómo funcionan

- **Vender una tarjeta** (`/tarjetas-regalo`): el cliente paga el valor (efectivo, tarjeta, transferencia, Nequi o Daviplata) y recibe un código `XXXX-XXXX`.
  - Es un **anticipo**, no una venta: el dinero entra a la caja abierta del cajero, pero no suma en ventas, costos ni ingresos.
  - El efectivo recibido se suma a lo que debe haber en el cajón y sale en el cierre como «TARJETAS REGALO EFECTIVO».
- **Usarla**: en el cobro del POS, de la tienda o de mesas se elige «Tarjeta de regalo» y se escribe el código.
  - Ahí sí se registra la venta, pagada con el medio `TARJETA_REGALO`, y se descuenta el saldo.
  - Si no alcanza, se divide el pago con otro medio.
  - La tarjeta no da cambio en efectivo.
- **Reglas**:
  - Cada tarjeta vale en la sede donde se vendió.
  - Vence a los 365 días.
  - Se aceptan valores de $5.000 a $2.000.000.
  - Se usa una sola tarjeta por venta.
  - No se usa en domicilios web ni en pedidos de distribuidores.
- **Anular la venta pagada con tarjeta**: el saldo vuelve a la tarjeta.
  - Las devoluciones parciales y el cambio de medio de pago no se permiten en esas ventas: se anula la venta completa y se registra de nuevo.
- **Anular una tarjeta** (solo administrador o gerente): solo si no se ha usado y la caja donde se vendió sigue abierta. El dinero se devuelve al cliente y sale del cuadre.

## Cambio en la base de datos

Se necesitan dos cosas en cada base de datos de sede. **Las dos se hacen solas**:

1. La tabla `tarjeta_regalo_registros`, que guarda tarjetas, cobros, redenciones y reintegros.
   - Se crea con `CREATE TABLE IF NOT EXISTS` la primera vez que se abre la página o se vende una tarjeta.
2. El valor `TARJETA_REGALO` en el ENUM `metodoPago` de `pedidos`, `pagos_pedido`, `operaciones_venta_caja` y `pedidos_web`.
   - Se agrega la primera vez que se vende una tarjeta en esa sede.
   - Antes se lee la definición actual en `information_schema`, para conservar la nulidad y el valor por defecto.
   - Agregar un valor al final de un ENUM no reescribe filas.

En Postgres (desarrollo) la migración `20261208000000_tarjeta_regalo` ejecuta `ALTER TYPE "MetodoPago" ADD VALUE IF NOT EXISTS 'TARJETA_REGALO'`.

### Hacerlo a mano en MySQL/MariaDB (opcional)

Solo si se quiere dejar listo antes de vender la primera tarjeta. Primero revisa la definición actual de cada columna:

```sql
SELECT TABLE_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'metodoPago'
  AND TABLE_NAME IN ('pedidos','pagos_pedido','operaciones_venta_caja','pedidos_web');
```

Luego, por cada tabla, copia el `COLUMN_TYPE` que salió y agrega `'TARJETA_REGALO'` al final, conservando `NULL`/`NOT NULL` y el `DEFAULT`. Por ejemplo, si `pedidos.metodoPago` es `enum('EFECTIVO','TARJETA','TRANSFERENCIA','NEQUI','DAVIPLATA','MIXTO','CREDITO') NOT NULL DEFAULT 'EFECTIVO'`:

```sql
ALTER TABLE `pedidos` MODIFY `metodoPago`
  enum('EFECTIVO','TARJETA','TRANSFERENCIA','NEQUI','DAVIPLATA','MIXTO','CREDITO','TARJETA_REGALO')
  NOT NULL DEFAULT 'EFECTIVO';
```

No cambies el orden de los valores existentes. Si la columna ya incluye `TARJETA_REGALO`, no hay nada que hacer.
