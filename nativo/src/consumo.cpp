#include "consumo.h"

#include <QByteArray>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QSaveFile>
#include <QStringList>
#include <QtGlobal>

#ifdef Q_OS_LINUX
#include <unistd.h>

#include <utility>
#endif

namespace Consumo {

#ifdef Q_OS_LINUX
namespace {

// Busca libEGL_mesa.so.0 sin cargarla: así no se inicializa nada de EGL antes
// de QApplication y sólo restringimos glvnd cuando Mesa está realmente
// disponible. Si no aparece, se deja el comportamiento normal de glvnd.
bool mesaEglDisponible() {
    QStringList directorios;
    const QString rutaLd = qEnvironmentVariable("LD_LIBRARY_PATH");
    if (!rutaLd.isEmpty()) directorios << rutaLd.split(QLatin1Char(':'), Qt::SkipEmptyParts);
    directorios << QStringLiteral("/usr/lib") << QStringLiteral("/usr/lib64")
                << QStringLiteral("/lib") << QStringLiteral("/lib64")
                << QStringLiteral("/usr/lib/x86_64-linux-gnu")
                << QStringLiteral("/lib/x86_64-linux-gnu")
                << QStringLiteral("/usr/lib/aarch64-linux-gnu")
                << QStringLiteral("/lib/aarch64-linux-gnu");
    for (const QString &directorio : std::as_const(directorios)) {
        if (QFileInfo::exists(directorio + QStringLiteral("/libEGL_mesa.so.0"))) return true;
    }
    return false;
}

// Crea (o reutiliza) un directorio propiedad del usuario con un único
// proveedor EGL de Mesa. glvnd sustituye su lista de directorios por
// __EGL_VENDOR_LIBRARY_DIRS, de modo que deja de abrir 10_nvidia.json.
QString prepararDirectorioEglMesa() {
    QString base = qEnvironmentVariable("XDG_RUNTIME_DIR");
    const QFileInfo infoBase(base);
    if (base.isEmpty() || !infoBase.isDir() || !infoBase.isWritable()) base = QDir::tempPath();

    const QString directorio =
        base + QStringLiteral("/rona-egl-") + QString::number(static_cast<qulonglong>(::getuid()));
    const QFileInfo info(directorio);
    if (info.exists()
        && (info.isSymLink() || !info.isDir() || info.ownerId() != static_cast<uint>(::getuid()))) {
        return {};
    }
    if (!QDir().mkpath(directorio)) return {};
    QFile::setPermissions(directorio,
                          QFileDevice::ReadOwner | QFileDevice::WriteOwner
                              | QFileDevice::ExeOwner);

    static const QByteArray jsonMesa = QByteArrayLiteral(
        "{\n"
        "    \"file_format_version\" : \"1.0.0\",\n"
        "    \"ICD\" : {\n"
        "        \"library_path\" : \"libEGL_mesa.so.0\"\n"
        "    }\n"
        "}\n");
    const QString ruta = directorio + QStringLiteral("/50_mesa.json");
    QFile existente(ruta);
    bool hayQueEscribir = true;
    if (existente.open(QIODevice::ReadOnly)) {
        hayQueEscribir = existente.readAll() != jsonMesa;
        existente.close();
    }
    if (hayQueEscribir) {
        QSaveFile salida(ruta);
        salida.setDirectWriteFallback(true);
        if (!salida.open(QIODevice::WriteOnly)) return {};
        if (salida.write(jsonMesa) != jsonMesa.size()) {
            salida.cancelWriting();
            return {};
        }
        if (!salida.commit()) return {};
    }
    return directorio;
}

}  // namespace
#endif

Resultado aplicarAjustesBajoConsumo() {
    Resultado resultado;
#ifdef Q_OS_LINUX
    // Qt Multimedia sondea por defecto todos los aceleradores de vídeo
    // disponibles (VAAPI, VDPAU, CUDA...). En equipos híbridos Intel + NVIDIA
    // ese sondeo carga libvdpau_nvidia y abre /dev/nvidia*, despertando la GPU
    // dedicada aunque la interfaz se dibuje en la integrada. Limitar la
    // decodificación a VAAPI (Intel/AMD) y dejar sin codificadores hardware
    // mantiene la reproducción en la iGPU y, si no hay VAAPI, FFmpeg cae a CPU.
    if (!qEnvironmentVariableIsSet("QT_FFMPEG_DECODING_HW_DEVICE_TYPES")) {
        qputenv("QT_FFMPEG_DECODING_HW_DEVICE_TYPES", QByteArrayLiteral("vaapi"));
        resultado.ffmpegDecodificacionFijada = true;
    }
    if (!qEnvironmentVariableIsSet("QT_FFMPEG_ENCODING_HW_DEVICE_TYPES")) {
        qputenv("QT_FFMPEG_ENCODING_HW_DEVICE_TYPES", QByteArrayLiteral(","));
        resultado.ffmpegCodificacionFijada = true;
    }

    // glvnd elige proveedor EGL entre 50_mesa.json y 10_nvidia.json. Cargar el
    // de NVIDIA mapea sus bibliotecas aunque el render acabe en Mesa. Si el
    // usuario ya fijó los proveedores EGL o desactiva esta restricción con
    // RONA_EGL_MESA=0, se respeta tal cual.
    const bool eglFijadoPorUsuario = qEnvironmentVariableIsSet("__EGL_VENDOR_LIBRARY_DIRS")
                                     || qEnvironmentVariableIsSet("__EGL_VENDOR_LIBRARY_FILENAMES");
    const bool mesaDesactivado = qEnvironmentVariable("RONA_EGL_MESA") == QLatin1String("0");
    if (!eglFijadoPorUsuario && !mesaDesactivado && mesaEglDisponible()) {
        const QString directorio = prepararDirectorioEglMesa();
        if (!directorio.isEmpty()) {
            qputenv("__EGL_VENDOR_LIBRARY_DIRS", QFile::encodeName(directorio));
            resultado.eglSoloMesaFijado = true;
            resultado.directorioEgl = directorio;
        }
    }
#endif
    return resultado;
}

}  // namespace Consumo
