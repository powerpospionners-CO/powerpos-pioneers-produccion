# Asistente con IA para el dueño

## Qué hace
- **Pregúntale a tu negocio** (Mi negocio → pestaña nueva): el dueño o el gerente pregunta en español
  ("¿cuánto vendí ayer?", "¿qué compro esta semana?") y Claude responde con datos reales.
- **Escribir con IA** (Productos → Descripción): propone una descripción corta para la tienda en línea.

## Cómo funciona
- API: `api/src/asistente/`. Preguntas: `claude-sonnet-5-5`, con respaldo automático del servidor si el modelo declina. Descripciones de productos: `claude-haiku-5-5`.
- El asistente solo puede usar consultas de lectura que ya existen en el sistema:
  resumen del día por sede, estadísticas de ventas, margen por producto, control del personal,
  compra sugerida, finanzas del periodo y lotes por vencer.
- Los parámetros que pide el modelo son solo fechas y números. La empresa sale de la sesión;
  el gerente queda fijo en su sede.
- Solo `ADMIN_EMPRESA` y `GERENTE`. Cupo diario por empresa: 40 preguntas y 60 descripciones
  (un error de la IA no descuenta del cupo).
- La pantalla muestra el texto sin insertar HTML.

## Activarlo
En el servidor de la API (Hostinger), agregar la variable de entorno `ANTHROPIC_API_KEY`
con una clave creada en https://platform.claude.com (Settings → API keys) y reiniciar.
Sin la clave, las opciones de IA no aparecen y la pestaña explica que falta activarla.

## Costo aproximado
Cada pregunta hace de 1 a 6 llamadas al modelo (usualmente 2). Con tarifas de Sonnet 5.5
($2 / $10 por millón de tokens) una pregunta típica cuesta del orden de 2 a 8 centavos de dólar.
Las descripciones usan Haiku 5.5 ($0,10 / $0,50 por millón): cada una cuesta una fracción de centavo. El cupo diario limita el gasto máximo.
