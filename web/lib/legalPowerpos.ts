// Documentos del operador de PowerPOS. Los textos base usan marcadores que la
// página pública reemplaza con la identidad publicada desde Superadmin:
// {responsable}, {identificacion}, {direccion}, {correo}, {telefono} y {fecha}.
// Formato admitido: "## " título, "### " subtítulo, "- " viñeta, línea en blanco = párrafo.
export const documentosLegales = [
  ['privacidad', 'Política de tratamiento de datos personales'],
  ['terminos', 'Términos y condiciones del servicio'],
  ['reembolsos', 'Cancelaciones, retracto y reembolsos'],
  ['cookies', 'Política de cookies y almacenamiento'],
  ['encargo', 'Acuerdo de tratamiento de datos para empresas'],
] as const;

export type ClaveDocumentoLegal = (typeof documentosLegales)[number][0];

export const VERSION_TEXTOS_BASE = '2026-12-06';

export const borradoresLegales: Record<ClaveDocumentoLegal, string> = {
  privacidad: `Esta política explica cómo {responsable} trata los datos personales relacionados con la plataforma PowerPOS Pioneers ("PowerPOS"). Se expide conforme a la Ley Estatutaria 1581 de 2012, el Capítulo 25 del Título 2 de la Parte 2 del Libro 2 del Decreto 1074 de 2015 y demás normas que los modifiquen o complementen.

## 1. Responsable del tratamiento
- Nombre o razón social: {responsable}
- Identificación: {identificacion}
- Dirección: {direccion}
- Correo para datos personales: {correo}
- Teléfono: {telefono}

{responsable} atiende directamente las consultas y reclamos sobre esta política por los canales anteriores.

## 2. Dos papeles distintos: responsable y encargado
PowerPOS es un software que usan empresas (restaurantes, tiendas y comercios) para vender y administrar su negocio. Por eso tratamos datos en dos calidades:

- Como responsables: tratamos los datos de las personas que usan la plataforma (administradores, cajeros, cocineros, domiciliarios, distribuidores y demás usuarios), de quienes nos contactan o piden soporte, de quienes contratan una suscripción y de quienes visitan nuestros sitios.
- Como encargados: cada empresa que usa PowerPOS registra datos de sus propios clientes, compradores de su tienda en línea, trabajadores, proveedores y distribuidores. En esos casos la empresa es la responsable, decide para qué los usa y debe obtener las autorizaciones. PowerPOS solo los trata por cuenta de ella, según el Acuerdo de tratamiento de datos para empresas publicado en esta página.

Si eres cliente o trabajador de una empresa que usa PowerPOS, dirige tus solicitudes a esa empresa. Si nos escribes a nosotros, trasladaremos tu solicitud a la empresa y te informaremos que lo hicimos.

## 3. Datos que tratamos como responsables
- Identificación y contacto: nombre, correo de acceso, correo personal para avisos de seguridad, teléfono y cargo o rol.
- Datos de la empresa cliente y de su representante: razón social, NIT, dirección, logo, datos de contacto y plan contratado.
- Acceso y seguridad: contraseña almacenada de forma cifrada e irreversible, configuración de verificación en dos pasos, fechas e intentos de inicio de sesión, dirección IP, navegador y registro de actividad dentro del panel.
- Suscripción y pagos: plan, período, valores, estado y referencias de pago. No almacenamos números completos de tarjetas ni claves bancarias; los pagos en línea los procesa directamente la pasarela de pagos.
- Soporte: mensajes, capturas y la información que compartas para resolver tu caso.
- Foto de perfil, si decides subirla. Se usa solo para identificar la cuenta; no se usa para reconocimiento facial ni como dato biométrico.
- Datos técnicos de funcionamiento: registros de errores, versión de la aplicación y almacenamiento del navegador descrito en la Política de cookies.

## 4. Finalidades
- Crear y administrar cuentas, empresas, sedes y usuarios, y verificar la identidad de quien accede.
- Prestar el servicio contratado y sus funciones: ventas, caja, inventario, cocina, impresión, tienda en línea, reportes, finanzas y demás módulos del plan.
- Proteger la plataforma: verificación en dos pasos, bloqueo por intentos fallidos, avisos de seguridad, auditoría de cambios y prevención de fraude.
- Gestionar suscripciones, cobros, pagos, vencimientos, soportes de pago y obligaciones contables y tributarias.
- Atender soporte, peticiones, quejas y reclamos.
- Enviar avisos necesarios del servicio: vencimientos, cambios de condiciones, mantenimientos e incidentes. Estos avisos no son publicidad.
- Mejorar el servicio con estadísticas internas de uso, preferiblemente agregadas.
- Enviar información comercial de PowerPOS solo si lo autorizaste por separado.
- Cumplir obligaciones legales y atender requerimientos de autoridades competentes.

## 5. Datos sensibles y datos de menores
No solicitamos datos sensibles para usar PowerPOS. Responder preguntas sobre datos sensibles es siempre facultativo y no condiciona el servicio. Si una empresa registra en la plataforma datos sensibles de sus trabajadores o clientes (por ejemplo, datos de salud para nómina), esa empresa debe contar con la autorización explícita del titular y tratarlos con las restricciones legales.

PowerPOS no está dirigido a menores de 18 años. Cuando excepcionalmente se traten datos de menores, se respetará su interés superior y sus derechos fundamentales, con la autorización de su representante legal y la opinión del menor según su madurez.

## 6. Autorización
Pedimos tu autorización previa, expresa e informada al registrarte, al ser creado como usuario o al contactarnos, y conservamos la prueba de esa autorización. No se requiere autorización en los casos del artículo 10 de la Ley 1581 de 2012, como el cumplimiento de órdenes de autoridad o los datos de naturaleza pública. La autorización para publicidad es separada, opcional y nunca viene premarcada.

## 7. Tus derechos
Como titular puedes:
- Conocer, actualizar y rectificar tus datos.
- Pedir prueba de la autorización que otorgaste.
- Saber qué uso se le ha dado a tus datos.
- Presentar quejas ante la Superintendencia de Industria y Comercio (SIC) una vez agotado el trámite ante nosotros.
- Revocar la autorización y pedir la supresión de tus datos cuando no exista un deber legal o contractual de conservarlos.
- Acceder gratuitamente a tus datos.

Pueden ejercer estos derechos el titular, sus causahabientes, su representante o apoderado, y quien actúe por estipulación a favor de otro.

## 8. Cómo presentar consultas y reclamos
Escribe a {correo} o comunícate al {telefono} indicando: nombre, medio de respuesta, la solicitud concreta y los documentos que la soporten. Solo pediremos la información mínima para verificar tu identidad. Nunca te pediremos contraseñas ni códigos de verificación.

- Consultas: se responden en un máximo de 10 días hábiles. Si no es posible, te avisaremos el motivo y responderemos dentro de los 5 días hábiles siguientes.
- Reclamos (corrección, actualización, supresión o incumplimiento): se responden en un máximo de 15 días hábiles desde el día siguiente a su recibo. Si no es posible, te avisaremos el motivo y responderemos dentro de los 8 días hábiles siguientes. Si el reclamo está incompleto, te pediremos completarlo dentro de los 5 días siguientes; si pasan 2 meses sin respuesta, se entenderá que desististe. Mientras se resuelve, marcaremos el dato con la leyenda "reclamo en trámite" en un plazo no mayor a 2 días hábiles.

Antes de acudir a la SIC debes presentar tu consulta o reclamo ante nosotros.

## 9. Proveedores, transmisión y transferencia
Para operar usamos proveedores que tratan datos por nuestra cuenta: alojamiento web y bases de datos, correo electrónico, mensajería de WhatsApp, pasarelas de pago y, cuando el usuario lo solicita, mapas. Algunos de sus servidores pueden estar fuera de Colombia. Con ellos compartimos solo lo necesario para la función correspondiente, bajo condiciones de confidencialidad y seguridad, conforme a las reglas de transmisión y transferencia de la Ley 1581 de 2012 y del Decreto 1074 de 2015. No vendemos ni alquilamos datos personales.

## 10. Seguridad
Aplicamos medidas técnicas y administrativas razonables: conexiones cifradas (HTTPS), contraseñas cifradas, verificación en dos pasos obligatoria para administradores, bloqueo temporal por intentos fallidos, bases de datos separadas por sede, permisos por rol, respaldos cifrados, registro de actividad y acceso de soporte de solo lectura. Ningún sistema es infalible. Si ocurre un incidente que comprometa datos personales, lo informaremos a la SIC y a los afectados conforme a la ley.

## 11. Conservación y supresión
Conservamos los datos mientras exista la relación con el usuario o la empresa y durante los plazos que exijan las normas contables, tributarias, comerciales o de defensa en procesos. Los libros y soportes contables se conservan por el término legal. Al terminar una suscripción, la empresa puede pedir la exportación de su información dentro de los 30 días siguientes; después se suprime o se anonimiza, salvo lo que deba conservarse por ley, que quedará bloqueado para cualquier otro uso.

## 12. Comunicaciones comerciales
Solo enviamos publicidad de PowerPOS si lo autorizaste. Puedes retirarte en cualquier momento con el enlace incluido en cada mensaje o escribiendo a {correo}, sin costo y sin afectar el servicio. Respetamos los canales, horarios y frecuencias de contacto de la Ley 2300 de 2023.

## 13. Cookies
El uso de cookies y almacenamiento del navegador se explica en la Política de cookies y almacenamiento de esta misma página.

## 14. Vigencia y cambios
Esta política rige desde el {fecha}. Las bases de datos estarán vigentes mientras sean necesarias para las finalidades descritas. Si hacemos cambios sustanciales, los informaremos antes de aplicarlos por correo o dentro de la plataforma, y pediremos una nueva autorización cuando cambie la finalidad del tratamiento.`,

  terminos: `Estos términos regulan el uso de la plataforma PowerPOS Pioneers ("PowerPOS"), operada por {responsable}, identificado con {identificacion}, con domicilio en {direccion} ("el Operador"). Cuando la persona que contrata es una empresa o un comerciante la llamamos "el Cliente", y a las personas que el Cliente autoriza para entrar, "Usuarios".

## 1. Aceptación
Al crear una cuenta, contratar un plan o usar la plataforma, el Cliente acepta estos términos, la Política de tratamiento de datos personales, la Política de cookies, la política de Cancelaciones, retracto y reembolsos y el Acuerdo de tratamiento de datos para empresas, que forman un solo acuerdo. La aceptación electrónica tiene plena validez conforme a la Ley 527 de 1999. Quien acepta en nombre de una empresa declara que tiene facultades para obligarla.

## 2. Qué es PowerPOS
PowerPOS es un software en línea (con aplicación de escritorio para Windows) para administrar ventas e información del negocio. Según el plan contratado puede incluir: punto de venta, caja y cierres, cocina e impresión de comandas, inventario y recetas, compras y proveedores, crédito y cartera, devoluciones, tienda en línea y domicilios, distribuidores, fidelización, finanzas, reportes y administración de personal.

PowerPOS no incluye, salvo que se contrate expresamente por escrito:
- Facturación electrónica ni nómina electrónica transmitidas a la DIAN. Los recibos y comprobantes internos no reemplazan esos documentos.
- Asesoría contable, tributaria, laboral ni jurídica. Los reportes, el plan de cuentas, el IVA calculado y los comprobantes de nómina son herramientas de apoyo; el Cliente y su contador deben revisarlos.

## 3. Cuentas y seguridad
- El Cliente debe entregar información veraz y mantenerla actualizada.
- El administrador del Cliente crea los Usuarios, asigna sus permisos y responde por lo que hagan con sus accesos.
- Las contraseñas son personales. Los administradores deben activar la verificación en dos pasos.
- El Cliente debe avisar de inmediato a {correo} si sospecha un acceso no autorizado.
- El Operador nunca pedirá contraseñas ni códigos de verificación.

## 4. Planes, precios y pagos
- Los planes, sus funciones y su precio en pesos colombianos (COP) se muestran antes de pagar, con los impuestos o cargos que apliquen. El soporte adicional, cuando existe, se ofrece aparte y es opcional.
- Los planes se pagan por anticipado, por mes o por año (12 meses). El período empieza cuando se confirma el pago.
- El pago puede hacerse por la pasarela habilitada o por transferencia registrada por el Operador. Un pago pendiente o rechazado no activa el período.
- PowerPOS no cobra renovaciones automáticas sin una acción del Cliente. Al vencer el período hay 5 días de gracia. Después se puede suspender el acceso hasta que se pague; la información no se borra por la suspensión y se aplica lo previsto en la sección 11.
- Los cambios de precio se avisarán con al menos 30 días de anticipación y aplicarán desde el siguiente período.
- El Operador entregará los soportes de pago o facturas que correspondan según su régimen tributario.

## 5. Uso permitido
El Cliente y sus Usuarios no pueden:
- Usar la plataforma para actividades ilegales, fraudulentas o para vender productos prohibidos.
- Registrar datos personales sin autorización de sus titulares o publicar información falsa o engañosa, incluidas reseñas o promociones inventadas.
- Intentar acceder a información de otras empresas, evadir controles de seguridad, probar vulnerabilidades sin autorización escrita o sobrecargar el servicio.
- Copiar, descompilar, revender o sublicenciar el software.
- Subir imágenes, marcas o contenidos sin tener los derechos para usarlos.

## 6. Información del Cliente
El Cliente es dueño de la información que registra: productos, ventas, clientes, trabajadores, proveedores y demás. El Operador la trata solo para prestar el servicio, como encargado, según el Acuerdo de tratamiento de datos para empresas. El Cliente es responsable de tener las autorizaciones de los titulares y de publicar su propia política de datos.

## 7. Tiendas en línea
Cuando el Cliente publica una tienda en PowerPOS, el vendedor es el Cliente, no el Operador. El Cliente responde por sus productos, precios, existencias, promociones, entregas, garantías, derecho de retracto, facturación y atención a sus compradores, y por la información de su tienda. Los pagos de la tienda se procesan con la cuenta que el Cliente configure con su proveedor de pagos. El Operador puede retirar contenido evidentemente ilegal o que infrinja derechos de terceros.

## 8. Disponibilidad y soporte
El Operador hace esfuerzos razonables para mantener PowerPOS disponible, con copias de respaldo periódicas. Pueden presentarse interrupciones por mantenimiento (avisado con anticipación cuando sea posible), fallas de proveedores como el alojamiento o internet, o causas de fuerza mayor. El funcionamiento también depende de equipos del Cliente como computadores, impresoras, lectores y su conexión. El soporte se presta por los canales y horarios publicados en el Centro de ayuda. No se garantiza un nivel de servicio específico salvo acuerdo escrito.

## 9. Propiedad intelectual
El software, la marca PowerPOS, sus diseños y su documentación pertenecen al Operador o a sus licenciantes. Mientras el plan esté vigente, el Cliente recibe una licencia de uso limitada, no exclusiva e intransferible. El Cliente conserva los derechos sobre sus contenidos (logo, fotos, textos) y autoriza al Operador a alojarlos y mostrarlos solo para prestar el servicio.

## 10. Responsabilidad
El Operador responde por los perjuicios directos que cause por incumplir estos términos. No responde por: decisiones comerciales, contables o tributarias del Cliente; información incorrecta registrada por el Cliente o sus Usuarios; uso indebido de los accesos; fallas de equipos, redes o servicios de terceros que no controla; ni casos de fuerza mayor o caso fortuito. Salvo dolo o culpa grave, la responsabilidad total del Operador se limita a lo pagado por el Cliente en los 12 meses anteriores al hecho. Nada de lo anterior limita los derechos irrenunciables del consumidor cuando la Ley 1480 de 2011 sea aplicable.

## 11. Cancelación, suspensión y terminación
- El Cliente puede cancelar en cualquier momento escribiendo a {correo}, sin penalidad. El acceso se mantiene hasta el fin del período pagado. Los reembolsos se rigen por la política de Cancelaciones, retracto y reembolsos.
- El Operador puede suspender o terminar el servicio por falta de pago, incumplimiento grave de estos términos, riesgo para la seguridad de otros clientes u orden de autoridad, avisando previamente salvo urgencia.
- Al terminar, el Cliente puede pedir dentro de los 30 días siguientes la exportación de su información en formatos de uso común. Vencido ese plazo, la información se suprime salvo la que deba conservarse por ley.

## 12. Cambios a estos términos
Los cambios importantes se avisarán al correo del administrador o dentro de la plataforma con al menos 15 días de anticipación. Si el Cliente no está de acuerdo puede cancelar antes de que entren en vigencia; seguir usando el servicio después de esa fecha implica aceptarlos.

## 13. Comunicaciones
Los avisos al Cliente se envían al correo del administrador registrado. Los avisos al Operador se envían a {correo}.

## 14. Ley aplicable y controversias
Estos términos se rigen por las leyes de la República de Colombia. Las partes intentarán resolver cualquier diferencia de forma directa durante 30 días calendario. Si no lo logran, podrán acudir a las autoridades competentes. Esto no impide presentar quejas ante la Superintendencia de Industria y Comercio.

Vigentes desde el {fecha}.`,

  reembolsos: `Esta política aplica a las suscripciones de PowerPOS contratadas con {responsable}. Las compras hechas en la tienda en línea de una empresa que usa PowerPOS se rigen por las condiciones de esa empresa, que es la vendedora; los reclamos sobre esos productos deben dirigirse a ella.

## 1. Cómo hacer una solicitud
Escribe a {correo} o llama al {telefono} con: nombre de la empresa, correo del administrador, fecha y valor del pago, referencia o comprobante y el motivo. No envíes contraseñas, códigos de verificación ni números completos de tarjeta. Responderemos en un máximo de 15 días hábiles con la decisión y, si procede, el medio y la fecha del reembolso.

## 2. Cancelación
Puedes cancelar tu plan en cualquier momento y sin penalidad. El acceso continúa hasta el final del período ya pagado y no se generan nuevos cobros. Como no hay renovación automática, si no pagas el siguiente período el servicio simplemente no se renueva.

## 3. Derecho de retracto
Cuando la contratación se haga por medios a distancia o electrónicos y el contratante tenga la calidad de consumidor, podrá retractarse dentro de los 5 días hábiles siguientes a la celebración del contrato, conforme al artículo 47 de la Ley 1480 de 2011. No procede, entre otros casos de esa norma, cuando la prestación del servicio ya comenzó con el acuerdo del consumidor; eso se revisa en cada caso y no se presume una renuncia general.

Si el retracto procede, devolveremos la totalidad del dinero pagado, sin descuentos ni retenciones, a más tardar dentro de los 15 días calendario siguientes a su ejercicio, de acuerdo con la Ley 2439 de 2024 y la Sentencia C-192 de 2026 de la Corte Constitucional.

## 4. Cobros duplicados o equivocados
Si se te cobró dos veces, un valor distinto al informado o un plan que no solicitaste, te devolveremos la diferencia o el total por el mismo medio de pago o por transferencia a una cuenta a nombre de quien pagó, una vez verificado el caso.

## 5. Reembolsos después del retracto
- Plan mensual: no se reembolsan proporcionalmente los días no usados después de cancelar.
- Plan anual: no se reembolsa la parte no usada, salvo que la cancelación se deba a un incumplimiento del Operador o a una falla del servicio atribuible a él que no se haya corregido en un plazo razonable. En ese caso se reembolsa la proporción de meses completos no usados.
- Soporte adicional ya prestado: no es reembolsable.

## 6. Reversión del pago
Si pagaste con tarjeta de crédito, débito u otro instrumento de pago electrónico, puedes pedir la reversión del pago cuando fuiste objeto de fraude, la operación no fue solicitada, el servicio no se prestó o no corresponde a lo contratado, según el artículo 51 de la Ley 1480 de 2011 y su reglamentación. Debes presentar la queja ante nosotros y notificar al emisor del instrumento de pago dentro de los 5 días hábiles siguientes a la fecha en que tuviste noticia de la operación. La reversión es un trámite distinto del retracto.

## 7. Medio de devolución
Los reembolsos se hacen por el mismo medio utilizado para pagar o, si no es posible, por transferencia a una cuenta a nombre de quien realizó el pago. Los tiempos de acreditación pueden depender de la entidad financiera o de la pasarela de pagos.

## 8. Garantía del servicio
Si el servicio no funciona como se ofreció, repórtalo a soporte. Primero intentaremos corregir la falla; si no es posible en un plazo razonable, se aplicará la sección 5.

Vigente desde el {fecha}.`,

  cookies: `Esta política explica qué información guarda PowerPOS en tu navegador y para qué. Es complementaria a la Política de tratamiento de datos personales.

## 1. Qué son las cookies y el almacenamiento local
Las cookies y el almacenamiento local son pequeños archivos o datos que un sitio guarda en tu navegador para recordar información, como tu sesión o tus preferencias.

## 2. Almacenamiento necesario (siempre activo)
Sin estos datos la plataforma no puede funcionar. No se usan para publicidad.
- Sesión y autenticación: mantiene tu sesión iniciada y tus permisos. Dura hasta que cierres sesión o expire.
- Seguridad: datos usados en el inicio de sesión y la verificación en dos pasos.
- Preferencias: tema claro u oscuro y menú compacto. Duran hasta que los borres.
- Operación: avisos entre pantallas del negocio (por ejemplo, el llamado a clientes), mesa seleccionada y seguimiento de un pago en curso en la tienda. Los de la tienda se borran al cerrar la pestaña.
- Tu decisión sobre la medición opcional, para no volver a preguntarte.

## 3. Medición opcional (solo en tiendas en línea)
Cada empresa puede configurar Google Analytics y Meta Pixel en su tienda. Estas herramientas permanecen apagadas hasta que las aceptes. Rechazarlas no impide navegar ni comprar. Puedes cambiar tu decisión en cualquier momento desde "Preferencias de cookies" en la tienda; al retirarla se recarga la página y se borran las cookies de medición que el sitio puede eliminar. Las cookies que esos terceros guardan en sus propios dominios se gestionan desde su configuración o desde tu navegador.

El panel de administración de PowerPOS no usa Google Analytics ni Meta Pixel.

## 4. Servicios de terceros que se cargan solo si los usas
- Google Maps: se carga únicamente cuando pides ver el mapa.
- Pasarelas de pago: se cargan cuando decides pagar en línea y aplican sus propias políticas.
- WhatsApp y redes sociales: son enlaces que abres por decisión propia.

## 5. Cómo administrarlas
Puedes ver, bloquear o borrar las cookies y el almacenamiento local desde la configuración de tu navegador. Si borras el almacenamiento necesario se cerrará tu sesión y se pueden perder datos no guardados, como un carrito en curso. Te recomendamos cerrar sesión al terminar, sobre todo en equipos compartidos.

## 6. Cambios
Si incorporamos nuevas herramientas lo informaremos aquí y, si son opcionales, pediremos tu consentimiento antes de activarlas.

Vigente desde el {fecha}. Consultas: {correo}.`,

  encargo: `Este acuerdo regula el tratamiento que {responsable}, identificado con {identificacion} ("el Encargado"), hace de los datos personales que cada empresa que usa PowerPOS ("la Empresa" o "el Responsable") registra en la plataforma. Constituye el contrato de transmisión previsto en el artículo 2.2.2.25.5.2 del Decreto 1074 de 2015 y forma parte de los Términos y condiciones del servicio. Se entiende aceptado con la contratación y el uso de PowerPOS.

## 1. Datos y titulares
Según los módulos que use la Empresa, incluye datos de:
- Clientes y compradores: nombre, documento, teléfono, correo, dirección de entrega, fecha de nacimiento, historial de compras, puntos, crédito y cartera.
- Trabajadores: datos de identificación, contacto, vinculación, turnos, pagos, nómina interna y demás información laboral que la Empresa registre.
- Proveedores, distribuidores y sus contactos.
- Usuarios creados por la Empresa y sus registros de actividad.

## 2. Responsabilidades de la Empresa
- Obtener y conservar la autorización previa, expresa e informada de los titulares, salvo las excepciones legales.
- Contar con su propia política de tratamiento de datos, publicarla y atender las solicitudes de sus titulares.
- Pedir autorización explícita para datos sensibles y cumplir los requisitos especiales para datos de niños, niñas y adolescentes.
- Registrar solo los datos necesarios y mantenerlos veraces y actualizados.
- Dar las instrucciones de tratamiento por medio de la configuración y el uso de la plataforma.
- Registrar sus bases de datos ante la SIC cuando la ley se lo exija.

## 3. Obligaciones del Encargado
- Tratar los datos solo para prestar el servicio y según las instrucciones de la Empresa; nunca para fines propios, publicidad propia ni venta a terceros.
- Mantener la confidencialidad, también después de terminado el servicio, y exigirla a su personal y proveedores.
- Aplicar medidas de seguridad razonables: cifrado en tránsito, contraseñas cifradas, verificación en dos pasos para administradores, separación de información por empresa y por sede, control de acceso por roles, respaldos cifrados y registro de actividad.
- Acceder a la información de la Empresa solo cuando sea necesario para soporte, mantenimiento, seguridad o una obligación legal, preferiblemente en modo de solo lectura.
- Ayudar a la Empresa a responder las consultas y reclamos de sus titulares, y trasladarle sin demora las solicitudes que le lleguen directamente.
- Informar a la Empresa, sin dilación indebida, cualquier incidente de seguridad que afecte sus datos, con la información disponible para que pueda gestionarlo y reportarlo.
- Cumplir los deberes del artículo 18 de la Ley 1581 de 2012.

## 4. Subencargados
La Empresa autoriza el uso de proveedores necesarios para prestar el servicio: alojamiento web y de bases de datos, correo electrónico, mensajería de WhatsApp, pasarelas de pago y mapas. Algunos pueden tener servidores fuera de Colombia. El Encargado exigirá a cada uno obligaciones de confidencialidad y seguridad equivalentes y responderá ante la Empresa por su cumplimiento en los términos de la ley. Los cambios relevantes de proveedores se informarán por los canales habituales.

## 5. Terminación y devolución
Al terminar el servicio, la Empresa puede pedir dentro de los 30 días siguientes la exportación de su información en formatos de uso común. Vencido ese plazo, el Encargado suprimirá o anonimizará los datos de sus sistemas activos; las copias de respaldo se eliminan en su ciclo normal de rotación. Se conservará solo lo que una norma obligue a guardar, bloqueado para cualquier otro uso.

## 6. Verificación
La Empresa puede pedir información razonable sobre las medidas de seguridad y el cumplimiento de este acuerdo, escribiendo a {correo}, con aviso previo y sin afectar la seguridad de otros clientes.

## 7. Vigencia
Este acuerdo rige desde el {fecha} y mientras el Encargado trate datos de la Empresa.`,
};

