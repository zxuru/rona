#include <QApplication>
#include <QIcon>
#include <QImage>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQmlError>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QStringList>
#include <QTimer>

#include <cstdio>

#include "api.h"
#include "argumentos.h"
#include "bandeja.h"
#include "instancia.h"
#include "portadas.h"
#include "servidor.h"

int main(int argc, char **argv) {
    QApplication app(argc, argv);
    app.setApplicationName(QStringLiteral("RoNa"));
    app.setOrganizationName(QStringLiteral("RoNa"));
    app.setApplicationVersion(QStringLiteral(RONA_VERSION));
    // En Wayland el app_id es el nombre del .desktop instalado (`rona.desktop`).
    app.setDesktopFileName(QStringLiteral("rona"));
    app.setWindowIcon(QIcon(QStringLiteral(":/packaging/icons/icon-256.png")));

    // Controles básicos con la paleta propia: no dependen de WebView ni de un tema externo.
    QQuickStyle::setStyle(QStringLiteral("Basic"));

    const QString sinBandejaEntorno = qEnvironmentVariable("RONA_SIN_BANDEJA");
    const Argumentos args = leerArgumentos(
        app.arguments(),
        qEnvironmentVariableIsSet("RONA_SIN_BANDEJA") && sinBandejaEntorno != QLatin1String("0"));
    if (args.pedirAyuda) {
        std::fputs(ayudaArgumentos().toUtf8().constData(), stdout);
        return 0;
    }

    // Lo que se envía a una instancia ya abierta: la consulta o la ficha del
    // enlace local, y el enlace de arranque si lo hay (sólo se usa si esa
    // instancia aún no tiene servidor).
    QVariantMap carga;
    if (!args.consulta.isEmpty()) carga.insert(QStringLiteral("query"), args.consulta);
    if (!args.proveedor.isEmpty() && !args.referencia.isEmpty()) {
        carga.insert(QStringLiteral("provider"), args.proveedor);
        carga.insert(QStringLiteral("ref"), args.referencia);
    }
    if (!args.url.isEmpty()) carga.insert(QStringLiteral("url"), args.url);

    Instancia instancia;
    if (instancia.enviar(carga)) return 0;  // ya había una ventana: se le pasó el enlace

    QString errorSocket;
    if (!instancia.escuchar(&errorSocket)) {
        // Otra instancia pudo escuchar entre el intento de envío y el de escucha.
        if (instancia.enviar(carga)) return 0;
        std::fprintf(stderr, "No se pudo abrir la instancia local de RoNa: %s\n",
                     errorSocket.toUtf8().constData());
        return 1;
    }

    Servidor servidor;
    Api api;
    auto *portadas = new Portadas;
    Bandeja bandeja(args.sinBandeja);
    QApplication::setQuitOnLastWindowClosed(!bandeja.disponible());

    QQmlApplicationEngine motor;
    motor.addImageProvider(QStringLiteral("portada"), portadas);
    motor.rootContext()->setContextProperty(QStringLiteral("servidor"), &servidor);
    motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
    motor.rootContext()->setContextProperty(QStringLiteral("portadas"), portadas);
    motor.rootContext()->setContextProperty(QStringLiteral("bandeja"), &bandeja);
    motor.rootContext()->setContextProperty(QStringLiteral("enlaceArranque"), carga);
    motor.rootContext()->setContextProperty(QStringLiteral("versionAplicacion"),
                                            app.applicationVersion());
    // Recorridos de desarrollo: RONA_GUION=ficha|buscar|ajustes|descargas|reproducir.
    motor.rootContext()->setContextProperty(QStringLiteral("guion"), qEnvironmentVariable("RONA_GUION"));

    QObject::connect(&app, &QCoreApplication::aboutToQuit, &servidor, &Servidor::detener);
    QObject::connect(&instancia, &Instancia::enlaceRecibido, &app, [&](const QVariantMap &enlace) {
        if (enlace.contains(QStringLiteral("url"))
            && servidor.estado() == QLatin1String("error")) {
            servidor.iniciar(enlace.value(QStringLiteral("url")).toString());
        }
        if (motor.rootObjects().isEmpty()) return;
        bandeja.mostrar();
        QMetaObject::invokeMethod(motor.rootObjects().first(), "aplicarEnlace",
                                  Q_ARG(QVariant, QVariant(enlace)));
    });
    QObject::connect(&motor, &QQmlEngine::warnings, [](const QList<QQmlError> &errores) {
        for (const QQmlError &error : errores) {
            std::fprintf(stderr, "[qml] %s\n", error.toString().toUtf8().constData());
        }
    });
    QObject::connect(&motor, &QQmlApplicationEngine::objectCreationFailed, []() {
        std::fprintf(stderr, "[qml] no se pudo crear la ventana\n");
    });

    motor.load(QUrl(QStringLiteral("qrc:/qml/Main.qml")));
    if (motor.rootObjects().isEmpty()) return 1;
    bandeja.vincular(qobject_cast<QWindow *>(motor.rootObjects().first()));

    // Gancho de desarrollo: pide cerrar la ventana a los N ms para comprobar
    // desde una prueba real que cerrar sin bandeja termina la aplicación.
    const int cierreMs = qEnvironmentVariableIntValue("RONA_CIERRE_MS");
    if (cierreMs > 0) {
        QTimer::singleShot(cierreMs, &app, [&motor]() {
            if (motor.rootObjects().isEmpty()) return;
            if (auto *ventana = qobject_cast<QWindow *>(motor.rootObjects().first())) {
                ventana->close();
            }
        });
    }

    // Gancho de desarrollo para revisar la ventana sin depender de capturarla desde fuera.
    // RONA_CAPTURA=<ruta.png> guarda una imagen de la ventana tras RONA_CAPTURA_MS milisegundos.
    const QString captura = qEnvironmentVariable("RONA_CAPTURA");
    if (!captura.isEmpty()) {
        const int retraso = qEnvironmentVariableIntValue("RONA_CAPTURA_MS") > 0
                                ? qEnvironmentVariableIntValue("RONA_CAPTURA_MS")
                                : 6000;
        QTimer::singleShot(retraso, &app, [&motor, captura]() {
            auto *ventana = qobject_cast<QQuickWindow *>(motor.rootObjects().first());
            if (ventana == nullptr) return;
            const QImage imagen = ventana->grabWindow();
            imagen.save(captura);
        });
    }

    servidor.iniciar(args.url);

    return app.exec();
}
