// Pruebas de la integración de escritorio: argumentos (`--query`, enlaces
// `rona://` y `--url`), instancia única por socket local, bandeja con y sin
// icono y cierre real de la ventana con y sin bandeja.

#include <QApplication>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QProcess>
#include <QProcessEnvironment>
#include <QSignalSpy>
#include <QSystemTrayIcon>
#include <QTest>
#include <QTimer>
#include <QWindow>

#include <thread>

#include "argumentos.h"
#include "bandeja.h"
#include "instancia.h"
#include "procesos.h"

namespace {

class EntornoSocket {
public:
    explicit EntornoSocket(const QString &ruta) {
        m_previo = qgetenv("RONA_SOCKET");
        m_habia = qEnvironmentVariableIsSet("RONA_SOCKET");
        qputenv("RONA_SOCKET", ruta.toUtf8());
    }
    ~EntornoSocket() {
        if (m_habia) qputenv("RONA_SOCKET", m_previo);
        else qunsetenv("RONA_SOCKET");
    }

private:
    QByteArray m_previo;
    bool m_habia = false;
};

QString binarioAplicacion() {
    return QCoreApplication::applicationDirPath() + QStringLiteral("/rona-nativa")
           + PruebasProceso::sufijoEjecutable();
}

QProcessEnvironment entornoAplicacion() {
    QProcessEnvironment ambiente = QProcessEnvironment::systemEnvironment();
    ambiente.insert(QStringLiteral("QT_QPA_PLATFORM"), QStringLiteral("offscreen"));
    ambiente.insert(QStringLiteral("RONA_ANILIST_OFFLINE"), QStringLiteral("1"));
    ambiente.insert(QStringLiteral("RONA_ANISKIP_OFFLINE"), QStringLiteral("1"));
    return ambiente;
}


QList<qint64> hijosDe(qint64 pid) {
    return PruebasProceso::hijosDe(pid);
}

bool procesoVivo(qint64 pid) {
    return PruebasProceso::vivo(pid);
}

// En Windows QLocalServer acepta conexiones desde el bucle de eventos. El
// envío bloqueante se hace en otro hilo mientras este procesa los eventos,
// igual que ocurre entre dos procesos reales.
bool enviarConEventos(Instancia &instancia, const QVariantMap &enlace) {
    bool correcto = false;
    bool terminado = false;
    std::thread emisor([&]() {
        correcto = instancia.enviar(enlace, 3000);
        terminado = true;
    });
    QElapsedTimer reloj;
    reloj.start();
    while (!terminado && reloj.elapsed() < 6000) QTest::qWait(10);
    emisor.join();
    return terminado && correcto;
}

QList<qint64> esperarHijosDe(QProcess &proceso, int ms) {
    QElapsedTimer reloj;
    reloj.start();
    QList<qint64> hijos;
    while (reloj.elapsed() < ms && proceso.state() == QProcess::Running) {
        hijos = hijosDe(proceso.processId());
        if (!hijos.isEmpty()) return hijos;
        QTest::qWait(30);
    }
    return hijos;
}

bool esperarSinProcesos(const QList<qint64> &pids, int ms) {
    QElapsedTimer reloj;
    reloj.start();
    while (reloj.elapsed() < ms) {
        bool quedaAlguno = false;
        for (qint64 pid : pids) {
            if (procesoVivo(pid)) quedaAlguno = true;
        }
        if (!quedaAlguno) return true;
        QTest::qWait(40);
    }
    for (qint64 pid : pids) {
        if (procesoVivo(pid)) return false;
    }
    return true;
}

}  // namespace

