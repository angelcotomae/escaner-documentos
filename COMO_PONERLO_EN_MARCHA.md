# Cómo poner en marcha el Escáner de Documentos

## A) Conectar con tu Google Drive (una sola vez, 5 minutos)

1. En Google Drive crea (o elige) la carpeta donde irán los PDF. Ábrela y copia el **ID**: es el texto largo del final de la dirección, después de `/folders/`.
2. Entra en https://script.google.com y pulsa **Proyecto nuevo**.
3. Borra lo que haya y pega todo el contenido de `apps-script/Code.gs`.
4. Cambia dos líneas arriba del todo:
   - `FOLDER_ID` → pega el ID de tu carpeta.
   - `TOKEN` → inventa una clave (por ejemplo, una frase larga). Apúntala.
5. Pulsa **Implementar → Nueva implementación → Aplicación web**.
   - «Ejecutar como»: **Yo**.
   - «Quién tiene acceso»: **Cualquier persona**.
6. Google te pedirá permisos: acéptalos (es tu propia cuenta).
7. Copia la **dirección de la aplicación web** (acaba en `/exec`).
8. En la app, pulsa ⚙️ y pega esa dirección y tu clave. Listo.

> Si ya tenías el script pegado de antes, vuelve a pegar el nuevo `Code.gs` (mantén tu ID y tu clave) y haz «Nueva versión» como se indica abajo.
>
> Si cambias algo del script más adelante, hay que hacer «Implementar → Gestionar implementaciones → Editar → Nueva versión».

## B) Poner la app en internet (para instalarla en el Samsung)

Para que el móvil ofrezca «Instalar aplicación», la carpeta `escaner-clinica` debe estar publicada en una dirección segura (https). La opción más sencilla y gratuita es **GitHub Pages**. Dime y lo preparo yo.

Mientras tanto, en el MacBook puedes probarla en local abriendo una terminal en esta carpeta y ejecutando:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

y entrando en http://127.0.0.1:8765

## C) Uso diario

- **Inicio**: carpetas dentro de carpetas, como en CamScanner. Toca una carpeta para entrar; arriba ves el camino (Inicio › Particular › Multas) y puedes volver a cualquier nivel.
- **📁➕ Nueva carpeta**: crea una subcarpeta dentro de donde estés.
- **⬆ Subir vídeo o archivo**: sube un vídeo, foto o PDF a la carpeta actual (máximo 35 MB por archivo por ahora).
- **⋯ (a la derecha de cada carpeta o archivo)**: cambiar nombre, mover a otra carpeta o borrar. Borrar manda el elemento a la papelera de Google Drive (se puede recuperar desde allí) y pide confirmación.
- **📷 Escanear** (se guarda en la carpeta donde estés):
  1. Hacer foto o subir archivo → ajustar las 4 esquinas → «Recortar y seguir».
  2. Elegir filtro; «Firma» para estampar (se mueve, se agranda con ⤡, gira con ⟳, se quita con ✕). «Otra página» para varias hojas.
  3. Escribir el nombre → si hace falta «Cambiar carpeta» → «Guardar en Google Drive».

## Estructura de archivos

```
escaner-clinica/
├─ index.html            pantallas (3 pasos, hojas de firma y ajustes)
├─ manifest.json         datos para instalarla como app
├─ sw.js                 guarda la app para abrirla rápido / sin conexión
├─ css/styles.css        diseño oscuro y botones grandes
├─ icons/                iconos de la app
├─ js/
│  ├─ app.js             el flujo de los 3 pasos
│  ├─ scanner.js         visión artificial: esquinas, perspectiva, filtros
│  ├─ cropEditor.js      tiradores redondos + lupa
│  ├─ stampLayer.js      colocar/mover/girar firmas sobre la página
│  ├─ signatures.js      dibujar, escanear firma, biblioteca
│  ├─ pdf.js             une las páginas en un PDF
│  └─ drive.js           envío a Google Drive
└─ apps-script/Code.gs   script que pegas en Google
```
