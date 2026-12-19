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

#ifdef Q_OS_UNIX
#include <csignal>
#include <signal.h>
#endif

#ifdef Q_OS_WIN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <shobjidl.h>
#endif

#include "api.h"
#include "argumentos.h"
#include "bandeja.h"
#include "consumo.h"
#include "iconos.h"
#include "instancia.h"
#include "portadas.h"
#include "servidor.h"

int main(int argc, char **argv) {
    // Antes de QApplication y de cualquier objeto de Qt Multimedia: en Linux
    // fija VAAPI en la gráfica integrada y evita que FFmpeg sondee VDPAU/CUDA
    // (que despertaría la GPU dedicada en equipos híbridos). Respeta lo que el
    // usuario haya definido en esas variables.
    Consumo::aplicarAjustesBajoConsumo();

#ifdef Q_OS_WIN
    // Identidad propia para que la barra de tareas y las notificaciones traten a
    // RoNa como aplicación independiente y no la agrupen con el lanzador.
    ::SetCurrentProcessExplicitAppUserModelID(L"RoNa.Native.Desktop");
#endif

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
    motor.addImageProvider(QStringLiteral("icono"), new IconoProvider);
    motor.rootContext()->setContextProperty(QStringLiteral("servidor"), &servidor);
    motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
    motor.rootContext()->setContextProperty(QStringLiteral("portadas"), portadas);
    motor.rootContext()->setContextProperty(QStringLiteral("bandeja"), &bandeja);
    motor.rootContext()->setContextProperty(QStringLiteral("enlaceArranque"), carga);
    motor.rootContext()->setContextProperty(QStringLiteral("versionAplicacion"),
                                            app.applicationVersion());
    // Recorridos de desarrollo: RONA_GUION=ficha|buscar|ajustes|descargas|reproducir.
    motor.rootContext()->setContextProperty(QStringLiteral("guion"), qEnvironmentVariable("RONA_GUION"));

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

    // Cierre ordenado único: primero se para el reproductor y se guarda la última
    // posición (esperando a que el PATCH local termine), después se detiene el
    // servidor hijo y sólo entonces se sale. Así ninguna ruta deja audio ni
    // procesos vivos.
    QObject *raiz = motor.rootObjects().first();
    bool limpiezaHecha = false;
    bool cierreSolicitado = false;
    auto limpiarAplicacion = [&]() {
        if (limpiezaHecha) return;
        limpiezaHecha = true;
        if (raiz != nullptr) {
            QMetaObject::invokeMethod(raiz, "prepararSalida", Qt::DirectConnection);
        }
        api.esperarWatchPendiente(1000);
        servidor.detener();
    };
    auto solicitarCierre = [&](int codigo) {
        if (cierreSolicitado) return;
        cierreSolicitado = true;
        limpiarAplicacion();
        QCoreApplication::exit(codigo);
    };
    QObject::connect(&app, &QCoreApplication::aboutToQuit, &app, [&]() { limpiarAplicacion(); });
    QObject::connect(&bandeja, &Bandeja::salidaSolicitada, &app, [&]() { solicitarCierre(0); });
    QObject::connect(&app, &QGuiApplication::lastWindowClosed, &app, [&]() {
        if (!bandeja.disponible()) solicitarCierre(0);
    });

#ifdef Q_OS_UNIX
    // SIGTERM/SIGINT también pasan por el cierre ordenado. El manejador sólo
    // deja una bandera; el bucle principal la recoge y limpia con calma.
    static volatile sig_atomic_t senalRecibida = 0;
    struct sigaction accion {};
    accion.sa_handler = [](int signo) { senalRecibida = signo; };
    sigemptyset(&accion.sa_mask);
    accion.sa_flags = 0;
    ::sigaction(SIGTERM, &accion, nullptr);
    ::sigaction(SIGINT, &accion, nullptr);
    QTimer sondeoDeSenales;
    QObject::connect(&sondeoDeSenales, &QTimer::timeout, &app, [&]() {
        if (senalRecibida == 0) return;
        const int signo = senalRecibida;
        senalRecibida = 0;
        solicitarCierre(128 + signo);
    });
    sondeoDeSenales.start(50);
#endif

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

    // Gancho de desarrollo: pulsa «Salir» de la bandeja a los N ms.
    const int salirMs = qEnvironmentVariableIntValue("RONA_SALIR_MS");
    if (salirMs > 0) {
        QTimer::singleShot(salirMs, &app, [&bandeja]() { bandeja.salir(); });
    }

    servidor.iniciar(args.url);

    return app.exec();
}
