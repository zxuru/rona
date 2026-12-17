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
#include <QTemporaryDir>
#include <QTest>
#include <QTimer>
#include <QWindow>

#include "argumentos.h"
#include "bandeja.h"
#include "instancia.h"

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
    return QCoreApplication::applicationDirPath() + QStringLiteral("/rona-nativa");
}

QProcessEnvironment entornoAplicacion() {
    QProcessEnvironment ambiente = QProcessEnvironment::systemEnvironment();
    ambiente.insert(QStringLiteral("QT_QPA_PLATFORM"), QStringLiteral("offscreen"));
    ambiente.insert(QStringLiteral("RONA_ANILIST_OFFLINE"), QStringLiteral("1"));
    ambiente.insert(QStringLiteral("RONA_ANISKIP_OFFLINE"), QStringLiteral("1"));
    return ambiente;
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
        QTemporaryDir dir;
        QVERIFY(dir.isValid());
        EntornoSocket entorno(dir.filePath(QStringLiteral("una.sock")));

        Instancia primera;
        QString error;
        QVERIFY2(primera.escuchar(&error), qPrintable(error));
        QVERIFY(QFileInfo::exists(primera.rutaSocket()));

        QSignalSpy espia(&primera, &Instancia::enlaceRecibido);
        Instancia segunda;
        QVERIFY(segunda.enviar(QVariantMap{
            {QStringLiteral("query"), QStringLiteral("aurora")}}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 1, 3000);
        const QVariantMap enlace = espia.first().first().toMap();
        QCOMPARE(enlace.value(QStringLiteral("query")).toString(), QStringLiteral("aurora"));

        // Un segundo lanzamiento sin enlace sólo pide enseñar la ventana.
        QVERIFY(segunda.enviar({}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 2, 3000);
        QVERIFY(espia.at(1).first().toMap().value(QStringLiteral("show")).toBool());

        // Ficha codificada como la manda el .desktop.
        QVERIFY(segunda.enviar(QVariantMap{{QStringLiteral("provider"), QStringLiteral("fixture")},
                                           {QStringLiteral("ref"), QStringLiteral("aurora-nocturna")}}));
        QTRY_COMPARE_WITH_TIMEOUT(espia.count(), 3, 3000);
        QCOMPARE(espia.at(2).first().toMap().value(QStringLiteral("provider")).toString(),
                 QStringLiteral("fixture"));
    }

    void socketHuerfanoSeReemplaza() {
        QTemporaryDir dir;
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
        QVERIFY(otra.enviar(QVariantMap{{QStringLiteral("query"), QStringLiteral("si")}}));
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
        hijo.start(QCoreApplication::applicationFilePath(), {QStringLiteral("--hijo-cierre")});
        QVERIFY(hijo.waitForStarted(5000));
        QVERIFY2(hijo.waitForFinished(5000), "el cierre de la ventana sin bandeja no terminó el proceso");
        QCOMPARE(hijo.exitStatus(), QProcess::NormalExit);
        QCOMPARE(hijo.exitCode(), 0);
    }

    void ventanaRealCierraSinBandejaYSale() {
        // Aplicación completa: arranca el servidor Bun real con los proveedores
        // de prueba, carga Main.qml, pide cerrar la ventana y debe salir con 0
        // (el cierre ordenado del servidor hijo lo cubre prueba-servidor).
        if (!QFileInfo::exists(binarioAplicacion())) QSKIP("falta rona-nativa compilada");
        QProcess app;
        QProcessEnvironment ambiente = entornoAplicacion();
        ambiente.insert(QStringLiteral("RONA_SIN_BANDEJA"), QStringLiteral("1"));
        ambiente.insert(QStringLiteral("RONA_CIERRE_MS"), QStringLiteral("1800"));
        app.setProcessEnvironment(ambiente);
        app.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        app.start(binarioAplicacion());
        QVERIFY(app.waitForStarted(5000));
        QVERIFY2(app.waitForFinished(15000),
                 qPrintable(QStringLiteral("la ventana no terminó al cerrarse sin bandeja; salida: ")
                            + QString::fromUtf8(app.readAllStandardError())));
        QCOMPARE(app.exitStatus(), QProcess::NormalExit);
        QCOMPARE(app.exitCode(), 0);
    }

    void segundaInstanciaRealTerminaYLaPrimeraSigue() {
        if (!QFileInfo::exists(binarioAplicacion())) QSKIP("falta rona-nativa compilada");
        QTemporaryDir dir;
        QVERIFY(dir.isValid());
        const QString socket = dir.filePath(QStringLiteral("real.sock"));

        QProcess primera;
        QProcessEnvironment ambiente = entornoAplicacion();
        ambiente.insert(QStringLiteral("RONA_SIN_BANDEJA"), QStringLiteral("1"));
        ambiente.insert(QStringLiteral("RONA_SOCKET"), socket);
        ambiente.insert(QStringLiteral("RONA_CIERRE_MS"), QStringLiteral("2500"));
        primera.setProcessEnvironment(ambiente);
        primera.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        primera.start(binarioAplicacion());
        QVERIFY(primera.waitForStarted(5000));
        QTRY_VERIFY_WITH_TIMEOUT(QFileInfo::exists(socket), 10000);
        QVERIFY(primera.state() == QProcess::Running);

        QProcess segunda;
        segunda.setProcessEnvironment(ambiente);
        segunda.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        segunda.start(binarioAplicacion(),
                      {QStringLiteral("--query"), QStringLiteral("aurora")});
        QVERIFY(segunda.waitForStarted(5000));
        QVERIFY2(segunda.waitForFinished(5000), "la segunda instancia no terminó al reenviar el enlace");
        QCOMPARE(segunda.exitStatus(), QProcess::NormalExit);
        QCOMPARE(segunda.exitCode(), 0);

        // La primera sigue viva hasta su cierre programado; luego sale con 0.
        QVERIFY(primera.state() == QProcess::Running || primera.exitCode() == 0);
        QVERIFY2(primera.waitForFinished(12000), "la primera instancia no terminó");
        QCOMPARE(primera.exitCode(), 0);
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
