---
name: RoNa
description: La sala a oscuras en el cliente nativo Qt, alineada con WinUI — tinta ciruela, crema, un solo naranja y portadas dibujadas cuando no hay arte.
colors:
  fondo: "#0B080F"
  superficie: "#17111F"
  elevada: "#201827"
  texto: "#FDF3E7"
  textoDim: "#B5A7BD"
  textoMuted: "#81748C"
  acento: "#FF6A3D"
  acentoClaro: "#FF8A4A"
  acentoFuerte: "#F4552A"
  peligro: "#FF7A7A"
  exito: "#5ED39B"
  regla: "#2C2236"
typography:
  fuente:
    fontFamily: "Noto Sans"
    uso: "Titulares, texto, botones y formularios"
  mono:
    fontFamily: "DejaVu Sans Mono"
    uso: "Rótulos, cifras, metadatos, rutas y versión"
rounded:
  pieza: "14px"
  tarjeta: "16px"
  boton: "10px"
  campo: "12px"
  sello: "8px"
components:
  ventana:
    backgroundColor: "{colors.fondo}"
    width: "1260"
    height: "820"
  barra-lateral:
    backgroundColor: "#0F0A16"
    width: "232px"
    colapsada: "72px"
  boton:
    backgroundColor: "{colors.elevada}"
    textColor: "{colors.texto}"
    rounded: "{rounded.boton}"
    height: "42px"
  boton-destacado:
    backgroundColor: "{colors.acento}"
    textColor: "#200E07"
    rounded: "{rounded.boton}"
    height: "42px"
---

# Sistema de diseño: RoNa

> Los encabezados van en inglés porque el formato DESIGN.md los empareja por nombre exacto. La prosa
> va en español, como el resto del repositorio. Los valores de color, radio y familia salen de
> `nativo/qml/tema.js`: si este archivo y `tema.js` discrepan, manda `tema.js` y este documento se
> corrige.

## Overview

**Estrella polar: «La sala a oscuras», con la misma interfaz que el cliente WinUI de Windows.**

El cliente Qt 6 Quick/QML de `nativo/` adopta la lengua visual de `nativo-win/`: fondo con degradado
de tinta ciruela (`#171020` → `#0D0912` → `#0B080F`), superficies violáceas, texto crema
(`#FDF3E7`) y un solo naranja (`#FF6A3D`) para lo activo, lo pulsable y el foco. La jerarquía la dan
el tamaño, el peso y el tono de superficie, no la sombra ni el adorno.

El sistema es **de escritorio y de una sola ventana**: barra lateral agrupada y colapsable (232 px
expandida, 72 px en iconos), barra superior con el buscador y, a la derecha, una pila de pantallas
que se cambia sin recargar nada. La ventana mide 1260 × 820 al abrir y no baja de 960 × 640. El
selector de tema conserva Oscuro, Claro y Sistema; el tema oscuro es el alineado con WinUI.

**Características clave:**
- Fondo con degradado ciruela; tinta clara `#FDF3E7`, nunca blanco puro.
- Un solo acento, naranja `#FF6A3D`, para lo activo, lo pulsable y el foco; variante clara
  `#FF8A4A` para texto y bordes activos.
- El arte se dibuja cuando la portada real no está: degradado de la paleta más las iniciales.
- Elevación por tono (`fondo` → `superficie` → `elevada` → `hover`) y borde de 1 px; sin
  desenfoques ni sombras.
- Radios: 14 px en portadas y tarjetas, 16 px en tarjetas anchas, 12 px en campos, 10 px en
  botones, navegación y diálogos, 3 px en sellos de episodio.
- Transiciones breves (100–160 ms) en hover, pulsado y despliegue de la barra lateral.

## Colors

La paleta vive una sola vez en `nativo/qml/tema.js` (`Tema.fondo`, `Tema.acento`, etc.). Un color
nuevo entra ahí, no en un QML suelto.

### Primary
- **Naranja** (`#FF6A3D`): degradado del botón principal, borde del campo con foco, barra de
  progreso, chips activos y borde del aviso flotante. No es decoración: marca lo activo o pulsable.
- **Naranja claro** (`#FF8A4A`): texto e iconos de navegación activa, cifras destacadas y enlaces.
- **Naranja fuerte** (`#F4552A`): extremo inferior del degradado del botón principal y hover.

