# SPEC-000 — Foundation / contracts
Status: VERIFIED | Owner: Astra + Sol | Dependencies: none

F00.1 Inventario de entorno, referencias y modelos. Documentar decisiones y alcance.
F00.2 Estructura sugerida: index.html, .nojekyll, assets/brand/, css/, js/{app,router,store,db,ui,services}/, js/data/, tests/{unit,e2e}/, docs/, specs/, package.json, README.md. Los paths son relativos. No cargar código de CDN.
F00.3 Contratos: Vehicle(id, make, model, year, odometerKm, city, drivingProfile, demoScenario); Snapshot(vehicleId, timestamp, availableSignals, metrics, dtcs, status, score, coverage); Event(id, vehicleId, type, date/datePrecision, mileageKm|null, notes, source, attachments); Alert(id, vehicleId, severity, system, explanation, evidence, recommendedAction); Message(id, vehicleId, role, text, timestamp); Attachment(id, vehicleId, eventId|null, name, mime, bytes, blobRef). Usar validación, fechas ISO, km consistentes; no inventar fechas precisas. Preferencias globales y por vehículo según corresponda. Exponer servicios getState/dispatch y engine.reply({vehicleId,message,context,history}) => respuesta, acciones propuestas y preguntas sugeridas.
F00.4 Definir datos iniciales reproducibles, esquema de versionado y reset. Manejar almacenamiento no disponible o corrupto sin perder la UI ni ocultar errores.
Gate: servidor local inicia; navegación raíz y subruta funciona; no errores de consola; contratos y modelo documentados. Tests de esquema, rutas y estado básico.
