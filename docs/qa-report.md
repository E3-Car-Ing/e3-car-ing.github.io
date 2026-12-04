# Reporte de pruebas

Verificación realizada el 3 de diciembre de 2026 en la zona America/Mexico_City.

## Entorno y comandos

Windows, Node 24.22.3, npm 11.6.2, Playwright 1.62.1 y Microsoft Edge 158.0.4370.45 con motor Chromium. Se verificó la integridad SHA-512 de los paquetes del registro y se usó una caché temporal para ejecutar `npm ci --offline` desde un árbol sin dependencias. Las suites se lanzaron con `npm test` y `npm run test:e2e`. El sitio servido ejecutó sus flujos con las solicitudes externas bloqueadas.

| Suite | Comprobaciones aprobadas | Evidencia |
|---|---:|---|
| Pruebas unitarias | 31 | `tests/unit/*.test.js` |
| HTTP, hash, consola y red | 15 | `tests/e2e/smoke.mjs` |
| Garaje, rutas y foco | 3 | `tests/e2e/garage.mjs` |
| Salud, escaneo, alerta y reportes | 5 | `tests/e2e/health.mjs` |
| Chat, confirmación, recarga y cuota | 3 | `tests/e2e/assistant.mjs` |
| Expediente, imagen y PDF, límites y preferencias | 4 | `tests/e2e/passport.mjs` |
| Rollback de cuota y reset concurrente | 2 | `tests/e2e/storage-race.mjs` |
| Verificación final | 8 | `tests/e2e/release.mjs` y capturas finales |

La corrida final registró cero fallos. Los casos del motor cubren las 46 frases suministradas en ES/EN y variantes adicionales. La verificación final comprueba navegación y recarga bajo `/Car-ing/`, cuatro rutas y el panel de chat a 320, 375, 390, 768, 1024 y 1440 px, foco visible, movimiento reducido, archivo con nombre malicioso como texto y salida PDF del reporte en Chromium. Las muestras de contraste comprobadas, en el mismo orden que la prueba, dieron 6.36:1, 7.11:1, 10.48:1 y 9.59:1.

## Límites de la verificación

Firefox y WebKit no estaban instalados en el runtime. Se usaron las dimensiones y la interacción touch emuladas en Edge para las pruebas móviles. No hubo una corrida en un teléfono físico ni con su teclado del sistema. Las simulaciones de datos dan soporte a la demostración de clase.

## Seguimiento de reemplazos

El seguimiento de reemplazos se probó registrando llantas y frenos en Mazda, Nissan y Camry. `tests/e2e/health.mjs` comprueba los meses desde el cambio, la diferencia de odómetro y el recordatorio de revisión. `tests/unit/assistant.test.js` cubre fechas relativas, vehículos separados, odómetros faltantes e intervalos distintos por auto.

## Paquete

[Inventario del ZIP](release-files.txt). `scripts/verify-package.ps1 -Full` comprueba igualdad SHA-256 por archivo, raíz del ZIP, extracción limpia, respuestas HTTP y navegación con el paquete extraído. La prueba de extracción reutiliza las capturas del paquete y ejecuta las comprobaciones de navegador sin generar otras nuevas.

## Capturas

| Vista | Escritorio | Móvil emulado |
|---|---|---|
| Home | [Escritorio](qa/final-home-desktop.png) | [Móvil](qa/final-home-mobile.png) |
| Reports | [Escritorio](qa/final-reports-desktop.png) | [Móvil](qa/final-reports-mobile.png) |
| History | [Escritorio](qa/final-history-desktop.png) | [Móvil](qa/final-history-mobile.png) |
| Chat | [Escritorio](qa/final-chat-desktop.png) | [Móvil](qa/final-chat-mobile.png) |

## Demo de tres minutos

1. Elige Mazda, revisa el medidor y abre la explicación de cobertura.
2. Ejecuta Check My Car y explica la alerta de batería desde Home.
3. En Ask Car-ing escribe «Cambié el aceite ayer a 62,480 km», revisa el borrador y confirma.
4. Abre History, filtra Oil change y añade una imagen ficticia de recibo en Add attachments. Vincúlala al evento.
5. En Reports abre Mechanic report y elige imprimir o descargar.
6. Cambia a Nissan y verifica que el expediente está separado. En Settings revisa las opciones de contexto local.

## Atribución

El logo y la referencia de Home fueron aportados por el equipo Car-ing. Ilustran la identidad y la interacción del producto. El equipo no asignó una licencia adicional a esos archivos. PDF.js 5.6.205 se distribuye localmente bajo Apache-2.0 con su [licencia incluida](../assets/pdfjs/LICENSE). Codex asistió con implementación, simulación local, pruebas y revisión de SPEC para el curso. El asistente dentro del sitio usa un motor local de intents.