class EscritorioNativo : public QObject {
    Q_OBJECT

private slots:
    void argumentosLeenConsultaYEnlacesLocales() {
        const Argumentos consulta = leerArgumentos({QStringLiteral("rona-nativa"),
                                                    QStringLiteral("--query"),
                                                    QStringLiteral("  aurora  ")});
        QCOMPARE(consulta.consulta, QStringLiteral("aurora"));
        QVERIFY(consulta.hayEnlace());
        QVERIFY(!consulta.sinBandeja);

        const Argumentos igual = leerArgumentos({QStringLiteral("rona-nativa"),
                                                 QStringLiteral("--query=neon")});
        QCOMPARE(igual.consulta, QStringLiteral("neon"));

        const Argumentos enlaceBuscar = leerArgumentos(
            {QStringLiteral("rona-nativa"),
             QStringLiteral("rona://buscar?q=Kimetsu%20no%20Yaiba")});
        QCOMPARE(enlaceBuscar.consulta, QStringLiteral("Kimetsu no Yaiba"));

        const Argumentos enlaceFicha = leerArgumentos(
            {QStringLiteral("rona-nativa"),
             QStringLiteral("rona://ficha?proveedor=fixture&ref=aurora%2Dnocturna")});
        QCOMPARE(enlaceFicha.proveedor, QStringLiteral("fixture"));
        QCOMPARE(enlaceFicha.referencia, QStringLiteral("aurora-nocturna"));
        QVERIFY(enlaceFicha.hayEnlace());

        const Argumentos enlaceVer = leerArgumentos(
            {QStringLiteral("rona-nativa"),
             QStringLiteral("rona:ver?proveedor=prueba&ref=titulo-prueba")});
        QCOMPARE(enlaceVer.proveedor, QStringLiteral("prueba"));
        QCOMPARE(enlaceVer.referencia, QStringLiteral("titulo-prueba"));

        const Argumentos enlaceIncompleto = leerArgumentos(
            {QStringLiteral("rona-nativa"), QStringLiteral("rona://ficha?proveedor=fixture")});
        QVERIFY(!enlaceIncompleto.hayEnlace());

        const Argumentos url = leerArgumentos(
            {QStringLiteral("rona-nativa"), QStringLiteral("--url"),
             QStringLiteral("http://127.0.0.1:7717/?boot=abc")});
        QCOMPARE(url.url, QStringLiteral("http://127.0.0.1:7717/?boot=abc"));

        const Argumentos urlMala = leerArgumentos(
            {QStringLiteral("rona-nativa"), QStringLiteral("--url"),
             QStringLiteral("file:///etc/passwd")});
        QVERIFY(urlMala.url.isEmpty());

        const Argumentos ayuda = leerArgumentos(
            {QStringLiteral("rona-nativa"), QStringLiteral("--ayuda")});
        QVERIFY(ayuda.pedirAyuda);
        QVERIFY(ayudaArgumentos().contains(QStringLiteral("--query")));

        const Argumentos sinBandeja = leerArgumentos({QStringLiteral("rona-nativa")}, true);
        QVERIFY(sinBandeja.sinBandeja);
    }

