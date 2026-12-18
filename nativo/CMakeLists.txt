cmake_minimum_required(VERSION 3.21)

file(READ "${CMAKE_CURRENT_SOURCE_DIR}/../package.json" RONA_PACKAGE_JSON)
string(REGEX MATCH "\"version\"[ \t\r\n]*:[ \t\r\n]*\"([^\"]+)\"" RONA_VERSION_COINCIDE
       "${RONA_PACKAGE_JSON}")
set(RONA_VERSION "${CMAKE_MATCH_1}")
if(NOT RONA_VERSION MATCHES "^[0-9]+\\.[0-9]+\\.[0-9]+")
  message(FATAL_ERROR "package.json no declara una versión semver válida: '${RONA_VERSION}'")
endif()
string(REGEX MATCH "^[0-9]+\\.[0-9]+\\.[0-9]+" RONA_VERSION_NUMERICA "${RONA_VERSION}")
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
             "${CMAKE_CURRENT_SOURCE_DIR}/../package.json")

project(rona-nativa VERSION ${RONA_VERSION_NUMERICA} LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_AUTOMOC ON)
set(CMAKE_AUTORCC ON)

find_package(Qt6 6.8 REQUIRED COMPONENTS Quick QuickControls2 Multimedia Network Widgets Svg)

qt_standard_project_setup(REQUIRES 6.8)

qt_add_executable(rona-nativa
  src/main.cpp
  src/argumentos.cpp
  src/argumentos.h
  src/bandeja.cpp
  src/bandeja.h
  src/consumo.cpp
  src/consumo.h
  src/instancia.cpp
  src/instancia.h
  src/servidor.cpp
  src/servidor.h
  src/api.cpp
  src/api.h
  src/iconos.cpp
  src/iconos.h
  src/portadas.cpp
  src/portadas.h
  src/subtitulos.cpp
  src/subtitulos.h
  qml/iconos/iconos.qrc
)

target_compile_definitions(rona-nativa PRIVATE
  RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
  RONA_VERSION="${RONA_VERSION}"
)

qt_add_resources(rona-nativa "qml"
  PREFIX "/"
  FILES
    qml/Main.qml
    qml/qmldir
    qml/tema.js
    qml/textos.js
    qml/componentes/Boton.qml
    qml/componentes/Icono.qml
    qml/componentes/Esqueleto.qml
    qml/componentes/Pieza.qml
    qml/componentes/Fila.qml
    qml/paginas/Inicio.qml
    qml/paginas/Buscar.qml
    qml/paginas/Ficha.qml
    qml/paginas/Reproductor.qml
    qml/paginas/Ajustes.qml
    qml/paginas/Descargas.qml
)

set(RONA_ICONOS
  "${CMAKE_CURRENT_SOURCE_DIR}/../packaging/icons/icon-32.png"
  "${CMAKE_CURRENT_SOURCE_DIR}/../packaging/icons/icon-128.png"
  "${CMAKE_CURRENT_SOURCE_DIR}/../packaging/icons/icon-256.png"
)
qt_add_resources(rona-nativa "iconos_marca"
  PREFIX "/"
  BASE "${CMAKE_CURRENT_SOURCE_DIR}/.."
  FILES ${RONA_ICONOS}
)

target_link_libraries(rona-nativa PRIVATE
  Qt6::Quick
  Qt6::QuickControls2
  Qt6::Multimedia
  Qt6::Network
  Qt6::Widgets
  Qt6::Svg
)

install(TARGETS rona-nativa RUNTIME DESTINATION bin)
install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/../packaging/linux/rona.desktop"
        DESTINATION share/applications)
foreach(talla 16 32 48 64 128 256 512)
  install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/../packaging/icons/icon-${talla}.png"
          DESTINATION "share/icons/hicolor/${talla}x${talla}/apps" RENAME rona.png)
endforeach()
install(FILES "${CMAKE_CURRENT_SOURCE_DIR}/../packaging/icons/icon.svg"
        DESTINATION share/icons/hicolor/scalable/apps RENAME rona.svg)

