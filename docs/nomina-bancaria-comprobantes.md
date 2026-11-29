# Cuenta de nómina y comprobante después del pago

En **Personal y pagos → Empleados**, el administrador registra banco (por ejemplo Davivienda), tipo de cuenta (ahorros o corriente) y número. El titular es el propio empleado. Los datos se almacenan cifrados en su expediente; las cuentas anteriores no se sustituyen dentro de los pagos ya registrados. El sistema no verifica titularidad contra el banco ni realiza transferencias, y no requiere claves bancarias.

Los conceptos de **Periodos y pagos** se liquidan y revisan antes de registrar el giro. Se incluyen salario, auxilios y recargos como devengados, y cada deducción como concepto separado con fundamento y soporte. El asistente permite preparar salud y pensión del trabajador dependiente ordinario al 4% cada una, con un IBC del período expresamente revisado. El servidor verifica el porcentaje y rechaza aportes duplicados o alterados. Los demás conceptos se liquidan y revisan por el responsable de nómina; no se vuelven a descontar al registrar el pago. Los aportes del empleador no se introducen como deducciones del empleado.

## Flujo

1. Realizar el giro por el canal bancario de la empresa.
2. En **Registrar giro y enviar comprobante de nómina**, seleccionar el período. La interfaz muestra devengados, deducciones, neto y saldo.
3. Revisar destino enmascarado, indicar referencia bancaria, importe efectivamente transferido, fecha y soporte PDF hasta 5 MB. Confirmar que la operación ya se realizó.
4. Registrar el pago. El servidor comprueba la versión de la cuenta del empleado, límites del saldo y ámbito de empresa/sede. Un cambio de cuenta obliga a actualizar y verificar el destino.
5. Tras confirmar la transacción de pago, se solicita el envío al correo del empleado mediante SMTP. El correo adjunta el comprobante PDF desglosado e incluye el enlace privado para confirmar recepción o presentar diferencias.

El comprobante muestra identidad de las partes, período, cada devengado, cada deducción y fundamento, totales, neto del período, valor del abono, pagos anteriores, saldo, medio, referencia bancaria y solo los últimos cuatro dígitos del destino. No expone el número completo ni identifica la creación del comprobante como una firma del trabajador. Se mantiene la advertencia sobre nómina electrónica DIAN no conectada.

## Reintentos y evidencias

Se conserva una clave de idempotencia del pago. La interfaz bloquea cambios tras iniciar una solicitud incierta y reintenta exactamente la misma operación. El servidor impide repetir el movimiento financiero y reserva una sola notificación automática por pago bajo bloqueo del registro. No mantiene abierta una transacción de base de datos durante SMTP.

Si el correo falla, el pago permanece registrado y el estado de envío lo indica. **Enviar al empleado** reintenta el envío, no el pago, y actualiza su estado. Una interrupción durante el envío puede dejarlo pendiente; debe revisarse antes de reenviar. Las copias posteriores a la confirmación del empleado mantienen su procedimiento existente.

El endpoint anterior de pagos permanece compatible para clientes previos; la interfaz actual usa el flujo de registro y envío. Las cuentas bancarias completas no se copian a contratos ni a nuevos períodos laborales. La cuenta resumida y la referencia quedan en la fotografía del pago.

## Verificación

Pruebas unitarias de validación, ceros iniciales, enmascaramiento, revisión de destino, totalización y generación de PDF. La integración sobre bases efímeras PostgreSQL y MariaDB verifica permisos, cambio de cuenta, deducciones, abonos concurrentes/idempotentes, un correo automático con PDF, fallo y reenvío sin duplicar movimientos. Los correos y datos son ficticios; no se opera contra Davivienda.

## Causación y cuentas por pagar

Los períodos nuevos crean, en la misma transacción del expediente, una cuenta por pagar por el neto del trabajador y una por cada deducción. No se genera un movimiento de dinero por crear el período. Las cuentas muestran referencias privadas sin nombre, identificación ni cuenta bancaria del empleado.

El pago desde Personal genera el egreso y el abono a la cuenta del neto conjuntamente. Si el saldo financiero difiere del expediente, se bloquea la operación para conciliarla. Los abonos no vuelven a generar gasto: tanto el resumen Financiero como los estados financieros reconocen las obligaciones del período y excluyen sus pagos de un segundo reconocimiento del gasto.

Las deducciones quedan pendientes hasta registrar su entrega real en Administración, con soporte y referencia; no se transmiten ni se pagan a PILA automáticamente. El vencimiento inicial usa la fecha programada de nómina como fecha de seguimiento interno; no calcula el calendario PILA. Los aportes patronales, prestaciones y otras obligaciones deben liquidarse y registrarse por separado. Las cuentas del neto solo se pagan desde Personal; no se pueden anular cuentas laborales desde Administración.

