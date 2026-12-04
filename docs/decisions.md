# Decisiones y contratos

Aplicación estática, ES Modules y recursos locales. GitHub Pages sirve desde la raíz del repositorio. El kit original incluye dos imágenes del equipo. Se usa el logo original y se toma el medidor de la referencia como guía. La atribución pertenece al equipo Car-ing, sin licencia adicional declarada.

El entorno ofrece Node 24.22.3, PowerShell y Edge en Windows. El directorio inicial carece de historial Git. Las pruebas unitarias usan node:test. El artefacto no requiere Node en producción.

## Contratos

- Vehicle usa id, make, model, year, odometerKm, city, drivingProfile y demoScenario. Los kilómetros son enteros no negativos.
- Snapshot se vincula con vehicleId y contiene timestamp ISO, availableSignals, metrics, dtcs, status, score y coverage. null significa dato no disponible.
- Event usa id, vehicleId, type, date, datePrecision, mileageKm, notes, source y attachments. Una fecha desconocida es null.
- Alert usa id, vehicleId, severity, system, explanation, evidence y recommendedAction.
- Message usa id, vehicleId, role, text y timestamp.
- Attachment usa id, vehicleId, eventId, name, mime, bytes, blobRef y fecha de carga.
- getState y dispatch concentran acceso y cambios. Validar y persistir antes de confirmar mutaciones. Las preferencias globales viven en settings y las de uso en el vehículo. El versionado arranca en 1. El fallback hace visible la falta de persistencia.
- engine.reply({ vehicleId, message, context, history }) devuelve intent, text, acciones propuestas y sugerencias. La UI decide cuándo mutar estado.

## Plan SDD

| SPEC | Plan y tareas | Verificación |
|---|---|---|
| 000 | Inventario, contratos, semilla, estado versionado, router y servidor | Esquema, estado, rutas y consola |
| 001 | Shell, cuatro destinos, Home, medidor, formularios y garage | CRUD, tamaño, foco y aislamiento |
| 002 | Lecturas y cobertura, escaneo, alertas y reportes | Regla determinista, cancelación, carrera, descargas |
| 003 | Motor bilingüe y chat, contexto y confirmación | Casos bilingües, deduplicación, cancelación y persistencia |
| 004 | Cronología, IndexedDB, preferencias y reset | Archivos acumulativos, filtros, consentimiento y errores |
| 005 | Pruebas integradas y distribución | Capturas, extracción limpia, raíz, subruta y red |

## Salud y mantenimiento

La cobertura cuenta Engine, Cooling, Battery, Brakes y Tires si existe al menos una lectura compatible. DTC disponible cuenta como señal de motor, incluso si la lista está vacía. Brakes permanece sin lectura directa. El odómetro reportado queda fuera del cálculo. Con dos sistemas o más el score demo empieza en 100 y resta 18 si el voltaje de muestra baja de 12.4 V, 10 si hay códigos y 55 si la temperatura llega a 115 °C. Una alerta crítica domina el estado e impone un máximo de 35, incluso si hay cobertura parcial. Por debajo de dos sistemas el número queda Unknown.

El intervalo de aceite usa el registro de aceite de fecha más reciente, su km y el odómetro actual. Un registro sin fecha puede desplazar al fechado si acredita un kilometraje mayor. Si faltan datos para el cálculo o el odómetro actual es menor que el km del registro, el resultado es Unknown. El recordatorio aparece en los últimos 3,000 km o 37.5 % del intervalo, lo que sea menor. El software usa umbrales del escenario demo y el intervalo editable de ejemplo.

El escaneo repite las lecturas del fixture y guarda una observación simulada en el auto de origen. Para que un escaneo repetido no reemplace una tendencia histórica, el detalle usa la muestra anterior con valores distintos cuando existe.

## Asistente y mantenimiento conversacional

El motor local recibe el vehículo activo, la evaluación, las preferencias, el borrador y los eventos del mismo vehículo. Devuelve intención, idioma, mensaje, sugerencias y una propuesta de borrador, confirmación o cancelación. La UI realiza la mutación y muestra su resultado. La latencia es simulada y tiene un límite. La animación es visual y respeta el ajuste local y la preferencia del navegador.

Cada borrador conserva un identificador estable. Confirmar agrega el evento y consume el borrador en una sola escritura duradera de LocalStorage. La repetición exacta de un registro con fecha y kilometraje conocidos se detecta dentro del mismo vehículo. Una cancelación de respuesta conserva solo el mensaje del usuario y el reintento reutiliza ese mensaje. Las fechas o kilómetros desconocidos se mantienen vacíos al confirmar.

El almacén lee la última copia persistida antes de aplicar una mutación. Si detecta un cambio externo mientras hay cambios locales volátiles, conserva la copia volátil, rechaza la escritura y muestra el conflicto. Se recomienda una sola pestaña para editar el demo, ya que LocalStorage no garantiza transacciones entre pestañas.

## Plan del expediente y preferencias

1. Extender la cronología de solo lectura con filtros, edición y eliminación confirmada. Eliminar un evento desvincula los adjuntos conservando sus archivos.
2. Guardar los bytes en IndexedDB, validar formato y límites antes de escribir, y vincular los metadatos al auto de origen. Si falla la escritura de metadatos, deshacer la carga en IndexedDB. Una carga concurrente en la misma pestaña queda bloqueada hasta que termina la anterior.
3. Preview de imágenes mediante URLs temporales y de PDF mediante canvas local. El archivo descargado conserva su formato original, con nombre presentado como texto y sin lectura automática de recibos.
4. Aplicar preferencias al contexto, el dataset opcional de viajes, el intervalo demo y la presentación del chat. Exportar el historial seleccionado y confirmar el reset de datos locales.
5. Verificar dos tandas, recarga, vinculación, filtros, descarga, limpieza, límites, fallos de persistencia y efectos de consentimiento.

IndexedDB `car-ing-attachments` guarda blobs por generación e identificador. Los metadatos validados viven en LocalStorage. Los enlaces se sincronizan entre ambos lados del evento y se verifican al cargar. Web Locks coordina reset y carga cuando existe. La generación invalida cargas pendientes al restablecer y evita que la limpieza borre archivos de una generación posterior. El borrado primero quita la referencia local y avisa si IndexedDB no puede limpiar el blob.

La carga comprueba tamaño, MIME, extensión y encabezado. Las imágenes deben decodificar y el PDF debe abrir su primera página. PDF.js procesa el contenido local con evaluación de JavaScript, XFA y WASM desactivados. La vista de PDF usa solo un canvas, con dimensiones y tiempo acotados. La interfaz no ofrece OCR.

## Seguimiento de llantas y frenos

Cada auto puede guardar por separado un reemplazo de llantas o pastillas de freno, su fecha y el odómetro de ese día. Reports y el asistente calculan meses transcurridos y kilómetros recorridos usando el registro confirmado y el odómetro del propietario. Las lecturas precargadas quedan identificadas y quedan fuera de ese cálculo.

El intervalo que se captura en Reports es un recordatorio de revisión. Puede venir del manual o del taller y expresarse en kilómetros, meses o ambos. La vida útil se evalúa por el estado de las piezas. El mantenimiento de las llantas incluye revisar la presión en frío y la banda de rodadura. [NHTSA TireWise](https://www.nhtsa.gov/vehicle-safety/tires) · [Guía de pastillas de Toyota](https://www.toyota.com/knowledge-center/car-maintenance/signs-new-brake-pads)