export type DatosLegales = Partial<Record<'responsable' | 'identificacion' | 'direccion' | 'correo' | 'telefono' | 'actualizadoEn', string>>;

const MARCADORES = ['responsable', 'identificacion', 'direccion', 'correo', 'telefono'] as const;

/** Reemplaza los marcadores con la identidad publicada; un dato faltante queda visible como pendiente. */
export function aplicarDatosLegales(texto: string, datos: DatosLegales): string {
  const fechaIso = datos.actualizadoEn ? new Date(datos.actualizadoEn) : null;
  const fecha = fechaIso && !Number.isNaN(fechaIso.getTime())
    ? fechaIso.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' })
    : '[fecha de publicación]';
  let r = texto.split('{fecha}').join(fecha);
  for (const k of MARCADORES) r = r.split(`{${k}}`).join(datos[k]?.trim() || `[${k}]`);
  return r;
}

export type BloqueLegal = { tipo: 'h2' | 'h3' | 'p'; texto: string } | { tipo: 'ul'; items: string[] };

/** Convierte el texto con formato simple en bloques; nunca interpreta HTML. */
export function bloquesLegales(texto: string): BloqueLegal[] {
  const bloques: BloqueLegal[] = [];
  let parrafo: string[] = [];
  let lista: string[] = [];
  const cerrarParrafo = () => { if (parrafo.length) bloques.push({ tipo: 'p', texto: parrafo.join(' ') }); parrafo = []; };
  const cerrarLista = () => { if (lista.length) bloques.push({ tipo: 'ul', items: lista }); lista = []; };
  for (const cruda of texto.replace(/\r\n?/g, '\n').split('\n')) {
    const linea = cruda.trim();
    if (!linea) { cerrarParrafo(); cerrarLista(); continue; }
    const titulo = /^(#{2,3}) (.+)$/.exec(linea);
    if (titulo) { cerrarParrafo(); cerrarLista(); bloques.push({ tipo: titulo[1].length === 2 ? 'h2' : 'h3', texto: titulo[2].trim() }); continue; }
    if (/^[-•*] /.test(linea)) { cerrarParrafo(); lista.push(linea.slice(2).trim()); continue; }
    cerrarLista();
    parrafo.push(linea);
  }
  cerrarParrafo(); cerrarLista();
  return bloques;
}

export const checklistLegal = [
 'Identificar al titular real de PowerPOS y sus canales de atención',
 'Revisar y publicar los cinco documentos: datos, términos, reembolsos, cookies y acuerdo con empresas',
 'Confirmar que la política de planes anuales y los plazos de reembolso reflejan lo que realmente se aplica',
 'Documentar finalidades, conservación y procedimiento de supresión',
 'Revisar contratos y transferencias con alojamiento, correo, WhatsApp y pagos',
 'Mantener medición opcional desactivada hasta el consentimiento',
 'Separar publicidad de los datos necesarios para un pedido',
 'Conservar la evidencia de cada autorización y su versión',
 'No recabar datos de menores sin el procedimiento especial aplicable',
 'Comprobar precios finales, adicionales y condiciones antes de cobrar',
 'Conservar permisos y licencias de imágenes y testimonios reales',
 'Verificar contraste, textos alternativos y uso con teclado',
 'Atender bajas, consultas y reclamos dentro de los plazos aplicables',
 'Pedir a un abogado una revisión final antes de publicar',
];