Los períodos y comprobantes anteriores no se recalculan ni se cambian retroactivamente. Si un empleado recibió el pago completo, no se agregan descuentos ficticios al comprobante. La incorporación de obligaciones históricas exige una conciliación específica para evitar duplicar gastos ya registrados.

## Formato y protección del comprobante

El PDF de nómina usa los datos de la empresa y la fotografía del empleado de ese pago, con cargo, ingreso, básico mensual, EPS, fondo de pensión y destino bancario enmascarado cuando estén registrados. Presenta devengados y deducciones en columnas, sus totales, el neto del período, el valor del abono y el saldo. No incluye datos de retiro ficticios en un pago ordinario ni copia marcas de terceros.

Se cifra con AES-256. La clave de apertura es el documento de identidad del empleado del comprobante, conservando ceros iniciales y quitando puntos, espacios y guiones. Una identificación ausente impide generar el comprobante protegido; nunca se crea una clave vacía. La clave de propietario es aleatoria y no se reutiliza la cédula para permitir modificaciones.

La invitación inicial y el envío posterior a la confirmación adjuntan el PDF cifrado. El correo explica cómo abrirlo, sin incluir el número de identidad. La copia de nómina por correo ya no adjunta el ZIP de evidencias en texto abierto: las constancias se incluyen en el PDF protegido. La descarga administrativa del expediente conserva sus controles de acceso y el paquete de evidencias. Los contratos y políticas conservan su flujo propio; el cambio de formato/cifrado corresponde a los comprobantes de nómina.

El documento es un comprobante interno, no certifica transmisión DIAN ni sustituye PILA. Las descargas regeneradas presentan los datos originales; no inventan deducciones en pagos anteriores recibidos completos.

### Presentación basada en la referencia y logo por empresa

La cabecera muestra el logo propio de la empresa a la izquierda y su identificación legal a la derecha. La ficha laboral usa un único recuadro compacto, con etiquetas en negrita, seguido por año/mes/período, fechas, detalle paralelo de devengados y deducciones (código, concepto, hora/día cuando exista y valor), totales y neto centrado. Se conserva la información del abono, confirmaciones, reclamos y trazabilidad en texto discreto. Incluye marca confidencial y pie de la empresa, sin copiar marcas ni certificaciones de terceros.

Los pagos nuevos conservan la URL del logo del empleador al registrarse. Para pagos anteriores que no lo tenían, se consulta solo el logo de su empresa al generar el PDF, sin cambiar el registro, conceptos o huella original. El archivo se lee exclusivamente del almacén local `uploads/logos`, con límites de tamaño y píxeles, se convierte a PNG y se incorpora al PDF conservando su proporción. No se realizan solicitudes remotas a direcciones introducidas en un logo. Si la empresa no tiene un logo disponible, se mantiene su identificación textual; debe cargarlo desde su configuración para que aparezca.

La apertura con el documento del empleado y el cifrado AES-256 se mantienen. Las columnas vacías no inventan códigos, horas/días, deducciones, cuentas bancarias ni datos de retiro de un trabajador.

## Catálogo de conceptos y códigos internos

En Personal y pagos → Períodos y pagos → Catálogo de conceptos y códigos de nómina, cada empresa/sede tiene su catálogo propio cifrado y auditado. Inicialmente incluye SAL001 (salario), TRA001 (auxilio de transporte), EXT001 (horas extras), VAC001, CES001, INT001, PRI001 y los aportes SALUD/PENSION del asistente. Son identificadores internos de PowerPOS; no se presentan como códigos universales, DIAN o PUC ni se copian los códigos de otro empleador.

El administrador puede crear conceptos, editar códigos/nombres/unidades o desactivarlos para períodos futuros. La versión del catálogo evita sobrescribir cambios concurrentes. Salud y pensión mantienen su identidad de cálculo y no se pueden convertir en devengados ni duplicar. Los códigos de presentación pueden personalizarse.

Al seleccionar un concepto se toma su código, nombre, tipo y unidad del catálogo de esa sede. El valor COP se registra y revisa por separado; una cantidad de horas/días no recalcula por sí misma el importe. La cantidad admite hasta tres decimales y se imprime en Hora/Día. El período conserva su propia fotografía: los cambios posteriores al catálogo no modifican el código, nombre, cantidad ni valor ya guardados.

El auxilio de transporte se selecciona como devengado independiente del salario básico y aparece en su propia línea del PDF. No se divide automáticamente un salario histórico ni se agrega un auxilio que no fue registrado. Los períodos antiguos sin códigos conservan su información; no se les atribuyen retroactivamente códigos ni horas/días inventados.