### Neutral
- **Fondo** (`#0B080F`): base del degradado de la ventana y lienzo de las pantallas.
- **Fondo suave** (`#120D19`): campos y filas internas de diálogos.
- **Superficie** (`#17111F`): tarjetas, filas y barra de búsqueda en reposo.
- **Elevada** (`#201827`): botón normal, tarjeta bajo el puntero y elementos elevados.
- **Hover** (`#261C31`): fondo de botones fantasma y elementos de navegación al pasar el puntero.
- **Barra lateral** (`#0F0A16`, `Tema.sidebarFondo`): columna de navegación; borde derecho
  `#1E1628` (`Tema.sidebarBorde`).
- **Texto** (`#FDF3E7`): titulares, texto, botones y año sobre portada.
- **Texto atenuado** (`#B5A7BD`): subtítulos, metadatos y estados.
- **Texto apagado** (`#81748C`): pistas, rótulos de sección en mayúsculas y versión al pie.
- **Regla** (`#2C2236`): borde de piezas, filas y tarjetas en reposo. Al pasar el puntero pasa a
  `Tema.bordeHover` (`#5A4468`).

### Estado
- **Éxito** (`#5ED39B`): descarga completa, visto y proveedor activo.
- **Peligro** (`#FF7A7A`): errores y fallos de proveedor.
- **Acento suave** (`#2B1A1D`): fondo de la navegación activa y de las marcas encendidas.
- Los sellos sobre portada usan fondo `#cc0B080F` para que el texto se lea sobre cualquier arte.

### Named Rules
**The One Accent Rule.** El naranja sólo aparece donde se pulsa, donde está el foco o donde el
sistema señala algo (elemento activo, episodio sugerido, progreso). Un segundo naranja compitiendo
en la misma zona sobra.

**The Drawn Cover Rule.** Sin portada real no hay hueco gris: la pieza pinta un degradado a partir de
uno de los siete colores de `Tema.paleta` (elegido con el hash del título en `Tema.colorPara`) y las
iniciales del título en `Tema.iniciales`. Cuando la portada real carga, ocupa la pieza y tapa el
dibujo; si falla, el dibujo sigue debajo.

**The Rule Over Shadow Rule.** La profundidad se cuenta con tono de superficie y borde de 1 px. No
hay sombras difusas ni desenfoques; el hover cambia fondo, borde y, en la tarjeta de Continuar
viendo, escala el botón de reproducción.

**The Unmeasured Contrast Rule (pendiente).** El cliente nativo todavía no tiene una prueba
automática que mida el contraste de cada par. No se afirma aquí que cumpla 4.5:1 o 3:1 hasta medirlo.

## Typography

**Fuente de texto:** Noto Sans (`Tema.fuente`)
**Fuente de rótulos y datos:** DejaVu Sans Mono (`Tema.mono`)

Las dos familias se piden por nombre al sistema y **no viajan en el repositorio**. Queda pendiente
empaquetarlas o medir qué ocurre en una máquina que no las tenga: hoy el aspecto depende de las
fuentes instaladas.

### Hierarchy
- **Título de pantalla** (Noto Sans, 700, 34 px; 36 px en Inicio): «Tu próxima historia empieza
  aquí», «Buscar», «Ficha», «Historial», «Mis listas», «Perfil», «Ajustes».
- **Marca** (Noto Sans, 700, 20 px): icono oficial + «RoNa» arriba en la barra lateral.
- **Título de tramo** (Noto Sans, 700, 22 px): Continuar viendo, Quiero ver, Mis listas, Novedades,
  Top 100, Popular ahora, Películas más vistas y encabezados de sección.
- **Cuerpo** (Noto Sans, 400, 13–15 px): subtítulos, sinopsis, textos de estado y explicaciones.
- **Título de tarjeta** (Noto Sans, 700, 13 px, hasta cuatro líneas): título de obra en la parrilla.
- **Botón** (Noto Sans, 700, 14 px; 12 px en el botón pequeño).
- **Rótulo y dato** (Noto Sans 11–12 px o DejaVu Sans Mono 10–12 px): año, formato, nota, episodio,
  duración, rutas de datos y versión al pie de la barra lateral.

## Layout

La ventana es un `Row` de dos columnas. La **barra lateral** mide 232 px expandida y 72 px
colapsada, va de arriba abajo con fondo `Tema.sidebarFondo`, borde derecho de 1 px y tres grupos:
«EXPLORAR» (Inicio), «TU BIBLIOTECA» (Historial, Descargas, Mis listas, Perfil) y «SISTEMA»
(Ajustes). Arriba lleva el botón de menú (3 líneas) y la marca; abajo, la tarjeta «Tu progreso se
guarda solo» y la versión. Cada destino mide 44 px de alto, con radio 10 px e icono de 18 px; en
modo colapsado sólo se ve el icono centrado y el nombre aparece en un tooltip.

