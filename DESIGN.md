---
name: RoNa
description: La sala a oscuras en el cliente nativo Qt — crema sobre tinta, un solo coral y portadas dibujadas cuando no hay arte.
colors:
  fondo: "#08080a"
  superficie: "#0e0e13"
  elevada: "#14141b"
  texto: "#f5f0e6"
  textoDim: "#a8a094"
  acento: "#ff5c35"
  acentoFuerte: "#e8451f"
  peligro: "#ff8a80"
  exito: "#63d9a0"
  regla: "#23232b"
typography:
  fuente:
    fontFamily: "Noto Sans"
    uso: "Titulares, texto, botones y formularios"
  mono:
    fontFamily: "DejaVu Sans Mono"
    uso: "Rótulos, cifras, metadatos, rutas y versión"
rounded:
  pieza: "10px"
  campo: "8px"
  boton: "6px"
  sello: "3px"
components:
  ventana:
    backgroundColor: "{colors.fondo}"
    width: "1260"
    height: "820"
  barra-lateral:
    backgroundColor: "{colors.superficie}"
    width: "208px"
  boton:
    backgroundColor: "{colors.elevada}"
    textColor: "{colors.texto}"
    rounded: "{rounded.boton}"
    height: "42px"
  boton-destacado:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.fondo}"
    rounded: "{rounded.boton}"
    height: "42px"
---

# Sistema de diseño: RoNa

> Los encabezados van en inglés porque el formato DESIGN.md los empareja por nombre exacto. La prosa
> va en español, como el resto del repositorio. Los valores de color, radio y familia salen de
> `nativo/qml/tema.js`: si este archivo y `tema.js` discrepan, manda `tema.js` y este documento se
> corrige.

## Overview

**Estrella polar: «La sala a oscuras», ahora en una ventana nativa.**

El cliente de escritorio ya no es una página: es una aplicación Qt 6 Quick/QML en `nativo/` que
pinta su propia interfaz con la paleta de siempre. El fondo es casi negro (`#08080a`), el texto es
crema (`#f5f0e6`) y el único acento es el coral (`#ff5c35`). La jerarquía la dan el tamaño, el peso y
el tono de superficie, no la sombra ni el adorno.

El sistema es **de escritorio y de una sola ventana**: barra lateral fija de 208 px con Inicio,
Buscar y Ajustes; a la derecha, una pila de pantallas que se cambia sin recargar nada. La ventana
mide 1260 × 820 al abrir y no baja de 940 × 620. No hay diseño adaptable a móvil ni tema claro en
esta rama: si se añaden, se documentan aquí cuando existan.

**Características clave:**
- Fondo `#08080a`; tinta clara `#f5f0e6`, nunca blanco puro.
- Un solo acento, coral `#ff5c35`, para lo activo, lo pulsable y el foco.
- El arte se dibuja cuando la portada real no está: degradado oscuro más las iniciales del título.
- Elevación por tono (`fondo` → `superficie` → `elevada`) y borde de 1 px; sin desenfoques ni sombras.
- Radios: 10 px en piezas y tarjetas de Ajustes, 8 px en el campo de búsqueda, 6 px en botones y
  elementos de navegación, 3 px en los sellos de año y episodio.
- Sin animaciones ni transiciones declaradas: el estado del puntero cambia color de fondo y de borde.

## Colors

La paleta vive una sola vez en `nativo/qml/tema.js` (`Tema.fondo`, `Tema.acento`, etc.). Un color
nuevo entra ahí, no en un QML suelto.

### Primary
- **Coral** (`#ff5c35`): fondo del botón destacado, borde de la tarjeta y del elemento de navegación
  activos, borde del campo con foco, número de episodio, género en la ficha, texto del subtítulo
  «cliente nativo» y borde del aviso flotante. No es decoración: marca lo activo o lo pulsable.
- **Coral fuerte** (`#e8451f`): el coral cuando se pulsa un botón destacado. Sólo en ese estado.

### Neutral
- **Fondo** (`#08080a`): la ventana y el lienzo de las pantallas.
- **Superficie** (`#0e0e13`): la barra lateral, las filas de episodios en reposo y las tarjetas de
  Ajustes.
- **Elevada** (`#14141b`): el elemento de navegación activo, el botón normal, la fila de episodio
  bajo el puntero y el campo de búsqueda.
- **Texto** (`#f5f0e6`): titulares, texto, botones y año sobre portada.
- **Texto atenuado** (`#a8a094`): subtítulos, metadatos, proveedor en la pieza, estados vacíos y la
  versión al pie de la barra lateral.
- **Regla** (`#23232b`): borde de piezas, filas y tarjetas en reposo. La barra lateral usa un tono
  propio, `#191920`, para su borde derecho.

### Estado
- **Éxito** (`#63d9a0`): estado de un proveedor en Ajustes.
- **Peligro** (`#ff8a80`): mensaje de error al no poder abrir el servidor.
- Los sellos sobre portada usan fondo `#cc08080a` (tinta al 80 %) para que el texto se lea sobre
  cualquier arte, y el año va en crema mientras el número de episodio va en coral.

