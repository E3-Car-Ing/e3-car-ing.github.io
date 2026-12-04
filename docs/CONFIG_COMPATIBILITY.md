# Compatibilidad de agentes

El catálogo local de Codex CLI 0.173.0-alpha.4.1 reconoció gpt-6.2-sol / medium, gpt-6.2-astra / high y gpt-6-luna / medium. Astra verificó que el CLI acepta el límite de dos subagentes y rechaza 0. Dos subagentes más la sesión principal dan tres agentes activos. No hay delegación anidada.

La configuración corregida reside en .codex dentro de Car-ing. La configuración del workspace padre es de solo lectura bajo el perfil administrado. La sesión principal ya iniciada conserva el modelo asignado por el entorno, cuyo identificador la sesión no expone. Por ello se aplicó el rol de Sol y se crearon Astra y Luna con los modelos y esfuerzos explícitos. Abrir Car-ing como proyecto aplica el perfil Sol al iniciar una sesión compatible.
