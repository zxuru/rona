// Pruebas de los valores por defecto de bajo consumo en Linux: VAAPI en la
// gráfica integrada, sin codificadores por hardware y proveedor EGL limitado a
// Mesa. Se comprueba que se aplican cuando faltan y que se respeta cualquier
// valor explícito del usuario, incluido el vacío.

#include <QByteArray>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QStringList>
#include <QTest>

#ifdef Q_OS_LINUX
#include <cstdlib>
#endif

#include "consumo.h"

namespace {

const char *const kDecodificacion = "QT_FFMPEG_DECODING_HW_DEVICE_TYPES";
const char *const kCodificacion = "QT_FFMPEG_ENCODING_HW_DEVICE_TYPES";
const char *const kEglDir = "__EGL_VENDOR_LIBRARY_DIRS";
const char *const kEglFicheros = "__EGL_VENDOR_LIBRARY_FILENAMES";
const char *const kRonaEglMesa = "RONA_EGL_MESA";

#ifdef Q_OS_LINUX
class EntornoProtegido {
public:
    EntornoProtegido() {
        for (const char *nombre : {kDecodificacion, kCodificacion, kEglDir, kEglFicheros,
                                   kRonaEglMesa}) {
            m_nombres << nombre;
            m_habia << (::getenv(nombre) != nullptr);
            const QByteArray valor = qgetenv(nombre);
            m_valores << valor;
            ::unsetenv(nombre);
        }
    }
    ~EntornoProtegido() {
        for (int i = 0; i < m_nombres.size(); ++i) {
            const QByteArray nombre = m_nombres.at(i).toUtf8();
            if (m_habia.at(i)) ::setenv(nombre.constData(), m_valores.at(i).constData(), 1);
            else ::unsetenv(nombre.constData());
        }
    }
    EntornoProtegido(const EntornoProtegido &) = delete;
    EntornoProtegido &operator=(const EntornoProtegido &) = delete;

private:
    QStringList m_nombres;
    QList<bool> m_habia;
    QList<QByteArray> m_valores;
};

bool mesaEglEnSistema() {
    for (const char *directorio :
         {"/usr/lib", "/usr/lib64", "/lib", "/lib64", "/usr/lib/x86_64-linux-gnu",
          "/lib/x86_64-linux-gnu", "/usr/lib/aarch64-linux-gnu", "/lib/aarch64-linux-gnu"}) {
        if (QFileInfo::exists(QString::fromLatin1(directorio) + QStringLiteral("/libEGL_mesa.so.0")))
            return true;
    }
    return false;
}
#endif

}  // namespace

#ifdef Q_OS_LINUX
class ConsumoNativo : public QObject {
    Q_OBJECT

private slots:
    void porDefectoFijaVaapiSinCodificacionHardwareYMesa() {
        EntornoProtegido entorno;
        qunsetenv(kDecodificacion);
        qunsetenv(kCodificacion);
        qunsetenv(kEglDir);
        qunsetenv(kEglFicheros);
        qunsetenv(kRonaEglMesa);

        const Consumo::Resultado resultado = Consumo::aplicarAjustesBajoConsumo();

        QVERIFY(resultado.ffmpegDecodificacionFijada);
        QVERIFY(resultado.ffmpegCodificacionFijada);
        QCOMPARE(qgetenv(kDecodificacion), QByteArray("vaapi"));
        QCOMPARE(qgetenv(kCodificacion), QByteArray(","));
        QVERIFY(qEnvironmentVariableIsSet(kCodificacion));

        if (mesaEglEnSistema()) {
            QVERIFY(resultado.eglSoloMesaFijado);
            QVERIFY(resultado.directorioEgl.startsWith(QStringLiteral("/tmp/rona-egl-"))
                    || resultado.directorioEgl.contains(QStringLiteral("/rona-egl-")));
            QCOMPARE(qgetenv(kEglDir), QFile::encodeName(resultado.directorioEgl));
            const QStringList entradas =
                QDir(resultado.directorioEgl).entryList(QDir::Files | QDir::Hidden);
            QCOMPARE(entradas, QStringList{QStringLiteral("50_mesa.json")});
            QFile json(resultado.directorioEgl + QStringLiteral("/50_mesa.json"));
            QVERIFY(json.open(QIODevice::ReadOnly));
            const QByteArray contenido = json.readAll();
            QVERIFY(contenido.contains("\"ICD\""));
            QVERIFY(contenido.contains("libEGL_mesa.so.0"));
            QVERIFY(!contenido.toLower().contains("nvidia"));
        } else {
            QVERIFY(!resultado.eglSoloMesaFijado);
            QVERIFY(!qEnvironmentVariableIsSet(kEglDir));
        }
    }

