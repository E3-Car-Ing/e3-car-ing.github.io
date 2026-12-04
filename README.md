# Car-ing

Car-ing reúne el historial, los recibos y las preguntas sobre tu coche en un mismo lugar. El garaje inicial trae perfiles con registros precargados. Lo que agregues, desde servicios hasta conversaciones y archivos, se guarda en tu navegador. Proyecto de E3 for AI Industry, FIME-UANL.

La versión 1.0.0 está verificada con SPEC-000 a SPEC-005 aprobadas.

## Ejecutar

Usa Node.js 24 o posterior. Inicia el servidor desde esta carpeta.

```sh
node server.mjs
```

Abre `http://127.0.0.1:8000/`. El servidor también sirve la ruta de prueba `http://127.0.0.1:8000/Car-ing/#reports`. Puedes usar `python -m http.server 8000` para servir la raíz. Ejecuta el sitio por HTTP local o HTTPS para habilitar los recursos del navegador necesarios para los adjuntos.

Home incluye el garaje, el indicador de cobertura y Ask Car-ing. Reports permite consultar sistemas y descargar o imprimir un reporte. History conserva los registros por auto y los adjuntos. Settings administra el contexto opcional, las preferencias y el reset.

Para seguir un cambio de llantas o pastillas, abre los detalles del sistema en **Reports**, usa **Log replacement** y registra la fecha y el kilometraje del servicio. Después, en **Set reminder or odometer**, guarda el kilometraje actual y el intervalo de revisión que te indique el manual o el taller.

## Pruebas

Instala y ejecuta las pruebas desde un entorno Node que incluya npm.

```sh
npm ci
npx playwright install chromium
npm test
npm run test:e2e
```

Los comandos equivalentes de Node se ejecutaron con el runtime de Codex y Edge instalados.

```sh
node --test tests/unit/*.test.js
node tests/e2e/run.mjs
```

El runner usa Edge local en Windows si está disponible y puede usar Chromium instalado por Playwright. Usa `EDGE_PATH` para una ubicación de Edge distinta o `PLAYWRIGHT_MODULE` para una instalación de Playwright separada. El informe detalla qué comandos y navegadores se ejecutaron.

## Documentación

- [Publicación en GitHub Pages](docs/publish.md)
- [Reporte de pruebas y capturas](docs/qa-report.md)
- [Contratos y decisiones técnicas](docs/decisions.md)
- [Progreso SDD](docs/PROGRESS.md) y [matriz de aceptación](docs/ACCEPTANCE_MATRIX.md)
- [Compatibilidad de modelos](docs/CONFIG_COMPATIBILITY.md)

## Estructura

| Ruta | Contenido |
|---|---|
| index.html, css/, js/ | Aplicación estática |
| assets/, references/ | Activos del equipo y distribución local de PDF.js |
| tests/ | Pruebas unitarias, de navegador y de persistencia |
| material/, specs/, docs/ | Semilla, requisitos, evidencia, atribución y publicación |
| scripts/, server.mjs | Empaquetado, verificación y servidor de desarrollo |
