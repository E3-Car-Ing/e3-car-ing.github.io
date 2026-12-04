# Trazabilidad SDD

Las definiciones de cada requisito se conservan en specs/. Los comandos y resultados están en [qa-report.md](qa-report.md). La decisión de Astra para cada gate está en [PROGRESS.md](PROGRESS.md).

| Requisito | Evidencia de ejecución | Matriz |
|---|---|---|
| F00.1 | Catálogo local, CLI con validación estricta, inventario y decisiones | QA-01 |
| F00.2 | Arranque y recursos estáticos de raíz y subruta en smoke.mjs | QA-01 |
| F00.3 | Validación de contratos, alcance y persistencia en foundation.test.js | QA-03, QA-19 |
| F00.4 | Semilla determinista, datos corruptos y fallos de escritura en foundation.test.js | QA-04, QA-19 |
| U01.1 | Logo original, referencia de medidor y capturas de Home | QA-02 |
| U01.2 | Estados demo, desconocido y crítica en garage.mjs y health.mjs | QA-04, QA-07 |
| U01.3 | Acciones en Home y diálogo contextual sin envío en assistant.mjs y release.mjs | QA-05, QA-08 |
| U01.4 | Seis anchos, historial del navegador y Escape en garage.mjs y release.mjs | QA-02, QA-20 |
| U01.5 | Altas, cambios, recarga y eliminación en garage.mjs | QA-03, QA-04 |
| H02.1 | Cobertura, precedencia crítica y validación persistida en health.test.js | QA-07 |
| H02.2 | Cancelación, cambio de auto y escaneo completo en health.mjs | QA-05, QA-06 |
| H02.3 | Lecturas, comparación fechada, procedencia y chat contextual en health.mjs y assistant.mjs | QA-03, QA-08 |
| H02.4 | Descarga TXT y diálogo de impresión en health.mjs | QA-15 |
| H02.5 | Regla editable y alerta grave en health.test.js y health.mjs | QA-07, QA-10 |
| A03.1 | Chat, teclado, seguimiento, reintento y movimiento reducido en assistant.mjs y release.mjs | QA-08, QA-12, QA-20 |
| A03.2 | Frases ES/EN, prioridad, contexto y corrección en assistant.test.js | QA-09, QA-11 |
| A03.3 | Preview, fecha aproximada, confirmación y cuotas en records.test.js y assistant.mjs | QA-10, QA-11, QA-12, QA-19 |
| A03.4 | 46 frases originales ES/EN y variantes adicionales en assistant.test.js | QA-09 |
| A03.5 | Voltaje, refrigerante repetido, frenos y síntomas graves en assistant.test.js | QA-07, QA-09 |
| P04.1 | Cronología, filtro, edición, borrado, persistencia y fuentes en passport.mjs | QA-03, QA-10 |
| P04.2 | Dos tandas, preview, descarga, límites, vínculo y cuota en passport.mjs y storage-race.mjs | QA-13, QA-14, QA-19 |
| P04.3 | Contexto, viajes, idioma, recordatorios, exportación y reset en passport.mjs y attachments.test.js | QA-16, QA-17 |
| Q05.1 | Suite Node y suite Playwright en Edge, incluidas dimensiones y touch emulado | QA-02, QA-20, QA-22 |
| Q05.2 | Archivo malicioso, red, scope, errores, recarga y cancelación en pruebas de navegador | QA-06, QA-12, QA-14, QA-17–19 |
| Q05.3 | README y guía de publicación. Smoke de extracción local en raíz y subruta | QA-01, QA-21 |
| Q05.4 | Guion de demo y ocho capturas finales en qa-report.md | QA-02, QA-22 |
| Q05.5 | Inventario, SHA-256 y navegador de extracción mediante verify-package.ps1 | QA-21 |
