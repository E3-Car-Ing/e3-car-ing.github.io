# Matriz de aceptación

| ID | Flujo | Resultado exigido | Estado y evidencia |
|---|---|---|---|
| QA-01 | Arranque local y /Car-ing/ | Recursos cargan por rutas relativas; sin error consola | VERIFIED · smoke.mjs, extracción ZIP y release.mjs |
| QA-02 | Home a 320/375/390/768/1024/1440 px | Sin overflow, navegación accesible | VERIFIED · garage.mjs y release.mjs · 320, 375, 390, 768, 1024, 1440 px |
| QA-03 | Selector de auto | Cambian score, alertas, historial, reportes y chat | VERIFIED · garage.mjs, health.mjs, assistant.mjs y passport.mjs |
| QA-04 | Nuevo auto | Unknown; no hereda datos | VERIFIED · garage.mjs y health.mjs · Unknown sin datos heredados |
| QA-05 | Check My Car y cancelar | Progreso visible, no escritura tras cancelación | VERIFIED · health.mjs · cancelación y finalización |
| QA-06 | Cambiar auto durante scan | Resultado asociado al auto de origen o cancelado | VERIFIED · health.mjs · escaneo ligado al auto de origen |
| QA-07 | Alerta grave | Prioridad alta sin tranquilizar indebidamente | VERIFIED · health.mjs, health.test.js y assistant.test.js |
| QA-08 | Explain this | Abre chat contextual; sin envío automático | VERIFIED · assistant.mjs · contexto desde Reports; release.mjs · caso directo desde Home |
| QA-09 | Chat ES/EN | Casos material/assistant-cases.json, mínimo 46 frases | VERIFIED · assistant.test.js · 46 frases originales ES/EN y variantes |
| QA-10 | Registro aceite conversacional | Confirmación, persistencia, recordatorio recalculado | VERIFIED · assistant.mjs, records.test.js y health.test.js |
| QA-11 | Negación, ambigüedad, cancelación | Sin evento no autorizado | VERIFIED · assistant.test.js · negación, ambigüedad, confirmación y cancelación |
| QA-12 | Reintento y doble click | Sin duplicar eventos | VERIFIED · assistant.mjs y records.test.js · reintento, doble confirmación y borrador revisado |
| QA-13 | Adjuntar foto y PDF en tandas | Ambos persisten tras recarga y aislados por auto | VERIFIED · passport.mjs · selector personalizado, dos tandas, recarga, vínculo, vista previa, descarga y borrado |
| QA-23 | Agregar un evento desde el historial | El formulario guarda el evento para el coche seleccionado y lo muestra tras recargar | VERIFIED · passport.mjs · Add Event |
| QA-14 | Adjunto inválido/grande | Rechazo legible, historial intacto | VERIFIED · passport.mjs y attachments.test.js · inválidos, truncados, 5 MB y 20 MB |
| QA-15 | Reporte mecánico | Refleja auto y eventos actuales, descarga/vista imprimible | VERIFIED · health.mjs y release.mjs · TXT y salida PDF |
| QA-16 | Consentimientos | Afectan contexto, sin red ni GPS | VERIFIED · passport.mjs y attachments.test.js · opt-in de contexto y viajes |
| QA-17 | Reset/exportación | Confirmación, exportación coherente, restauración fixtures | VERIFIED · passport.mjs y storage-race.mjs · exportación y reset de base real |
| QA-18 | XSS en mensaje o nombre | Render seguro; no ejecución | VERIFIED · assistant.mjs y release.mjs · mensaje y nombre tratados como texto |
| QA-19 | Almacenamiento corrupto/no disponible | Aviso y recuperación segura | VERIFIED · foundation.test.js, records.test.js, assistant.mjs y storage-race.mjs |
| QA-20 | Teclado, foco, reduced motion | Flujos principales accesibles | VERIFIED · garage.mjs, assistant.mjs y release.mjs · foco, teclado y movimiento reducido |
| QA-21 | ZIP limpio | index.html y .nojekyll en raíz; extracción y prueba bajo subruta | VERIFIED · verify-package.ps1 y docs/release-files.txt |
| QA-22 | Navegadores | Reportar Chromium y demás realmente ejecutados; no afirmar dispositivo físico | VERIFIED · Edge 158 en escritorio y emulación touch · qa-report.md |
| QA-24 | Datos del Camry | Muestra lecturas precargadas identificadas y conserva los registros del propietario al actualizar. | VERIFIED · foundation.test.js, health.test.js y health.mjs |
| QA-25 | Frenos y llantas | Respuestas ES/EN sobre fechas de cambio, inspección y presión. Cada medición queda asociada a su vehículo. | VERIFIED · assistant.test.js y health.mjs |
| QA-26 | Seguimiento de reemplazos | Registrar cambio, calcular tiempo y distancia, guardar referencia de revisión por auto y por componente. | VERIFIED · health.mjs · Mazda, Nissan y Camry |
