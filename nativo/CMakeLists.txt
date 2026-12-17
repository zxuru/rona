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

find_package(Qt6 6.8 REQUIRED COMPONENTS Quick QuickControls2 Multimedia Network)

qt_standard_project_setup(REQUIRES 6.8)

qt_add_executable(rona-nativa
  src/main.cpp
  src/servidor.cpp
  src/servidor.h
  src/api.cpp
  src/api.h
  src/portadas.cpp
  src/portadas.h
  src/subtitulos.cpp
  src/subtitulos.h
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
    qml/componentes/Pieza.qml
    qml/componentes/Fila.qml
    qml/paginas/Inicio.qml
    qml/paginas/Buscar.qml
    qml/paginas/Ficha.qml
    qml/paginas/Reproductor.qml
    qml/paginas/Ajustes.qml
    qml/paginas/Descargas.qml
)

target_link_libraries(rona-nativa PRIVATE
  Qt6::Quick
  Qt6::QuickControls2
  Qt6::Multimedia
  Qt6::Network
)

install(TARGETS rona-nativa RUNTIME DESTINATION bin)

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
    )
    target_compile_definitions(prueba-reproductor PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-reproductor PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
    )
    add_test(NAME reproductor-nativo COMMAND prueba-reproductor)

    qt_add_executable(prueba-buscar
      pruebas/buscar.cpp
    )
    target_compile_definitions(prueba-buscar PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-buscar PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
    )
    add_test(NAME buscar-nativo COMMAND prueba-buscar)

    qt_add_executable(prueba-pantallas
      pruebas/pantallas.cpp
    )
    target_compile_definitions(prueba-pantallas PRIVATE
      RONA_RAIZ="${CMAKE_CURRENT_SOURCE_DIR}/.."
    )
    target_link_libraries(prueba-pantallas PRIVATE
      Qt6::Test
      Qt6::Quick
      Qt6::QuickControls2
    )
    add_test(NAME pantallas-nativa COMMAND prueba-pantallas)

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