    void segundaInstanciaReenviaElEnlace() {
        DirectorioTemporal dir;
        QVERIFY2(dir.isValid(), qPrintable(dir.errorString() + QStringLiteral(" (temp: ")
                                             + QDir::tempPath() + QStringLiteral(")")));
        EntornoSocket entorno(dir.filePath(QStringLiteral("una.sock")));

        Instancia primera;
        QString error;
        QVERIFY2(primera.escuchar(&error), qPrintable(error));
#ifndef Q_OS_WIN
        // En Windows el canal es un named pipe y no deja un archivo que mirar.
        QVERIFY(QFileInfo::exists(primera.rutaSocket()));
#endif

        QSignalSpy espia(&primera, &Instancia::enlaceRecibido);
        Instancia segunda;
        QVERIFY(enviarConEventos(segunda, QVariantMap{
            {QStringLiteral("query"), QStringLiteral("aurora")}}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 1, 3000);
        const QVariantMap enlace = espia.first().first().toMap();
        QCOMPARE(enlace.value(QStringLiteral("query")).toString(), QStringLiteral("aurora"));

        // Un segundo lanzamiento sin enlace sólo pide enseñar la ventana.
        QVERIFY(enviarConEventos(segunda, {}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 2, 3000);
        QVERIFY(espia.at(1).first().toMap().value(QStringLiteral("show")).toBool());

        // Ficha codificada como la manda el .desktop.
        QVERIFY(enviarConEventos(
            segunda, QVariantMap{{QStringLiteral("provider"), QStringLiteral("fixture")},
                                 {QStringLiteral("ref"), QStringLiteral("aurora-nocturna")}}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 3, 3000);
        QCOMPARE(espia.at(2).first().toMap().value(QStringLiteral("provider")).toString(),
                 QStringLiteral("fixture"));
    }

    void socketHuerfanoSeReemplaza() {
        DirectorioTemporal dir;
        QVERIFY(dir.isValid());
        const QString ruta = dir.filePath(QStringLiteral("huerfano.sock"));
        QFile archivo(ruta);
        QVERIFY(archivo.open(QIODevice::WriteOnly));
        archivo.write("resto de un cierre abrupto");
        archivo.close();
        QVERIFY(QFileInfo::exists(ruta));

        EntornoSocket entorno(ruta);
        Instancia instancia;
        QVERIFY(!instancia.enviar(QVariantMap{{QStringLiteral("query"), QStringLiteral("no")}}));
        QString error;
        QVERIFY2(instancia.escuchar(&error), qPrintable(error));
        QSignalSpy espia(&instancia, &Instancia::enlaceRecibido);
        Instancia otra;
        QVERIFY(enviarConEventos(otra, QVariantMap{{QStringLiteral("query"), QStringLiteral("si")}}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 1, 3000);
        QCOMPARE(espia.first().first().toMap().value(QStringLiteral("query")).toString(),
                 QStringLiteral("si"));
    }

    void bandejaDeshabilitadaNoSeCreaYSigueControlandoLaVentana() {
        Bandeja deshabilitada(true);
        QVERIFY(!deshabilitada.disponible());

        // `Bandeja` sin deshabilitar decide con lo que anuncia Qt; bajo offscreen
        // Qt dice que sí y el icono tiene que construirse con el PNG incrustado.
        Bandeja normal;
        QCOMPARE(normal.disponible(), QSystemTrayIcon::isSystemTrayAvailable());
        // El aviso de «sigue en segundo plano» sale una sola vez por ejecución.
        if (normal.disponible()) {
            QSignalSpy aviso(&normal, &Bandeja::avisoCambiado);
            normal.avisarOculto(QStringLiteral("RoNa sigue en segundo plano"));
            QCOMPARE(aviso.count(), 1);
            QVERIFY(normal.avisoMostrado());
            normal.avisarOculto(QStringLiteral("otra vez"));
            QCOMPARE(aviso.count(), 1);
        }
        Bandeja sinBandeja(true);
        sinBandeja.avisarOculto(QStringLiteral("no debe salir"));
        QVERIFY(!sinBandeja.avisoMostrado());

        QWindow ventana;
        ventana.resize(320, 200);
        ventana.show();
        QVERIFY(QTest::qWaitForWindowExposed(&ventana));
        deshabilitada.vincular(&ventana);
        deshabilitada.mostrar();
        QVERIFY(ventana.isVisible());
        deshabilitada.alternar();
        QVERIFY(!ventana.isVisible());
        deshabilitada.alternar();
        QVERIFY(ventana.isVisible());
        deshabilitada.ocultar();
        QVERIFY(!ventana.isVisible());
    }

    void cerrarVentanaSinBandejaTerminaElProceso() {
        // Proceso hijo real: con `--sin-bandeja`, `quitOnLastWindowClosed` queda
        // activo y cerrar la última ventana termina el bucle y sale con 0.
        QProcess hijo;
        QProcessEnvironment ambiente = QProcessEnvironment::systemEnvironment();
        ambiente.insert(QStringLiteral("QT_QPA_PLATFORM"), QStringLiteral("offscreen"));
        ambiente.insert(QStringLiteral("RONA_SIN_BANDEJA"), QStringLiteral("1"));
        hijo.setProcessEnvironment(ambiente);
        QVERIFY2(PruebasProceso::iniciarConReintento(
                     hijo, QCoreApplication::applicationFilePath(),
                     {QStringLiteral("--hijo-cierre")}),
                 qPrintable(hijo.errorString()));
        QVERIFY2(hijo.waitForFinished(5000), "el cierre de la ventana sin bandeja no terminó el proceso");
        QCOMPARE(hijo.exitStatus(), QProcess::NormalExit);
        QCOMPARE(hijo.exitCode(), 0);
    }

    void ventanaRealCierraSinBandejaYSale() {
        // Aplicación completa: arranca el servidor Bun real con los proveedores
        // de prueba, carga Main.qml, pide cerrar la ventana y debe salir con 0
        // sin dejar vivo al servidor hijo.
        if (!QFileInfo::exists(binarioAplicacion())) QSKIP("falta rona-nativa compilada");
        DirectorioTemporal dir;
        QVERIFY(dir.isValid());
        QProcess app;
        QProcessEnvironment ambiente = entornoAplicacion();
        ambiente.insert(QStringLiteral("RONA_SIN_BANDEJA"), QStringLiteral("1"));
        ambiente.insert(QStringLiteral("RONA_SOCKET"), dir.filePath(QStringLiteral("cierre.sock")));
        ambiente.insert(QStringLiteral("RONA_CIERRE_MS"), QStringLiteral("2200"));
        app.setProcessEnvironment(ambiente);
        app.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        QVERIFY2(PruebasProceso::iniciarConReintento(app, binarioAplicacion()),
                 qPrintable(app.errorString()));
        const QList<qint64> hijos = esperarHijosDe(app, 5000);
        QVERIFY2(!hijos.isEmpty(), "no se vio el servidor hijo mientras la ventana estaba abierta");
        QVERIFY2(app.waitForFinished(15000),
                 qPrintable(QStringLiteral("la ventana no terminó al cerrarse sin bandeja; salida: ")
                            + QString::fromUtf8(app.readAllStandardError())));
        QCOMPARE(app.exitStatus(), QProcess::NormalExit);
        QCOMPARE(app.exitCode(), 0);
        QVERIFY2(esperarSinProcesos(hijos, 5000),
                 "quedó vivo el servidor hijo después de cerrar sin bandeja");
    }

    void salirDesdeBandejaTrasOcultarTerminaSinHijos() {
        // Con bandeja, la X oculta la ventana y la aplicación sigue viva; luego
        // «Salir» (el mismo método que la acción del menú) debe terminar el
        // cliente, el servidor Bun y cualquier hijo sin dejar restos.
        if (!QFileInfo::exists(binarioAplicacion())) QSKIP("falta rona-nativa compilada");
        // En un runner sin escritorio ni anfitrión de bandeja (por ejemplo
        // GitHub Actions con QT_QPA_PLATFORM=offscreen), QSystemTrayIcon no
        // está disponible y cerrar la ventana termina la app: no hay nada que
        // probar aquí; se omite en vez de fallar.
        if (!QSystemTrayIcon::isSystemTrayAvailable())
            QSKIP("no hay bandeja disponible en este entorno");
        DirectorioTemporal dir;
        QVERIFY(dir.isValid());
        QProcess app;
        QProcessEnvironment ambiente = entornoAplicacion();
        ambiente.remove(QStringLiteral("RONA_SIN_BANDEJA"));
        ambiente.insert(QStringLiteral("RONA_SOCKET"), dir.filePath(QStringLiteral("bandeja.sock")));
        ambiente.insert(QStringLiteral("RONA_CIERRE_MS"), QStringLiteral("1000"));
        ambiente.insert(QStringLiteral("RONA_SALIR_MS"), QStringLiteral("3000"));
        app.setProcessEnvironment(ambiente);
        app.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        QVERIFY2(PruebasProceso::iniciarConReintento(app, binarioAplicacion()),
                 qPrintable(app.errorString()));
        const QList<qint64> hijos = esperarHijosDe(app, 5000);
        QVERIFY2(!hijos.isEmpty(), "no se vio el servidor hijo con la bandeja activa");

        // La X ya ocultó la ventana (1000 ms) pero todavía no se pidió Salir.
        QTest::qWait(1500);
        QVERIFY2(app.state() == QProcess::Running,
                 "con bandeja, cerrar la ventana debe ocultarla y mantener el proceso hasta Salir");
        QVERIFY2(app.waitForFinished(12000),
                 qPrintable(QStringLiteral("«Salir» de la bandeja no terminó la aplicación; salida: ")
                            + QString::fromUtf8(app.readAllStandardError())));
        QCOMPARE(app.exitStatus(), QProcess::NormalExit);
        QCOMPARE(app.exitCode(), 0);
        QVERIFY2(esperarSinProcesos(hijos, 5000),
                 "quedaron hijos vivos después de pulsar «Salir» en la bandeja");
    }

    void sigtermYSigintSalenOrdenadamenteSinHijos() {
        if (!QFileInfo::exists(binarioAplicacion())) QSKIP("falta rona-nativa compilada");
#ifdef Q_OS_LINUX
        const QList<QPair<int, int>> senales = {{SIGTERM, 128 + SIGTERM},
                                                {SIGINT, 128 + SIGINT}};
        for (const auto &senal : senales) {
            DirectorioTemporal dir;
            QVERIFY(dir.isValid());
            QProcess app;
            QProcessEnvironment ambiente = entornoAplicacion();
            ambiente.insert(QStringLiteral("RONA_SIN_BANDEJA"), QStringLiteral("1"));
            ambiente.insert(QStringLiteral("RONA_SOCKET"),
                            dir.filePath(QStringLiteral("senal-%1.sock").arg(senal.first)));
            app.setProcessEnvironment(ambiente);
            app.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
            QVERIFY2(PruebasProceso::iniciarConReintento(app, binarioAplicacion()),
                     qPrintable(app.errorString()));
            const QList<qint64> hijos = esperarHijosDe(app, 5000);
            QVERIFY2(!hijos.isEmpty(), "no se vio el servidor hijo antes de la señal");
            QCOMPARE(::kill(static_cast<pid_t>(app.processId()), senal.first), 0);
            QVERIFY2(app.waitForFinished(12000),
                     qPrintable(QStringLiteral("la señal %1 no terminó la aplicación")
                                    .arg(senal.first)));
            QCOMPARE(app.exitStatus(), QProcess::NormalExit);
            QCOMPARE(app.exitCode(), senal.second);
            QVERIFY2(esperarSinProcesos(hijos, 5000),
                     "quedaron hijos vivos después de la señal");
        }
#else
        QSKIP("señales POSIX sólo en Linux");
#endif
    }

    void segundaInstanciaRealTerminaYLaPrimeraSigue() {
        if (!QFileInfo::exists(binarioAplicacion())) QSKIP("falta rona-nativa compilada");
        DirectorioTemporal dir;
        QVERIFY(dir.isValid());
        const QString socket = dir.filePath(QStringLiteral("real.sock"));

        QProcess primera;
        QProcessEnvironment ambiente = entornoAplicacion();
        ambiente.insert(QStringLiteral("RONA_SIN_BANDEJA"), QStringLiteral("1"));
        ambiente.insert(QStringLiteral("RONA_SOCKET"), socket);
        ambiente.insert(QStringLiteral("RONA_CIERRE_MS"), QStringLiteral("2500"));
        primera.setProcessEnvironment(ambiente);
        primera.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        QVERIFY2(PruebasProceso::iniciarConReintento(primera, binarioAplicacion()),
                 qPrintable(primera.errorString()));
#ifdef Q_OS_WIN
        // El named pipe no es un archivo: se comprueba intentando conectar.
        {
            EntornoSocket entorno(socket);
            QElapsedTimer reloj;
            reloj.start();
            bool escucha = false;
            while (reloj.elapsed() < 10000 && !escucha) {
                Instancia sonda;
                escucha = sonda.enviar({});
                if (!escucha) QTest::qWait(100);
            }
            QVERIFY2(escucha, "la primera instancia no abrió el canal local a tiempo");
        }
#else
        QTRY_VERIFY_WITH_TIMEOUT(QFileInfo::exists(socket), 10000);
#endif
        QVERIFY(primera.state() == QProcess::Running);
        const QList<qint64> hijosPrimera = esperarHijosDe(primera, 5000);
        QVERIFY2(!hijosPrimera.isEmpty(), "la primera instancia no arrancó su servidor");

        QProcess segunda;
        segunda.setProcessEnvironment(ambiente);
        segunda.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        QVERIFY2(PruebasProceso::iniciarConReintento(
                     segunda, binarioAplicacion(),
                     {QStringLiteral("--query"), QStringLiteral("aurora")}),
                 qPrintable(segunda.errorString()));
        QVERIFY2(segunda.waitForFinished(5000), "la segunda instancia no terminó al reenviar el enlace");
        QCOMPARE(segunda.exitStatus(), QProcess::NormalExit);
        QCOMPARE(segunda.exitCode(), 0);

        // La segunda no arrancó otro servidor ni borró el canal de la primera.
#ifndef Q_OS_WIN
        QVERIFY(QFileInfo::exists(socket));
#else
        QVERIFY(procesoVivo(primera.processId()));
#endif
        QCOMPARE(hijosDe(primera.processId()), hijosPrimera);

        // La primera sigue viva hasta su cierre programado; luego sale con 0
        // y su servidor hijo tampoco queda vivo.
        QVERIFY(primera.state() == QProcess::Running || primera.exitCode() == 0);
        QVERIFY2(primera.waitForFinished(12000), "la primera instancia no terminó");
        QCOMPARE(primera.exitCode(), 0);
        QVERIFY2(esperarSinProcesos(hijosPrimera, 5000),
                 "quedó vivo el servidor de la primera instancia al terminar");
    }
};

int main(int argc, char **argv) {
    QApplication app(argc, argv);
    if (QStringList{argv, argv + argc}.contains(QStringLiteral("--hijo-cierre"))) {
        Bandeja bandeja(true);
        if (bandeja.disponible()) return 2;
        QApplication::setQuitOnLastWindowClosed(!bandeja.disponible());
        QWindow ventana;
        ventana.resize(320, 200);
        ventana.show();
        QTimer::singleShot(60, &ventana, &QWindow::close);
        QTimer::singleShot(3000, []() { QCoreApplication::exit(3); });
        return app.exec();
    }
    EscritorioNativo prueba;
    return QTest::qExec(&prueba, argc, argv);
}

#include "escritorio.moc"
