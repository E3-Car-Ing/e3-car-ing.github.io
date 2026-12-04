# Publicación en GitHub Pages

## Preparar el repositorio

1. Extrae `Car-ing_GitHub_Pages.zip`.
2. Crea o elige un repositorio de GitHub. Sube **el contenido extraído** a la raíz de la rama `main`. Comprueba en GitHub que `index.html` y `.nojekyll` aparecen al mismo nivel que `css/` y `js/`.
3. Abre **Settings → Pages**. En **Build and deployment**, elige **Deploy from a branch**. Selecciona **main** y **/(root)** y guarda.
4. Al finalizar el despliegue, abre **Visit site** en la misma página. Prueba Home, **Reports**, **History** y **Settings**. Recarga en Reports y confirma que la URL termina en `/#reports`.

El sitio usa recursos relativos y rutas hash. La ruta de un proyecto sigue el patrón `https://<cuenta>.github.io/<repositorio>/`. La URL real aparece en GitHub Pages después de publicar.

La rama publicada puede hacer visibles los documentos incluidos en el ZIP. Usa los datos de ejemplo incluidos en el paquete. Los datos que el usuario capture permanecen en el almacenamiento de su navegador y se separan por origen.

[Crear un sitio de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) · [Configurar la fuente de publicación](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Reproducir el paquete

Ejecuta estos comandos en PowerShell 7 desde la carpeta del proyecto.

```powershell
pwsh -File ./scripts/package.ps1
pwsh -File ./scripts/verify-package.ps1 -Full
```

El primer comando genera el ZIP en la carpeta superior. El segundo compara las huellas de cada archivo extraído con el proyecto, comprueba el inventario y ejecuta el sitio estático desde una extracción temporal limpia. La comprobación CDP de Edge requiere un Edge local en Windows.
