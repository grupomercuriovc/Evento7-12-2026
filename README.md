# serviciAR en el evento

Webapp para presentar **serviciAR** y **Mercurio** en un evento, con tres dinámicas simples. Usa las **28 especialidades públicas** de [serviciar.info](https://serviciar.info). Funciona sin conexión y no necesita instalación ni build.

## Puesta en marcha

Dos opciones:

- Abrir `index.html` directamente en el navegador.
- Servir la carpeta (recomendado si la vas a compartir por red):

```bash
cd C:\Proyectos\evento7
python -m http.server 8000
```

Después entrá a `http://localhost:8000`.

## Modo de presentación y tamaño

El selector **Tamaño** del encabezado cambia el ancho de la pantalla central:

- **Centro amplio** (por defecto): los costados ocupan 25 % cada uno.
- **Equilibrado**: tres columnas iguales.
- **Centro máximo**: los costados se achican al mínimo.
- **Laterales chicos**: el centro se lleva casi todo el ancho.
- **Personalizado**: aparece al arrastrar un divisor.

También se puede arrastrar el divisor de 6 px entre cada costado y el centro. El ancho se guarda en el navegador, se ajusta con las flechas cuando el divisor tiene foco y vuelve a **Centro amplio** con doble clic. En pantallas de menos de 1000 px los divisores y el selector se ocultan.

El modo stand/escenario ya no está en la barra superior; si se necesita la tipografía grande para proyector, se fija con la URL:

- `?mode=stage` — tipografía grande y controles más cómodos para pantalla completa.
- `?mode=stand` — tamaño normal (predeterminado).

Ejemplo: `http://localhost:8000/?mode=stage#wheel`

## Juegos

1. **Adivina el rubro** — una situación cotidiana ilustrada, 15 segundos, revelado con el retrato del profesional y el enlace profundo a la categoría en serviciAR. Contador de aciertos y errores. Las 28 situaciones y los 28 oficios viven en `assets/juego-1/` (`situacion-<rubro>.jpg` y `rubro-<rubro>.jpg`), se cargan solo cuando aparecen y, si falta una imagen, la tarjeta vuelve al formato de texto.
2. **Antes / Después** — muestra el caos de buscar un proveedor por llamados, grupos y pestañas, y después la misma situación resuelta en dos pasos con serviciar.info. Cada fase tiene su ilustración (`assets/juego-2/antes.jpg` y `despues.jpg`). Se puede elegir cuál de los 28 ejemplos usar; el enlace final apunta a la categoría correspondiente.
3. **Ruleta** — ocho casilleros (`Reto express`, `Contanos una idea`, `Dato de Mercurio`, `Llevate un sticker`, `Probá la web`, `Adivinala`, `Pregunta rápida`, `Dato de serviciAR`). Según lo que caiga, muestra una consigna, un dato, un acceso al juego 1 o el enlace al sitio.

El botón **▦** del encabezado abre un diálogo con el QR (`assets/qr-serviciar.svg`) y el link para copiar.

## Atajos de teclado (modo escenario)

| Tecla | Acción |
| --- | --- |
| `1` / `2` / `3` | Cambiar de juego |
| `Espacio` | Acción principal del juego actual (empezar / revelar / girar…) |
| `N` | Siguiente situación en “Adivina el rubro” |
| `F` | Pantalla completa |

Si ocultaste algún juego desde **⚙️ → Centro**, su tecla y su pestaña dejan de responder; el resto sigue igual.

## Costados promocionales

Los juegos van al centro y a cada lado hay un riel configurable:

- **Costado izquierdo**: serviciar.info.
- **Costado derecho**: Canchazo (`canchazo-mercurio.web.app`).

El **centro** puede mostrar los juegos (y elegir cuáles se ven) o una lista de videos (YouTube, Vimeo o `.mp4`/`.webm`). Esa opción es solo del centro: cada costado mantiene las suyas.

Cada costado puede mostrar:

- **Tarjetas que giran**: hasta 4 tarjetas con dos caras (frente y dorso). Cada cara puede tener su propia foto: el frente muestra la imagen y el dorso la imagen más el título, el texto y el link. El giro es en 3D, se puede tocar o dejar que rote solo, y el reverso queda con un degradado para que el texto se lea sobre la foto. Las imágenes se suben desde la página, se recortan al formato vertical del costado (para que llenen toda la ventana sin deformarse) y se comprimen solas (JPEG, ~65 KB cada una). Como cada costado se guarda en un documento de Firestore, el total del costado no puede pasar ~830 KB (Firestore limita cada documento a 1 MiB); el editor muestra el peso estimado.
- **Lista de videos**: hasta 6 URLs que se reproducen en orden y vuelven a la primera al terminar. Acepta YouTube, Vimeo o un `.mp4`/`.webm` por URL, incluso mezclados en la misma lista. Se reproduce en silencio, porque los navegadores bloquean el autoplay con sonido. En pantalla grande el video llena el tercio y el texto, el botón y los degradados aparecen recién al pasar el mouse por encima (o al enfocar con el teclado).
- **Oculto**: en pantalla grande el tercio queda con la marca de Mercurio; en tablet y celular el costado no ocupa espacio.

Se edita desde el botón **⚙️** del encabezado o desde **Personalizar** al pie de cada riel.

### Lista de videos

Cada costado y el centro usan una lista de hasta **6 videos**. En el diálogo **⚙️ → Personalizar** aparece el editor con una fila por video: se agregan con **+ Agregar video**, se reordenan con las flechas ↑ / ↓ y se quitan con **Quitar**. El contador muestra cuántos hay sobre el máximo.

- Se reproducen **en orden** y, al terminar el último, vuelven al primero y siguen en loop.
- Funciona con `.mp4` / `.webm` (evento `ended` del propio `<video>`), con YouTube (API de IFrame para detectar el final) y con Vimeo (`postMessage`). Se pueden mezclar formatos.
- Con **un solo** video de YouTube o Vimeo se usa el `loop` nativo del proveedor; no hace falta la API.
- Los embeds genéricos (otro sitio que no sea YouTube o Vimeo) se muestran, pero **no avisan cuándo terminan**, así que la lista no avanza sola con ellos: usalos solo si es el único video.
- Se guarda como arreglo `videoUrls` en cada documento. Por compatibilidad también se escribe `videoUrl` con el primer elemento (la app vieja sigue funcionando).

### Elegir los juegos del centro

En **⚙️ → Centro → Qué mostrar → Juegos** aparecen las tres casillas:

- **Adivina el rubro**, **Antes / Después** y **Ruleta**.

Si destildás una, desaparecen su pestaña y su panel, y su atajo de teclado deja de responder. **Siempre tiene que quedar al menos uno visible**: si intentás apagar los tres, el editor rechaza el guardado. Si el juego activo era el que ocultaste, la app pasa sola al primer juego visible. La selección se guarda como `center.games`.

### Videos emergentes

Desde la pestaña **Emergentes** del diálogo se pueden configurar hasta 3 videos que se abren a pantalla completa al presionar una combinación de teclas (por ejemplo `Ctrl + Shift + 1`). La combinación tiene que incluir Ctrl, Alt o Shift.

- Cada video acepta YouTube, Vimeo, un `.mp4`/`.webm` o una ruta del propio sitio (`video/primero.mp4`).
- Se reproduce con controles y sonido; al terminar se cierra solo. También se cierra con `Esc` o el botón ×.
- Mientras está abierto, los atajos de los juegos no se disparan.
- Se guardan con el código de edición en `sides/left`, campo `popups`.

### Pantalla en tres columnas ajustables

En pantallas de 1000 px o más la página ocupa todo el alto y se divide en tres columnas. Por defecto el centro es más grande: 25 % para cada costado y el resto para los juegos. El selector **Tamaño** y los divisores arrastrables permiten cambiarlo sin recargar.

- **Izquierda y derecha**: el video o las tarjetas llenan el tercio completo, de borde a borde, con el texto y el botón por encima.
- **Centro**: los juegos, con scroll interno y la barra de controles flotando arriba (incluye el selector de tamaño, el QR y el engranaje). También puede mostrar una lista de videos en 16:9, centrada y sin sonido.
- **Tarjetas**: la cara con imagen también llena el tercio; al girar, el reverso usa el mismo espacio.

En tablet y celular el diseño se apila: primero los juegos y después los dos costados, con las tarjetas en 4:3. El video se recorta para cubrir el tercio (como `object-fit: cover`), así no quedan franjas negras.

### Publicar cambios para todos

El contenido vive en Firestore (`sides/left` y `sides/right` del proyecto `evento7-serviciar`). El modo del centro y los videos emergentes viajan como campos `center` y `popups` dentro de `sides/left`, porque las reglas publicadas solo permiten escribir esos dos documentos. La lectura es pública; para escribir hay que ingresar el **código de edición** en el diálogo. Ese código no está en el repo: se entrega aparte.

### Reglas de Firestore

El archivo `firestore.rules` real **no se versiona** porque contiene el código de edición. En el repo está `firestore.rules.example`:

1. Copiá `firestore.rules.example` a `firestore.rules`.
2. Reemplazá `REPLACE_WITH_EDIT_PROOF` por el código real.
3. Para publicar las reglas: `firebase deploy --only firestore:rules`.

Sin ese archivo local, el deploy de reglas falla; el deploy de hosting no lo necesita.

- Sin código, el cambio se guarda como **borrador solo en ese navegador** (`localStorage`). El borrador sobrevive a recargas y tiene prioridad sobre lo que llega de la nube en ese equipo, así no se pierde nada mientras editás.
- Con código, se publica para todos y el borrador local se limpia.
- Si no hay red o Firebase no está disponible, la página usa la copia local.
- El diálogo muestra un aviso cuando hay un borrador pendiente y un botón **Descartar cambios locales** para volver a lo último publicado.

En resumen, tres estados por equipo:

1. **Publicado** (Firestore): lo que ven todos.
2. **Copia local** (`evento7-promo-sides-v1`): último estado efectivo que se renderizó.
3. **Borrador** (`evento7-promo-draft-v1`): cambios sin publicar, con prioridad hasta que se publique o se descarten.

### Seguridad de la escritura

`firestore.rules` exige, en el mismo batch, un documento guardián (`guards/edicion`) con el código y un `serverTimestamp`. Ese documento no se puede leer. Así una escritura vieja no se puede reutilizar (replay) y el código no queda accesible. No hace falta Firebase Auth ni plan Blaze.

## Deploy

El sitio está publicado en **https://evento7-serviciar.web.app** (y `https://evento7-serviciar.firebaseapp.com`).

```bash
cd C:\Proyectos\evento7
firebase deploy --only hosting,firestore:rules --project evento7-serviciar
```

## Estructura

```
evento7/
├── index.html               estructura y accesibilidad
├── styles.css               diseño responsive, columnas ajustables y los dos modos
├── data.js                  categorías, situaciones, datos y ruleta
├── app.js                   lógica de los juegos, tamaño de columnas y modo
├── promo.js                 rieles promocionales, ajustes y Firestore
├── firebase-config.js       configuración pública del proyecto
├── firebase.json            hosting + reglas
├── firestore.rules          lectura pública, escritura con código
├── .firebaserc              proyecto por defecto
├── assets/
│   ├── juego-1/             situaciones y retratos de “Adivina el rubro”
│   ├── juego-2/             ilustraciones de “Antes / Después”
│   └── qr-serviciar.svg     QR estático hacia serviciar.info
└── README.md
```

## Cambiar el contenido

Todo el contenido editable está en `data.js`:

- `categories`: las 28 del catálogo público, con su `slug` real de Firestore. Algunos slugs llevan acento (`educación`, `fotografía`, `peluquería`, `herrería`): por eso `app.js` construye las URLs con `encodeURIComponent`.
- `scenarios`: una situación por rubro. Agregar o cambiar texto acá actualiza los dos juegos que lo usan.
- `facts` y `wheel`: frases y casilleros de la ruleta.
- `beforeSteps` / `afterSteps`: los pasos de la demo (el “después” son dos).

Si el catálogo de serviciAR cambia, actualizá `categories` y `scenarios` y la app sigue funcionando sin tocar el resto.

## Reemplazar las imágenes de “Adivina el rubro”

Cada ronda usa dos imágenes del rubro:

- **Situación** (`assets/juego-1/situacion-<slug>.jpg`): la escena cotidiana que ve el público mientras adivina.
- **Retrato** (`assets/juego-1/rubro-<slug>.jpg`): el oficio que aparece al revelar.

Para reemplazarlas:

1. Prepará las fotos en **JPG, 16:9**, idealmente **1600×900** (o **1280×720** como mínimo). Se muestran con `object-fit: cover` dentro de una caja 16:9: si la proporción es muy distinta, se recorta.
2. Renombrá cada archivo con el **nombre exacto** de la tabla de abajo y reemplazá el existente en `assets/juego-1/`.
3. Si agregás un rubro nuevo, además sumalo en `categories` y `scenarios` de `data.js` (el nombre de archivo sale del `slug` sin acentos, en minúsculas y con guiones).
4. Publicá: `firebase deploy --only hosting --project evento7-serviciar`.

No hay que tocar código si mantenés los nombres. La app carga cada imagen recién cuando aparece y, si falta, muestra la tarjeta en modo texto.

### Archivos por rubro y problemática

| # | Rubro | Problemática (situación) | Situación | Retrato |
| --- | --- | --- | --- | --- |
| 1 | Plomería | Se pincha un caño y se inunda el piso | `situacion-plomeria.jpg` | `rubro-plomeria.jpg` |
| 2 | Electricidad | Se corta la luz un domingo y al lado tienen luz | `situacion-electricidad.jpg` | `rubro-electricidad.jpg` |
| 3 | Electrodomésticos | La heladera hace ruido y dejó de enfriar | `situacion-electrodomesticos.jpg` | `rubro-electrodomesticos.jpg` |
| 4 | Estética | Corte y color nuevo para una salida | `situacion-estetica.jpg` | `rubro-estetica.jpg` |
| 5 | Construcción | Querés agrandar la cocina y no sabés por dónde empezar | `situacion-construccion.jpg` | `rubro-construccion.jpg` |
| 6 | Gasista | Se huele a gas en la cocina y querés que lo revisen | `situacion-gasista.jpg` | `rubro-gasista.jpg` |
| 7 | Cerrajería | Te quedaste afuera y la llave quedó adentro | `situacion-cerrajeria.jpg` | `rubro-cerrajeria.jpg` |
| 8 | Pintura | El living está despintado y querés cambiar el color | `situacion-pintura.jpg` | `rubro-pintura.jpg` |
| 9 | Jardinería | El jardín se llenó de maleza y el pasto no crece | `situacion-jardineria.jpg` | `rubro-jardineria.jpg` |
| 10 | Automotriz | El auto hace un ruido nuevo y no querés quedar a mitad de camino | `situacion-automotriz.jpg` | `rubro-automotriz.jpg` |
| 11 | Carpintería | Necesitás un estante a medida para la biblioteca | `situacion-carpinteria.jpg` | `rubro-carpinteria.jpg` |
| 12 | Computadoras | La compu no enciende y tenés que entregar un trabajo | `situacion-computadoras.jpg` | `rubro-computadoras.jpg` |
| 13 | Educación | Querés tomar clases particulares de inglés | `situacion-educacion.jpg` | `rubro-educacion.jpg` |
| 14 | Eventos | Armás un cumple y faltan la música y la torta | `situacion-eventos.jpg` | `rubro-eventos.jpg` |
| 15 | Fotografía | Querés fotos lindas para tu perfil o un evento | `situacion-fotografia.jpg` | `rubro-fotografia.jpg` |
| 16 | Legal | Tenés un contrato de alquiler y querés que lo revisen | `situacion-legal.jpg` | `rubro-legal.jpg` |
| 17 | Otros | Un problema raro que no entra en ninguna lista | `situacion-otros.jpg` | `rubro-otros.jpg` |
| 18 | Salud | Necesitás un control médico o un profesional a domicilio | `situacion-salud.jpg` | `rubro-salud.jpg` |
| 19 | Seguridad | Querés poner cámaras o una alarma en casa | `situacion-seguridad.jpg` | `rubro-seguridad.jpg` |
| 20 | Tattoo | Querés hacerte un tatuaje en la zona | `situacion-tattoo.jpg` | `rubro-tattoo.jpg` |
| 21 | Belleza | Una boda el sábado: uñas y maquillaje | `situacion-belleza.jpg` | `rubro-belleza.jpg` |
| 22 | Peluquería | Un corte urgente antes de una reunión | `situacion-peluqueria.jpg` | `rubro-peluqueria.jpg` |
| 23 | Tela | Querés una cortina hecha a medida para tu ventana | `situacion-tela.jpg` | `rubro-tela.jpg` |
| 24 | Herrería | Querés una reja o un portón de hierro a medida | `situacion-herreria.jpg` | `rubro-herreria.jpg` |
| 25 | Ventas | Querés vender algo y no sabés cómo llegar a más gente | `situacion-ventas.jpg` | `rubro-ventas.jpg` |
| 26 | Refrigeración | El aire acondicionado no enfría en pleno verano | `situacion-refrigeracion.jpg` | `rubro-refrigeracion.jpg` |
| 27 | Reparaciones | Se rompió algo en casa y no sabés quién lo arregla | `situacion-reparaciones.jpg` | `rubro-reparaciones.jpg` |
| 28 | Instalaciones | Querés instalar internet, luces o un sistema nuevo | `situacion-instalaciones.jpg` | `rubro-instalaciones.jpg` |

> Los nombres de archivo no llevan acentos aunque el rubro los tenga en pantalla: `Educación → educacion`, `Fotografía → fotografia`, `Peluquería → peluqueria`, `Herrería → herreria`.

## Notas

- Las categorías se tomaron del sitio en vivo; el repo de ServiciAR no contiene datos sembrados.
- Los juegos funcionan sin conexión. La página intenta leer los costados desde Firestore; si no hay red, usa la copia local del navegador. Los enlaces a serviciAR sí requieren conexión.
- Para el escenario, conviene abrir con `?mode=stage` y apretar `F` antes de empezar.
- Proyecto de Firebase: `evento7-serviciar` (cuenta `grupo.mercurio.vc@gmail.com`). Firestore en `southamerica-east1`.
- No se usa Cloud Storage ni Firebase Auth: todo entra en el plan gratuito (Spark).
