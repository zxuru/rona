#pragma once

#include <QString>

// Valores por defecto de bajo consumo en Linux. Deben aplicarse en `main()`
// antes de construir `QApplication` y de crear cualquier objeto de Qt
// Multimedia: el backend FFmpeg lee estas variables al inicializarse y glvnd
// lee el directorio de proveedores EGL al cargar la primera pantalla.
namespace Consumo {

struct Resultado {
    // Se fijó QT_FFMPEG_DECODING_HW_DEVICE_TYPES=vaapi (la variable no venía del usuario).
    bool ffmpegDecodificacionFijada = false;
    // Se fijó QT_FFMPEG_ENCODING_HW_DEVICE_TYPES=, (coma: sin codificadores por hardware).
    bool ffmpegCodificacionFijada = false;
    // Se restringió glvnd a Mesa con un 50_mesa.json propio.
    bool eglSoloMesaFijado = false;
    // Directorio temporal con el 50_mesa.json cuando eglSoloMesaFijado es true.
    QString directorioEgl;
};

// Sólo hace algo en Linux. Respeta cualquier variable que el usuario ya haya
// definido, aunque sea con valor vacío. En el resto de sistemas devuelve un
// resultado vacío sin tocar el entorno.
Resultado aplicarAjustesBajoConsumo();

}  // namespace Consumo