A la derecha hay una **barra superior** de 54 px con el buscador (460 px como máximo, 38 px de alto,
radio 12 px, lupa a la izquierda, texto y botón de borrar). Enter o la lupa lanzan la búsqueda SSE.
Debajo, cada pantalla ocupa el resto del ancho. Inicio, Buscar, Historial, Mis listas, Lista,
Perfil, Ficha y Ajustes son un `ScrollView`; el Reproductor oculta barra lateral y barra superior y
usa todo el ancho. El patrón común es margen izquierdo de 40 px, derecho de 40 px, superior de 26 px
e inferior de 20 px.

- **Inicio:** cabecera de 36 px; Continuar viendo con tarjetas anchas de 356 × 140 px; Quiero ver
  (siempre visible, con pista si está vacío); Mis listas con hasta tres listas y sus primeras
  portadas; Novedades; Top 100 de AniList con puesto; Popular ahora; Películas más vistas; y,
  debajo, Recomendado para ti, la banda de géneros y las filas de Tendencias y Favoritos.
- **Tarjetas de obra (`TarjetaAnime`):** portada de 170 × 244 px, radio 14 px, título de hasta
  cuatro líneas con altura fija de 72 px y pie con año, formato y nota. La misma tarjeta sirve para
  proveedores locales y para AniList; si una obra de AniList no tiene ficha local, al pulsarla se
  busca su título.
- **Historial:** tarjetas anchas con portada, episodio, barra de progreso, estado y fecha; paginado
  con «Cargar más» y baja de un episodio con la X.
- **Mis listas:** una fila por lista con nombre, chip de títulos, Abrir y Renombrar; creación con
  diálogo. El detalle muestra sus obras en tarjetas, permite quitar un título y renombrar o
  eliminar la lista.
- **Perfil:** cuatro contadores (Favoritos, Quiero ver, Vistos, En el historial), filas de
  portadas y últimas reproducciones con acceso al Historial completo.
- **Buscar:** título, subtítulo, campo de 48 px, línea de estado, chip de filtro +18 y rejilla
  fluida de tarjetas; estados de vacío, sin resultados y error.
- **Ficha:** botón «Volver», portada de 200 × 300 px, chips legibles, sinopsis plegable, acción
  principal contextual, marcas de biblioteca, «Añadir a lista» con diálogo de listas y creación
  rápida, y lista de episodios en una superficie con separadores finos.
- **Ajustes y Descargas:** tarjetas apiladas de ancho completo con 24 px entre ellas; el detalle
  funcional vive en `nativo/README.md`.
- **Reproductor:** vista fija con el vídeo y sus mandos; ver `nativo/README.md`.

No hay puntos de ruptura para móvil: el diseño es para la ventana de escritorio. La barra lateral se
colapsa a iconos y el ancho mínimo es 960 px.

## Elevation & Depth

El sistema es **plano por tono y borde**. No hay `shadow`, `blur` ni sombras difusas en ningún QML.
El orden de superficies es `fondo` (ventana) → `superficie` (tarjetas, filas, campo) → `elevada`
(botón normal, hover de tarjeta) → `hover` (botón fantasma y navegación al pasar el puntero). Las
reglas en reposo son de 1 px en `Tema.regla`; el estado activo o el foco cambian el borde a naranja
o a `Tema.bordeHover`.

El aviso flotante (parte inferior central, sobre el contenido) es un rectángulo de radio 10 px con
fondo `Tema.avisoFondo` y borde naranja de 1 px. Se cierra solo a los 5 segundos o al pulsarlo. No
lleva sombra.

## Shapes

- **16 px**: tarjetas anchas de Continuar viendo e Historial y diálogos.
- **14 px**: portadas y tarjetas de obra, tarjetas de Ajustes, tarjeta lateral y aviso.
- **12 px**: campo de búsqueda y barra superior.
- **10 px**: botones (`Boton`), destinos de navegación y filas de listas.
- **8 px**: sellos de rango y nota sobre portada.
- **3 px**: sellos de año y de episodio sobre la portada.
- **Sin radio**: el marco que rodea al vídeo en el reproductor.

La portada recorta la imagen con `clip` y `radius`; el degradado de reserva ocupa el mismo
rectángulo y se recorta igual.

## Components