### Named Rules
**The One Accent Rule.** El coral sólo aparece donde se pulsa, donde está el foco o donde el sistema
señala algo (género, episodio, elemento activo). Un segundo coral compitiendo en la misma zona sobra.

**The Drawn Cover Rule.** Sin portada real no hay hueco gris: la pieza pinta un degradado a partir de
uno de los siete colores de `Tema.paleta` (elegido con el hash del título en `Tema.colorPara`) y las
iniciales del título en `Tema.iniciales`. Cuando la portada real carga, ocupa la pieza y tapa el
dibujo; si falla, el dibujo sigue debajo.

**The Rule Over Shadow Rule.** La profundidad se cuenta con tono de superficie y borde de 1 px. No
hay sombras, desenfoques ni elevación al pasar el puntero: sólo cambia el color del borde.

**The Unmeasured Contrast Rule (pendiente).** La paleta viene del sistema anterior, pero el cliente
nativo todavía no tiene una prueba automática que mida el contraste de cada par. No se afirma aquí
que cumpla 4.5:1 o 3:1 hasta medirlo.

## Typography

**Fuente de texto:** Noto Sans (`Tema.fuente`)
**Fuente de rótulos y datos:** DejaVu Sans Mono (`Tema.mono`)

Las dos familias se piden por nombre al sistema y **no viajan en el repositorio**. Queda pendiente
empaquetarlas o medir qué ocurre en una máquina que no las tenga: hoy el aspecto depende de las
fuentes instaladas.

### Hierarchy
- **Título de pantalla** (Noto Sans, 800, 34 px): «Esta noche en RoNa», «Buscar», «Ajustes».
- **Título de ficha** (Noto Sans, 800, 32 px): el nombre del título en su ficha.
- **Marca** (Noto Sans, 800, 30 px): «RoNa» arriba en la barra lateral; debajo, «cliente nativo» en
  DejaVu Sans Mono 10 px coral.
- **Título de tramo** (Noto Sans, 700, 20 px): Continuar viendo, Novedades, Tendencias, Favoritos,
  «Episodios (N)»; también los encabezados de las tarjetas de Ajustes.
- **Cuerpo** (Noto Sans, 400, 13–14 px): sinopsis, textos de estado y explicaciones.
- **Título de pieza** (Noto Sans, 700, 13 px): una sola línea, recortada con puntos suspensivos.
- **Botón** (Noto Sans, 700, 14 px; 12 px en el botón pequeño).
- **Rótulo y dato** (DejaVu Sans Mono, 10–12 px): proveedor en la pieza, año, episodio, duración,
  metadatos de ficha, rutas de datos, versión al pie de la barra lateral.

## Layout

La ventana es un `Row` de dos columnas. La **barra lateral** mide 208 px, va de arriba abajo con fondo
`Tema.superficie`, márgenes interiores de 18 px y 8 px de separación entre elementos. Lleva la marca,
tres destinos (Inicio, Buscar, Ajustes) y la versión pegada al borde inferior. Cada destino mide
42 px de alto, con radio 6 px y margen de 12 px a la izquierda para el texto.

A la derecha, cada pantalla ocupa el resto del ancho. Inicio, Buscar, Ficha y Ajustes son un
`ScrollView`; el Reproductor es una vista fija con el vídeo y sus mandos. En las cuatro primeras el
patrón común es margen izquierdo de 36 px, derecho de 20 px, superior de 24 o 28 px e inferior de
20 px; el bloque de contenido mide `max(640, ancho − 60)` y separa sus tramos entre 22 y 30 px.

- **Inicio:** cuatro filas horizontales de piezas (`Fila`), cada una con su título y una lista de
  260 px de alto, piezas de 158 px de ancho (204 px de portada) y 14 px entre piezas. La rueda del
  ratón desplaza la fila en horizontal.
- **Buscar:** título, campo de búsqueda de 50 px de alto y ancho completo, línea de estado y una
  rejilla fluida (`Flow`) con 18 px de separación entre piezas.
- **Ficha:** botón «← Volver», portada de 190 × 262 px a la izquierda y bloque de texto a la derecha;
  debajo, la lista de episodios en filas de 58 px de alto.
- **Ajustes:** tarjetas apiladas de ancho completo, con 24 px entre ellas.
- **Reproductor:** vista a pantalla de la zona de contenido con el marco de vídeo, los mandos debajo
  y el botón de volver arriba.

No hay puntos de ruptura: el diseño es para la ventana de escritorio. La barra lateral no se colapsa.

## Elevation & Depth

El sistema es **plano por tono y borde**. No hay `shadow`, `blur` ni sombras difusas en ningún QML.
El orden de superficies es `fondo` (ventana) → `superficie` (barra lateral, tarjetas, filas) →
`elevada` (elemento activo, botón, campo, fila bajo el puntero). Las reglas en reposo son de 1 px en
`Tema.regla`; el estado activo o el foco cambian el borde a coral.