    void respetaValoresExplicitosIncluidoVacio() {
        EntornoProtegido entorno;
        // Un valor distinto para la decodificación y una cadena vacía explícita
        // para la codificación: ambos deben quedar intactos.
        qputenv(kDecodificacion, QByteArrayLiteral("cuda"));
        QVERIFY(::setenv(kCodificacion, "", 1) == 0);
        QVERIFY(qEnvironmentVariableIsSet(kCodificacion));
        qputenv(kEglDir, QByteArrayLiteral("/tmp/proveedores-egl-del-usuario"));

        const Consumo::Resultado resultado = Consumo::aplicarAjustesBajoConsumo();

        QVERIFY(!resultado.ffmpegDecodificacionFijada);
        QVERIFY(!resultado.ffmpegCodificacionFijada);
        QVERIFY(!resultado.eglSoloMesaFijado);
        QCOMPARE(qgetenv(kDecodificacion), QByteArray("cuda"));
        QVERIFY(qEnvironmentVariableIsSet(kCodificacion));
        QCOMPARE(qgetenv(kCodificacion), QByteArray(""));
        QCOMPARE(qgetenv(kEglDir), QByteArray("/tmp/proveedores-egl-del-usuario"));
    }

    void respetaListaExplicitaDeFicherosEgl() {
        EntornoProtegido entorno;
        qputenv(kEglFicheros, QByteArrayLiteral("/tmp/50_mesa.json"));
        const Consumo::Resultado resultado = Consumo::aplicarAjustesBajoConsumo();
        QVERIFY(!resultado.eglSoloMesaFijado);
        QVERIFY(!qEnvironmentVariableIsSet(kEglDir));
        QCOMPARE(qgetenv(kEglFicheros), QByteArray("/tmp/50_mesa.json"));
    }

    void permiteDesactivarEglMesaConRonaEglMesaCero() {
        EntornoProtegido entorno;
        qputenv(kRonaEglMesa, QByteArrayLiteral("0"));
        const Consumo::Resultado resultado = Consumo::aplicarAjustesBajoConsumo();
        QVERIFY(resultado.ffmpegDecodificacionFijada);
        QVERIFY(!resultado.eglSoloMesaFijado);
        QVERIFY(!qEnvironmentVariableIsSet(kEglDir));
    }

    void directorioEglSeReutilizaYCorrigeJsonInvalido() {
        EntornoProtegido entorno;
        const Consumo::Resultado primero = Consumo::aplicarAjustesBajoConsumo();
        if (!primero.eglSoloMesaFijado) QSKIP("Mesa EGL no está instalado en este sistema");
        const QString rutaJson = primero.directorioEgl + QStringLiteral("/50_mesa.json");
        {
            QFile json(rutaJson);
            QVERIFY(json.open(QIODevice::WriteOnly | QIODevice::Truncate));
            json.write("{\"ICD\":{\"library_path\":\"otra.so\"}}");
        }
        {
            QFile json(rutaJson);
            QVERIFY(json.open(QIODevice::WriteOnly));
            json.close();
        }
        qunsetenv("__EGL_VENDOR_LIBRARY_DIRS");
        const Consumo::Resultado segundo = Consumo::aplicarAjustesBajoConsumo();
        QVERIFY(segundo.eglSoloMesaFijado);
        QCOMPARE(segundo.directorioEgl, primero.directorioEgl);
        QFile json(rutaJson);
        QVERIFY(json.open(QIODevice::ReadOnly));
        QVERIFY(json.readAll().contains("libEGL_mesa.so.0"));
    }
};
#else
class ConsumoNativo : public QObject {
    Q_OBJECT

private slots:
    void enWindowsNoTocaElEntornoDeVideo() {
        // Los ajustes de VAAPI/EGL son de Linux. En Windows Qt Multimedia usa
        // su backend de Windows y no debe heredar variables de FFmpeg/EGL.
        qunsetenv(kDecodificacion);
        qunsetenv(kCodificacion);
        qunsetenv(kEglDir);
        qunsetenv(kEglFicheros);
        qunsetenv(kRonaEglMesa);

        const Consumo::Resultado resultado = Consumo::aplicarAjustesBajoConsumo();

        QVERIFY(!resultado.ffmpegDecodificacionFijada);
        QVERIFY(!resultado.ffmpegCodificacionFijada);
        QVERIFY(!resultado.eglSoloMesaFijado);
        QVERIFY(resultado.directorioEgl.isEmpty());
        QVERIFY(!qEnvironmentVariableIsSet(kDecodificacion));
        QVERIFY(!qEnvironmentVariableIsSet(kCodificacion));
        QVERIFY(!qEnvironmentVariableIsSet(kEglDir));
    }
};
#endif

QTEST_GUILESS_MAIN(ConsumoNativo)
#include "consumo.moc"