### Boton
- Rectángulo con radio 10 px; variantes `primaria` (degradado `#FF8A4A` → `#F4552A`, texto
  `#200E07`), `secundaria` (fondo `Tema.elevada`, borde `Tema.regla`), `fantasma` (sin fondo hasta
  el hover), `activo` (fondo `Tema.acentoSuave`, borde y texto naranjas), `icono` (sólo símbolo) y
  `sobreVideo` (cristal oscuro para encima del vídeo).
- Normal: 42 px de alto, texto de 14 px; pequeño: 32 px, texto de 12 px; icono: 36 px (44 px en
  grande). Hover, pulsado, deshabilitado (opacidad 0.38), anillo de foco de 2 px y tooltip.

### TarjetaAnime
- 170 × 244 px de portada, radio 14 px, borde `Tema.regla` (hover `Tema.bordeHover`), fondo
  `Tema.superficie` (hover `Tema.elevada`).
- Título de hasta cuatro líneas (altura fija 72 px) y pie con año, formato y nota; sello de rango
  opcional arriba a la izquierda, nota abajo a la derecha y botón de quitar opcional arriba a la
  derecha.
- La portada real se pide a `image://portada/...` (proveedor local) o a la caché de rutas de
  AniList; mientras tanto, o si falla, se ve el degradado con iniciales.

### TarjetaContinuar y TarjetaHistorial
- 356 × 140 px, radio 16 px, portada de 96 px a la izquierda y texto a la derecha.
- Continuar viendo: título a dos líneas, «Episodio N», barra de progreso de 4 px, minutos
  restantes, botón de reproducción con halo que crece al pasar el puntero y X de quitar.
- Historial: título, «Ep. N», barra de progreso (naranja en curso, verde visto), estado, minutos
  restantes y fecha; X para quitar del historial.

### Pieza y Fila
- `Pieza` (158 × 252 px) y `Fila` se conservan para «Recomendado para ti», Tendencias, Favoritos y
  Related; usan los tokens nuevos de `tema.js` y el botón de quitar sobre la portada.

### Carruseles
- `CarruselAnime` y `CarruselContinuar` muestran cabecera con título, contador y pista opcional;
  un `ListView` horizontal con rueda del ratón traducida a desplazamiento horizontal.

### Campos
- **Buscador superior:** `TextField` dentro de un rectángulo de 38 px, radio 12 px, fondo
  `Tema.superficie`, borde naranja con foco y `Tema.regla` en reposo. Lupa a la izquierda y X para
  borrar; Enter o la lupa lanzan la búsqueda.
- **Buscador de la pantalla Buscar:** 48 px de alto, radio 12 px, misma paleta. La búsqueda se
  lanza con 280 ms de retardo desde la última tecla (si hay al menos dos letras) y también con
  Enter.
- **Diálogos:** fondo `Tema.superficie`, borde `Tema.bordeFuerte`, radio 16 px, título de 20 px,
  campo de 42 px y acciones a la derecha; se cierran con Escape, Cancelar o el botón de cerrar.

### Estados
- **Cargando / error de arranque:** capa a pantalla completa con el icono oficial de 92 px, «RoNa»,
  «Preparando tu rincón de anime…», indicador de progreso y «Conectando con el servidor local de
  RoNa.»; si falla, mensaje en `Tema.peligro` y botón «Reintentar».
- **Cargando páginas:** título, subtítulo y una fila con indicador y dos líneas de detalle; en
  Inicio se conservan el esqueleto de dos filas de cinco tarjetas de 158 × 204 px.
- **Vacío:** tarjeta con icono, título, explicación y acción («Explorar Inicio», «Crear mi primera
  lista»…) en las pantallas nuevas; en Inicio, Quiero ver y Mis listas tienen pistas propias.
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
  barra lateral en 44 px.
- **Do** dejar el texto y los botones en Noto Sans y los datos y rótulos en DejaVu Sans Mono.
- **Do** documentar como pendiente lo que aún no existe: medición automática de contraste, prueba
  visual en pantalla real de todos los estados y adaptación a otros tamaños.

### Don't:
- **Don't** usar el naranja como decoración ni como segunda voz.
- **Don't** poner blanco puro ni negro puro: la tinta es crema y el fondo `#0B080F`.
- **Don't** añadir sombras difusas, desenfoques ni animaciones largas; las transiciones de hover y
  despliegue están declaradas y duran 100–160 ms.
- **Don't** escribir colores, radios o fuentes en un QML cuando exista un valor en `tema.js`.
- **Don't** inventar cifras, testimonios ni métricas de usuarios en los textos.