El aviso flotante (esquina inferior central, sobre el contenido) es un rectángulo de radio 8 px con
fondo `#cc2a1512` y borde coral de 1 px. Se cierra solo a los 5 segundos o al pulsarlo. No lleva
sombra.

## Shapes

- **10 px** (`Tema.radio`): portadas de pieza y de ficha, tarjetas de Ajustes y el recorte de la
  imagen de portada.
- **8 px**: campo de búsqueda, filas de episodios y aviso flotante.
- **6 px**: botones (`Boton`), destinos de la barra lateral.
- **3 px**: sellos de año y de episodio sobre la portada.
- **Sin radio**: el marco que rodea al vídeo en el reproductor.

La portada recorta la imagen con `clip` y `radius: Tema.radio`; el degradado de reserva ocupa el
mismo rectángulo y se recorta igual.

## Components

### Boton
- Rectángulo con radio 6 px, borde de 1 px `#3a3a44` y fondo `Tema.elevada` en reposo; texto en
  Noto Sans 700.
- Normal: 42 px de alto, texto de 14 px, relleno horizontal de 38 px repartido a ambos lados.
  Pequeño: 32 px de alto, texto de 12 px, relleno de 26 px.
- Destacado: fondo coral y texto del color del fondo. Al pulsar pasa a `Tema.acentoFuerte`.
  El botón normal pulsado oscurece el fondo a `#22222c`.
- Deshabilitado: opacidad 0.45; el puntero no muestra mano.

### Pieza
- Ancho 158 px, alto total 252 px: portada de 204 px y, debajo, título y proveedor.
- La portada lleva borde `Tema.regla` en reposo y coral con el puntero encima.
- Sello de año arriba a la izquierda y sello de episodio (`E12`) abajo a la izquierda, ambos con
  margen de 10 px.
- Título en una línea con puntos suspensivos; proveedor en monoespaciada de 10 px.
- La portada real se pide al proveedor de imágenes `image://portada/...` y se pinta cuando su estado
  es `Ready`; mientras tanto (o si falla) se ve el degradado con iniciales.

### Fila
- Título de tramo en 20 px, negrita, y un `ListView` horizontal de 260 px de alto.
- La fila entera se oculta si no tiene elementos; el estado vacío de Inicio lo pone la pantalla.
- El desplazamiento con rueda se traduce a desplazamiento horizontal.

### Campos
- **Buscador:** `TextField` dentro de un rectángulo de 50 px, radio 8 px, fondo `Tema.elevada`,
  borde coral cuando tiene el foco y `#33333d` cuando no. Texto de 16 px, selección en coral y
  marcador de posición en `Tema.textoDim`.
- La búsqueda se lanza con 280 ms de retardo desde la última tecla (si se escribe al menos dos
  letras o se vacía el campo) y también al pulsar `Enter`. Si no hay resultados ni consulta, la
  línea de estado explica que hacen falta al menos dos letras.

### Estados
- **Cargando / error de arranque:** capa a pantalla completa sobre el contenido, con indicador de
  progreso, «Abriendo RoNa…» y, si el servidor falla, el mensaje en `Tema.peligro` y un botón
  «Reintentar».
- **Vacío:** una línea de texto en `Tema.textoDim`; en Inicio explica que no hay nada y sugiere
  buscar o añadir un proveedor en Ajustes.
- **Aviso:** el aviso flotante descrito arriba; se dispara con errores de la API.

### Reproductor
- Vídeo con `VideoOutput` y `MediaPlayer` de Qt Multimedia; subtítulos externos pintados como texto
  sobre el vídeo (VTT/SRT); selector de fuentes y de pistas, barra de progreso y botón de pausa o
  reproducción. Detalle funcional en `nativo/README.md`.

## Do's and Don'ts

### Do:
- **Do** leer colores, radio y familias de `nativo/qml/tema.js` y reutilizarlos.
- **Do** usar `Tema.iniciales` y `Tema.colorPara` para la portada de reserva.
- **Do** mantener los mandos en 32 px (pequeños) o 42 px (normales) de alto y los destinos de la
  barra lateral en 42 px.
- **Do** dejar el texto y los botones en Noto Sans y los datos y rótulos en DejaVu Sans Mono.
- **Do** documentar como pendiente lo que aún no existe: tema claro, i18n, adaptación a otros
  tamaños, navegación por teclado y medición de contraste.

### Don't:
- **Don't** usar el coral como decoración ni como segunda voz.
- **Don't** poner blanco puro ni negro puro: la tinta es crema y el fondo `#08080a`.
- **Don't** añadir sombras, desenfoques ni animaciones si no están en el sistema; si entran, se
  documentan aquí y en `tema.js`.
- **Don't** cambiar la superficie al pasar el puntero más allá del borde y el tono descritos.
- **Don't** escribir colores, radios o fuentes en un QML cuando exista un valor en `tema.js`.
- **Don't** inventar cifras, testimonios ni métricas de usuarios en los textos.
