#include <QGuiApplication>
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
#include "portadas.h"
#include "servidor.h"

int main(int argc, char **argv) {
    QGuiApplication app(argc, argv);
    app.setApplicationName(QStringLiteral("RoNa"));
    app.setOrganizationName(QStringLiteral("RoNa"));
    app.setApplicationVersion(QStringLiteral(RONA_VERSION));

    // Controles básicos con la paleta propia: no dependen de WebView ni de un tema externo.
    QQuickStyle::setStyle(QStringLiteral("Basic"));

    QString urlExterna;
    const QStringList argumentos = app.arguments();
    for (int i = 1; i < argumentos.size(); i++) {
        if (argumentos.at(i) == QLatin1String("--url") && i + 1 < argumentos.size()) {
            urlExterna = argumentos.at(i + 1);
            break;
        }
    }

    Servidor servidor;
    Api api;
    auto *portadas = new Portadas;

    QQmlApplicationEngine motor;
    motor.addImageProvider(QStringLiteral("portada"), portadas);
    motor.rootContext()->setContextProperty(QStringLiteral("servidor"), &servidor);
    motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
    motor.rootContext()->setContextProperty(QStringLiteral("portadas"), portadas);
    motor.rootContext()->setContextProperty(QStringLiteral("versionAplicacion"),
                                            app.applicationVersion());
    // Recorridos de desarrollo: RONA_GUION=ficha|buscar|ajustes|reproducir.
    motor.rootContext()->setContextProperty(QStringLiteral("guion"), qEnvironmentVariable("RONA_GUION"));

    QObject::connect(&app, &QCoreApplication::aboutToQuit, &servidor, &Servidor::detener);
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

    servidor.iniciar(urlExterna);

    return app.exec();
}