option(RONA_PRUEBAS_NATIVAS "Construir la prueba de integración del cliente nativo" ON)
if(RONA_PRUEBAS_NATIVAS)
  find_package(Qt6 6.8 QUIET COMPONENTS Test)
  if(Qt6Test_FOUND)
    enable_testing()
    qt_add_executable(prueba-integracion
      pruebas/integracion.cpp
      src/servidor.cpp
      src/servidor.h
      src/api.cpp
      src/api.h
      src/portadas.cpp
      src/portadas.h
      src/subtitulos.cpp
      src/subtitulos.h
    )
    target_include_directories(prueba-integracion PRIVATE src)
    target_compile_definitions(prueba-integracion PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-integracion PRIVATE Qt6::Test Qt6::Network Qt6::Quick)
    add_test(NAME integracion-nativa COMMAND prueba-integracion)

    qt_add_executable(prueba-reproductor
      pruebas/reproductor.cpp
      src/iconos.cpp
      src/iconos.h
    )
    target_include_directories(prueba-reproductor PRIVATE src)
    target_compile_definitions(prueba-reproductor PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-reproductor PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
      Qt6::Multimedia
      Qt6::Svg
    )
    add_test(NAME reproductor-nativo COMMAND prueba-reproductor)

    qt_add_executable(prueba-inicio
      pruebas/inicio.cpp
      src/iconos.cpp
      src/iconos.h
    )
    target_include_directories(prueba-inicio PRIVATE src)
    target_compile_definitions(prueba-inicio PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-inicio PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
      Qt6::Svg
    )
    add_test(NAME inicio-nativo COMMAND prueba-inicio)

    qt_add_executable(prueba-buscar
      pruebas/buscar.cpp
      src/iconos.cpp
      src/iconos.h
    )
    target_include_directories(prueba-buscar PRIVATE src)
    target_compile_definitions(prueba-buscar PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-buscar PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
      Qt6::Svg
    )
    add_test(NAME buscar-nativo COMMAND prueba-buscar)

    qt_add_executable(prueba-pantallas
      pruebas/pantallas.cpp
      src/iconos.cpp
      src/iconos.h
    )
    target_include_directories(prueba-pantallas PRIVATE src)
    target_compile_definitions(prueba-pantallas PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-pantallas PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
      Qt6::Svg
    )
    add_test(NAME pantallas-nativa COMMAND prueba-pantallas)

    qt_add_executable(prueba-escritorio
      pruebas/escritorio.cpp
      src/argumentos.cpp
      src/argumentos.h
      src/bandeja.cpp
      src/bandeja.h
      src/instancia.cpp
      src/instancia.h
    )
    target_include_directories(prueba-escritorio PRIVATE src)
    target_compile_definitions(prueba-escritorio PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    qt_add_resources(prueba-escritorio "iconos_escritorio"
      PREFIX "/"
      BASE "${CMAKE_CURRENT_SOURCE_DIR}/.."
      FILES ${RONA_ICONOS}
    )
    target_link_libraries(prueba-escritorio PRIVATE
      Qt6::Test
      Qt6::Gui
      Qt6::Network
      Qt6::Widgets
    )
    add_test(NAME escritorio-nativa COMMAND prueba-escritorio)

    qt_add_executable(prueba-api
      pruebas/api.cpp
      src/api.cpp
      src/api.h
      src/subtitulos.cpp
      src/subtitulos.h
    )
    target_include_directories(prueba-api PRIVATE src)
    target_link_libraries(prueba-api PRIVATE Qt6::Test Qt6::Network)
    add_test(NAME api-nativa COMMAND prueba-api)

    qt_add_executable(prueba-consumo
      pruebas/consumo.cpp
      src/consumo.cpp
      src/consumo.h
    )
    target_include_directories(prueba-consumo PRIVATE src)
    target_link_libraries(prueba-consumo PRIVATE Qt6::Test)
    add_test(NAME consumo-nativo COMMAND prueba-consumo)

    qt_add_executable(prueba-servidor
      pruebas/servidor.cpp
      src/servidor.cpp
      src/servidor.h
    )
    target_include_directories(prueba-servidor PRIVATE src)
    target_compile_definitions(prueba-servidor PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-servidor PRIVATE Qt6::Test Qt6::Network)
    add_test(NAME servidor-nativo COMMAND prueba-servidor)

    qt_add_executable(ayudante-padre
      pruebas/ayudante_padre.cpp
      src/servidor.cpp
      src/servidor.h
    )
    target_include_directories(ayudante-padre PRIVATE src)
    target_compile_definitions(ayudante-padre PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(ayudante-padre PRIVATE Qt6::Network)

    add_executable(bun-falso
      pruebas/bun_falso.cpp
    )
  endif()
endif()
