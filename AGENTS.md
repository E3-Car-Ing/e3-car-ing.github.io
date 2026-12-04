# Car-ing engineering rules

El prompt maestro y las SPEC son la fuente de verdad. Prioridad: seguridad y honestidad > coherencia de estado > funcionamiento > diseño visual. Interfaz en inglés, soporte conversacional ES/EN. Solo datos sintéticos por defecto. Ninguna función debe depender de Internet. Máximo tres agentes activos incluyendo el coordinador; dos subagentes como máximo, sin agentes anidados. No modificar archivos que otro agente posea. Astra aprueba cada gate. Cada requisito tiene identificador, test y evidencia; estados DRAFT, IN_PROGRESS, BLOCKED, VERIFIED. No marcar pruebas no ejecutadas como aprobadas.

Sol: app shell, estilos, navegación, persistencia, integración. Luna: fixtures, intent engine, casos de prueba, verificación UX. Astra: arquitectura, contratos, revisión y release. Reutiliza los mismos agentes entre etapas o ciérralos antes de abrir otros. No inventes capacidades de los modelos.

No comandos de control vehicular, no conexión real, no diagnósticos definitivos, no autorización para conducir basada en el simulador. No contenido de razonamiento interno falso; solo mensajes de progreso de interfaz. Evita XSS: textContent o escape seguro; adjuntos con tipo/tamaño validado; sin HTML/SVG activo subido por usuarios. Mantén licencia/atribución de recursos; no inventes licencia para el logo del equipo. No subir información personal ni publicar repositorios sin autorización.

## Material de trabajo adicional
Leer `START_HERE.md`, `references/PRODUCT_BRIEF.md`, `material/UX_FLOWS.md`, `material/demo-vehicles.json`, `material/assistant-cases.json` y `docs/`. Usar los ejemplos como casos mínimos, no como límite del motor. Mantener `docs/PROGRESS.md` y `docs/ACCEPTANCE_MATRIX.md` actualizados sin duplicar bitácoras; verificar la configuración real según `docs/CONFIG_COMPATIBILITY.md`. La semilla contiene información ficticia y no sustituye pruebas.
