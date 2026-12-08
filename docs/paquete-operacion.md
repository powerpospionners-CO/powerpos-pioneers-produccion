# Paquete de operación (diciembre 2026)

Siete funciones para el día a día del local. Todas usan tablas aditivas que se crean solas la primera vez que se usan en cada sede.

## 1. Pedir desde la mesa con QR (Mesas › QR para pedir)
- Cada mesa tiene su QR firmado. El cliente lo escanea, ve el menú con precios y pide desde el celular, sin registrarse.
- Modo **El mesero lo confirma** (por defecto): el pedido aparece arriba de las mesas con sonido; al confirmarlo entra a la cuenta de la mesa y va a cocina (o imprime la comanda si la sede usa comandas).
- Modo **Directo a cocina**: entra solo a la cuenta y a cocina.
- **Renovar códigos** invalida los QR impresos. Una mesa no puede tener más de 3 pedidos esperando.
- El cliente ve «Mi cuenta» con lo que lleva la mesa y el total por pagar.
- Rutas: `GET/PUT /mesas/qr`, `GET /mesas/qr/solicitudes`, `POST /mesas/qr/solicitudes/:id/aceptar|rechazar`; públicas `GET/POST /mesa-qr/:empresa/:sede/:mesa`.

## 2. Horas de Horarios a nómina
En Horarios › Horas trabajadas, el administrador envía las horas extra de cada persona del módulo Personal como novedad (HORAS_EXTRA) ya revisada.

## 3. Resumen diario por correo
Agrega lo más vendido, las mermas valorizadas, ausencias, tardanzas, entradas sin salida y el avance de la meta del mes.

## 4. Personal vs ventas y turnos sugeridos (Horarios › Personal vs ventas)
- Costo de personal = horas marcadas × valor hora (salario ÷ 182 h o el valor manual de «Personas y PIN»). Por día y por hora, con el porcentaje frente a las ventas.
- Turnos sugeridos por día y hora según las ventas de las últimas semanas y la meta de ventas por persona-hora (o la histórica del local). Compara con lo ya programado.
- El valor que sale del salario solo lo ve el administrador de la empresa.

## 5. Compras sugeridas por proveedor (Costos › Compra sugerida)
Se asigna el proveedor habitual de cada insumo o producto y se arma un pedido por proveedor para imprimir, copiar o enviar por correo al proveedor.

## 6. Conteo de inventario desde el celular (Contar inventario)
- El administrador crea un conteo por zona; cajeros y cocina cuentan a ciegas (no ven la existencia del sistema).
- La diferencia se mide contra la existencia en el momento de contar cada ítem, así las ventas durante el conteo no se cuentan dos veces.
- Al aplicar se registran movimientos de AJUSTE.

## 7. Fichas de recetas (Recetas, y botón en Cocina)
Foto del producto, gramos de la receta de inventario (incluidas las preparaciones), pasos, tiempo, emplatado y alérgenos. Multiplicador para tandas. Editan el administrador y el gerente.
