// Prueba de integración del cliente nativo contra el servidor Bun real.
//
// No usa interfaz gráfica: arranca `Servidor` (que lanza el CLI de RoNa con los
// proveedores de fixture y de integración), canjea el token de arranque y recorre
// la misma cadena que la ventana: inicio, búsqueda SSE, ficha, episodios, varias
// fuentes con calidades y subtítulos, portada real y saltos de opening/ending.
//
// El proveedor `prueba` apunta a un servidor HTTP local mínimo que sirve la
// portada PNG, las pistas VTT/SRT y un 404 para la primera fuente. El script
// `ejecutar.sh` prepara la configuración temporal y el entorno aislado.

#include <QBuffer>
#include <QColor>
#include <QCoreApplication>
#include <QHash>
#include <QHostAddress>
#include <QImage>
#include <QProcess>
#include <QProcessEnvironment>
#include <QSet>
#include <QSignalSpy>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>

#include "api.h"
#include "portadas.h"
#include "servidor.h"
#include "subtitulos.h"

namespace {

QByteArray pngDePrueba() {
    QImage imagen(60, 90, QImage::Format_RGB32);
    imagen.fill(QColor(QStringLiteral("#ff5c35")));
    QByteArray bytes;
    QBuffer buffer(&bytes);
    buffer.open(QIODevice::WriteOnly);
    imagen.save(&buffer, "PNG");
    buffer.close();
    return bytes;
}

const QByteArray kVtt = QByteArrayLiteral(
    "WEBVTT\n\n"
    "00:00:01.000 --> 00:00:03.500\n"
    "Hola <i>nativo</i> &amp; directo\n\n"
    "00:00:04.000 --> 00:00:06.000 align:start\n"
    "Segunda línea\n");

const QByteArray kSrt = QByteArrayLiteral(
    "1\n"
    "00:00:02,000 --> 00:00:04,250\n"
    "Pista SRT convertida\n");

}  // namespace

class UpstreamFalso : public QObject {
    Q_OBJECT

public:
    explicit UpstreamFalso(QObject *parent = nullptr) : QObject(parent) {
        connect(&m_servidor, &QTcpServer::newConnection, this, &UpstreamFalso::aceptar);
    }

    bool iniciar() { return m_servidor.listen(QHostAddress::LocalHost, 0); }

    QString urlBase() const {
        return QStringLiteral("http://127.0.0.1:%1").arg(m_servidor.serverPort());
    }

    QStringList cookiesRecibidas() const { return m_cookies; }

private slots:
    void aceptar() {
        while (QTcpSocket *socket = m_servidor.nextPendingConnection()) {
            connect(socket, &QTcpSocket::readyRead, this, [this, socket]() {
                if (m_respondidas.contains(socket)) return;
                m_buffers[socket] += socket->readAll();
                const int finCabecera = m_buffers.value(socket).indexOf("\r\n\r\n");
                if (finCabecera < 0) return;

                const QByteArray cabecera = m_buffers.value(socket).left(finCabecera);
                const QList<QByteArray> lineas = cabecera.split('\n');
                const QList<QByteArray> primera = lineas.value(0).trimmed().split(' ');
                for (const QByteArray &linea : lineas) {
                    const QByteArray limpia = linea.trimmed();
                    if (limpia.toLower().startsWith("cookie:")) {
                        m_cookies << QString::fromLatin1(limpia.mid(7).trimmed());
                    }
                }
                QString ruta = QString::fromLatin1(primera.value(1));
                if (ruta.contains(QLatin1Char('?'))) ruta = ruta.section(QLatin1Char('?'), 0, 0);

                int estado = 200;
                QByteArray tipo = QByteArrayLiteral("application/octet-stream");
                QByteArray cuerpo;

                if (ruta == QLatin1String("/portada.png")) {
                    tipo = "image/png";
                    cuerpo = pngDePrueba();
                } else if (ruta == QLatin1String("/subs/es.vtt")
                           || ruta == QLatin1String("/api/subtitles/vtt")) {
                    tipo = "text/vtt; charset=utf-8";
                    cuerpo = kVtt;
                } else if (ruta == QLatin1String("/subs/es.srt")) {
                    tipo = "application/x-subrip; charset=utf-8";
                    cuerpo = kSrt;
                } else if (ruta == QLatin1String("/api/subtitles/srt")) {
                    tipo = "text/vtt; charset=utf-8";
                    cuerpo = QByteArrayLiteral(
                        "WEBVTT\n\n00:00:02.000 --> 00:00:04.250\nPista SRT convertida\n");
                } else if (ruta == QLatin1String("/subs/es.ass")) {
                    tipo = "text/plain; charset=utf-8";
                    cuerpo = QByteArrayLiteral("[Script Info]\nTitle: prueba\n");
                } else {
                    estado = 404;
                    tipo = "application/json";
                    cuerpo = QByteArrayLiteral("{\"error\":\"no existe\"}");
                }

                m_respondidas.insert(socket);
                const QByteArray respuesta =
                    "HTTP/1.1 " + QByteArray::number(estado) + (estado == 200 ? " OK" : " Not Found")
                    + "\r\nContent-Type: " + tipo + "\r\nContent-Length: "
                    + QByteArray::number(cuerpo.size())
                    + "\r\nConnection: close\r\n\r\n" + cuerpo;
                socket->write(respuesta);
                socket->flush();
                socket->disconnectFromHost();
            });
            connect(socket, &QTcpSocket::disconnected, this, [this, socket]() {
                m_buffers.remove(socket);
                m_respondidas.remove(socket);
                socket->deleteLater();
            });
        }
    }

private:
    QTcpServer m_servidor;
    QHash<QTcpSocket *, QByteArray> m_buffers;
    QSet<QTcpSocket *> m_respondidas;
    QStringList m_cookies;
};

class IntegracionNativa : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QVERIFY(m_upstream.iniciar());
        qputenv("RONA_PRUEBA_UPSTREAM", m_upstream.urlBase().toUtf8());

        QSignalSpy listo(&m_servidor, &Servidor::listo);
        m_servidor.iniciar();
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0, 30000);

        QVERIFY(m_servidor.baseUrl().startsWith(QStringLiteral("http://127.0.0.1:")));
        QVERIFY(m_servidor.cookie().startsWith(QStringLiteral("nn_session=")));
        m_api.configurar(m_servidor.baseUrl(), m_servidor.cookie());
        m_portadas.configurar(m_servidor.baseUrl(), m_servidor.cookie());
    }

    void inicioTraeFilas() {
        QSignalSpy feed(&m_api, &Api::feedListo);
        QSignalSpy tendencias(&m_api, &Api::tendenciasListas);
        m_api.cargarInicio();
        QTRY_VERIFY_WITH_TIMEOUT(feed.count() > 0 && tendencias.count() > 0, 15000);

        const QVariantList novedades = feed.takeFirst().at(0).toList();
        QVERIFY(!novedades.isEmpty());
        const QVariantMap primera = novedades.first().toMap();
        QVERIFY(!primera.value(QStringLiteral("title")).toString().isEmpty());
        QVERIFY(!tendencias.takeFirst().at(0).toList().isEmpty());
    }

    void buscaPorSse() {
        QSignalSpy resultados(&m_api, &Api::busquedaResultados);
        QSignalSpy fin(&m_api, &Api::busquedaTerminada);
        m_api.buscar(QStringLiteral("aurora"));
        QTRY_VERIFY_WITH_TIMEOUT(fin.count() > 0, 15000);

        QStringList titulos;
        for (const QList<QVariant> &argumentos : resultados) {
            for (const QVariant &item : argumentos.at(0).toList()) {
                const QVariantMap mapa = item.toMap();
                titulos << mapa.value(QStringLiteral("title")).toString();
                QVERIFY(!mapa.value(QStringLiteral("providerId")).toString().isEmpty());
            }
        }
        QVERIFY2(titulos.contains(QStringLiteral("Aurora Nocturna")), qPrintable(titulos.join(", ")));
    }

    void cargaFichaYEpisodios() {
        QSignalSpy ficha(&m_api, &Api::fichaLista);
        QSignalSpy episodios(&m_api, &Api::episodiosListos);
        m_api.cargarFicha(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QTRY_VERIFY_WITH_TIMEOUT(ficha.count() > 0 && episodios.count() > 0, 15000);

        const QVariantMap datos = ficha.takeFirst().at(0).toMap();
        QCOMPARE(datos.value(QStringLiteral("title")).toString(), QStringLiteral("Aurora Nocturna"));
        QVERIFY(!datos.value(QStringLiteral("synopsis")).toString().isEmpty());

        const QVariantList lista = episodios.takeFirst().at(0).toList();
        QVERIFY(lista.size() >= 12);
        const QVariantMap primero = lista.first().toMap();
        QCOMPARE(primero.value(QStringLiteral("ref")).toMap().value(QStringLiteral("providerId")).toString(),
                 QStringLiteral("fixture"));
    }

    void portadaRealLlegaConCookieYSeDecodifica() {
        // Primero se conoce el título por la búsqueda: /api/cover no descubre
        // portadas, sólo sirve las de títulos ya cacheados.
        QSignalSpy resultados(&m_api, &Api::busquedaResultados);
        QSignalSpy fin(&m_api, &Api::busquedaTerminada);
        m_api.buscar(QStringLiteral("Título de prueba"));
        QTRY_VERIFY_WITH_TIMEOUT(fin.count() > 0, 15000);

        bool encontrado = false;
        for (const QList<QVariant> &argumentos : resultados) {
            for (const QVariant &item : argumentos.at(0).toList()) {
                const QVariantMap mapa = item.toMap();
                if (mapa.value(QStringLiteral("ref")).toMap().value(QStringLiteral("value")).toString()
                    == QLatin1String("titulo-prueba")) {
                    encontrado = true;
                }
            }
        }
        QVERIFY2(encontrado, "la búsqueda no devolvió el título del proveedor de integración");

        QSignalSpy lista(&m_portadas, &Portadas::portadaLista);
        QSignalSpy fallo(&m_portadas, &Portadas::portadaFallida);
        m_portadas.solicitar(QStringLiteral("prueba"), QStringLiteral("titulo-prueba"));
        QTRY_VERIFY_WITH_TIMEOUT(lista.count() > 0 || fallo.count() > 0, 15000);
        QVERIFY2(fallo.isEmpty(), "la portada real no llegó a través del proxy");
        QCOMPARE(lista.first().at(0).toString(), QStringLiteral("prueba"));
        QCOMPARE(lista.first().at(1).toString(), QStringLiteral("titulo-prueba"));

        const QString clave = m_portadas.idPara(QStringLiteral("prueba"), QStringLiteral("titulo-prueba"));
        QVERIFY(m_portadas.cargada(clave));
        QSize tamano;
        const QImage imagen =
            m_portadas.requestImage(clave + QStringLiteral("?v=1"), &tamano, QSize());
        QVERIFY(!imagen.isNull());
        QCOMPARE(imagen.width(), 60);
        QCOMPARE(imagen.height(), 90);
        QCOMPARE(tamano, QSize(60, 90));
    }

    void resuelveFuentesCalidadesYSubtitulos() {
        QSignalSpy fuentes(&m_api, &Api::fuentesListas);
        QSignalSpy error(&m_api, &Api::error);
        m_api.reproducirEpisodio(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"),
                                 QStringLiteral("sub"));
        QTRY_VERIFY_WITH_TIMEOUT(fuentes.count() > 0 || error.count() > 0, 20000);
        QVERIFY2(error.isEmpty(), error.isEmpty() ? "" : qPrintable(error.takeFirst().at(0).toString()));

        m_fuentesPrueba = fuentes.takeFirst().at(0).toList();
        QCOMPARE(m_fuentesPrueba.size(), 3);

        QStringList calidades;
        for (const QVariant &valor : m_fuentesPrueba) {
            const QVariantMap fuente = valor.toMap();
            calidades << fuente.value(QStringLiteral("quality")).toString();
            const QString url = fuente.value(QStringLiteral("url")).toString();
            QVERIFY2(url.startsWith(m_servidor.baseUrl() + QStringLiteral("/stream/")), qPrintable(url));
            if (fuente.value(QStringLiteral("kind")).toString() == QLatin1String("hls")) {
                QVERIFY2(url.endsWith(QStringLiteral("nativo=1")), qPrintable(url));
            }
        }
        QCOMPARE(calidades, QStringList({QStringLiteral("1080p"), QStringLiteral("720p"),
                                         QStringLiteral("480p")}));

        const QVariantList pistasPrimera =
            m_fuentesPrueba.first().toMap().value(QStringLiteral("subtitles")).toList();
        QCOMPARE(pistasPrimera.size(), 1);  // la pista ASS no se ofrece al reproductor nativo
        const QVariantMap vtt = pistasPrimera.first().toMap();
        QCOMPARE(vtt.value(QStringLiteral("format")).toString(), QStringLiteral("vtt"));
        QVERIFY(vtt.value(QStringLiteral("url")).toString().startsWith(
            m_servidor.baseUrl() + QStringLiteral("/api/subtitles/")));
        QVERIFY(vtt.value(QStringLiteral("default")).toBool());

        const QVariantList pistasSegunda =
            m_fuentesPrueba.at(1).toMap().value(QStringLiteral("subtitles")).toList();
        QCOMPARE(pistasSegunda.size(), 1);
        QCOMPARE(pistasSegunda.first().toMap().value(QStringLiteral("format")).toString(),
                 QStringLiteral("srt"));

        const QVariantList pistasTercera =
            m_fuentesPrueba.at(2).toMap().value(QStringLiteral("subtitles")).toList();
        QVERIFY(pistasTercera.isEmpty());
    }

    void reintentoConRefreshTraeTicketsNuevos() {
        QVERIFY(!m_fuentesPrueba.isEmpty());
        const QString urlAnterior =
            m_fuentesPrueba.first().toMap().value(QStringLiteral("url")).toString();

        QSignalSpy fuentes(&m_api, &Api::fuentesListas);
        QSignalSpy error(&m_api, &Api::error);
        m_api.reproducirEpisodio(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"),
                                 QStringLiteral("sub"), QStringLiteral("720p"), true);
        QTRY_VERIFY_WITH_TIMEOUT(fuentes.count() > 0 || error.count() > 0, 20000);
        QVERIFY2(error.isEmpty(), error.isEmpty() ? "" : qPrintable(error.takeFirst().at(0).toString()));

        m_fuentesPrueba = fuentes.takeFirst().at(0).toList();
        QVERIFY(!m_fuentesPrueba.isEmpty());
        const QString urlNueva =
            m_fuentesPrueba.first().toMap().value(QStringLiteral("url")).toString();
        QVERIFY2(urlNueva != urlAnterior, "el reintento con refresh devolvió el mismo ticket");
    }

    void subtitulosSeDescarganConCookieYSeAnalizan() {
        QVERIFY(m_fuentesPrueba.size() >= 2);
        // El contrato real de stream/resolve ya devolvió estas pistas como rutas
        // del proxy; aquí se comprueba que el cliente pide el cuerpo con la cookie
        // de sesión y analiza VTT y SRT (ya convertido a VTT por el servidor).
        const QVariantMap fuenteVtt = m_fuentesPrueba.first().toMap();
        const QVariantMap fuenteSrt = m_fuentesPrueba.at(1).toMap();
        const QString urlVttServidor =
            fuenteVtt.value(QStringLiteral("subtitles")).toList().first().toMap()
                .value(QStringLiteral("url")).toString();
        const QString urlSrtServidor =
            fuenteSrt.value(QStringLiteral("subtitles")).toList().first().toMap()
                .value(QStringLiteral("url")).toString();
        QVERIFY(urlVttServidor.startsWith(m_servidor.baseUrl() + QStringLiteral("/api/subtitles/")));
        QVERIFY(urlSrtServidor.startsWith(m_servidor.baseUrl() + QStringLiteral("/api/subtitles/")));

        // El proxy rechaza destinos loopback (protección SSRF), así que el cuerpo
        // VTT/SRT se prueba contra un servidor HTTP local que imita las dos rutas.
        Api apiLocal;
        apiLocal.configurar(m_upstream.urlBase(), QStringLiteral("nn_session=local"));
        QSignalSpy listo(&apiLocal, &Api::subtituloListo);
        QSignalSpy fallo(&apiLocal, &Api::subtituloFallido);

        const QString rutaVtt = QStringLiteral("/api/subtitles/vtt");
        apiLocal.cargarSubtitulo(rutaVtt);
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0 || fallo.count() > 0, 15000);
        QVERIFY2(fallo.isEmpty(), fallo.isEmpty() ? "" : qPrintable(fallo.takeFirst().at(1).toString()));
        QList<QVariant> recibido = listo.takeFirst();
        QCOMPARE(recibido.at(0).toString(), rutaVtt);
        QVERIFY(!m_upstream.cookiesRecibidas().isEmpty());
        QVERIFY(m_upstream.cookiesRecibidas().last().contains(QStringLiteral("nn_session=local")));
        QVariantList cues = recibido.at(1).toList();
        QCOMPARE(cues.size(), 2);
        QCOMPARE(cues.at(0).toMap().value(QStringLiteral("inicio")).toDouble(), 1.0);
        QCOMPARE(cues.at(0).toMap().value(QStringLiteral("fin")).toDouble(), 3.5);
        QCOMPARE(cues.at(0).toMap().value(QStringLiteral("texto")).toString(),
                 QStringLiteral("Hola nativo & directo"));
        QCOMPARE(cues.at(1).toMap().value(QStringLiteral("texto")).toString(),
                 QStringLiteral("Segunda línea"));

        // La segunda vez sale de la caché en memoria del Api y emite la misma
        // lista ya analizada, sin volver a pedirla al servidor.
        const int peticionesAntes = m_upstream.cookiesRecibidas().size();
        apiLocal.cargarSubtitulo(rutaVtt);
        QCOMPARE(listo.count(), 1);
        QCOMPARE(m_upstream.cookiesRecibidas().size(), peticionesAntes);
        recibido = listo.takeFirst();
        QCOMPARE(recibido.at(0).toString(), rutaVtt);
        QCOMPARE(recibido.at(1).toList().size(), 2);

        const QString rutaSrt = QStringLiteral("/api/subtitles/srt");
        apiLocal.cargarSubtitulo(rutaSrt);
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0 || fallo.count() > 0, 15000);
        QVERIFY2(fallo.isEmpty(), fallo.isEmpty() ? "" : qPrintable(fallo.takeFirst().at(1).toString()));
        recibido = listo.takeFirst();
        QCOMPARE(recibido.at(0).toString(), rutaSrt);
        cues = recibido.at(1).toList();
        QCOMPARE(cues.size(), 1);
        QCOMPARE(cues.first().toMap().value(QStringLiteral("inicio")).toDouble(), 2.0);
        QCOMPARE(cues.first().toMap().value(QStringLiteral("fin")).toDouble(), 4.25);
        QCOMPARE(cues.first().toMap().value(QStringLiteral("texto")).toString(),
                 QStringLiteral("Pista SRT convertida"));

        // Y contra el servidor real, un ticket inexistente falla de forma limpia.
        QSignalSpy falloReal(&m_api, &Api::subtituloFallido);
        m_api.cargarSubtitulo(m_servidor.baseUrl() + QStringLiteral("/api/subtitles/no-existe"));
        QTRY_VERIFY_WITH_TIMEOUT(falloReal.count() > 0, 15000);
        QCOMPARE(falloReal.takeFirst().at(0).toString(),
                 m_servidor.baseUrl() + QStringLiteral("/api/subtitles/no-existe"));
    }

    void analizaVttConFormatosYSuciedad() {
        const QString texto = QStringLiteral(
            "\ufeffWEBVTT\r\n\r\n"
            "NOTE esto no es un cue\r\n\r\n"
            "00:01.500 --> 00:03.000\r\n"
            "Linea <b>uno</b><br>Linea &lt;dos&gt;\r\n\r\n"
            "rotulo\r\n"
            "00:00:10.000 --> 00:00:05.000\r\n"
            "intervalo inválido\r\n\r\n"
            "01:00:00.000 --> 01:00:02.500\r\n"
            "Una hora\r\n");
        const QVariantList cues = analizarVtt(texto);
        QCOMPARE(cues.size(), 2);
        QCOMPARE(cues.at(0).toMap().value(QStringLiteral("inicio")).toDouble(), 1.5);
        QCOMPARE(cues.at(0).toMap().value(QStringLiteral("fin")).toDouble(), 3.0);
        QCOMPARE(cues.at(0).toMap().value(QStringLiteral("texto")).toString(),
                 QStringLiteral("Linea uno\nLinea <dos>"));
        QCOMPARE(cues.at(1).toMap().value(QStringLiteral("inicio")).toDouble(), 3600.0);
        QCOMPARE(cues.at(1).toMap().value(QStringLiteral("fin")).toDouble(), 3602.5);
    }

    void saltosDeOpeningYEndingConDatosReales() {
        // La ficha de Aurora Nocturna tiene que estar cacheada para que el
        // enriquecimiento encuentre el título local.
        QSignalSpy ficha(&m_api, &Api::fichaLista);
        m_api.cargarFicha(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QTRY_VERIFY_WITH_TIMEOUT(ficha.count() > 0, 15000);

        QProcess sembrar;
        sembrar.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        sembrar.setProcessEnvironment(QProcessEnvironment::systemEnvironment());
        sembrar.start(QStringLiteral("bun"),
                      {QStringLiteral("run"), QStringLiteral("nativo/pruebas/sembrar.ts")});
        QVERIFY(sembrar.waitForStarted(5000));
        QVERIFY(sembrar.waitForFinished(15000));
        QVERIFY2(sembrar.exitCode() == 0,
                 sembrar.readAllStandardError().constData());

        QSignalSpy saltos(&m_api, &Api::saltosListos);
        m_api.cargarSaltos(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"), 1, 1440.4);
        QTRY_VERIFY_WITH_TIMEOUT(saltos.count() > 0, 15000);
        const QVariantList intervalos = saltos.takeFirst().at(0).toList();
        QCOMPARE(intervalos.size(), 2);
        const QVariantMap op = intervalos.at(0).toMap();
        QCOMPARE(op.value(QStringLiteral("type")).toString(), QStringLiteral("op"));
        QCOMPARE(op.value(QStringLiteral("start")).toDouble(), 12.5);
        QCOMPARE(op.value(QStringLiteral("end")).toDouble(), 42.5);
        const QVariantMap ed = intervalos.at(1).toMap();
        QCOMPARE(ed.value(QStringLiteral("type")).toString(), QStringLiteral("ed"));
        QCOMPARE(ed.value(QStringLiteral("start")).toDouble(), 1300.0);
        QCOMPARE(ed.value(QStringLiteral("end")).toDouble(), 1360.0);
    }

    void registraProgreso() {
        QSignalSpy iniciado(&m_api, &Api::watchIniciado);
        QVariantMap anime;
        anime.insert(QStringLiteral("providerId"), QStringLiteral("fixture"));
        anime.insert(QStringLiteral("value"), QStringLiteral("aurora-nocturna"));
        QVariantMap episodio;
        episodio.insert(QStringLiteral("providerId"), QStringLiteral("fixture"));
        episodio.insert(QStringLiteral("value"), QStringLiteral("aurora-nocturna#1"));
        m_api.iniciarWatch(anime, episodio, QStringLiteral("sub"), 0);
        QTRY_VERIFY_WITH_TIMEOUT(iniciado.count() > 0, 10000);
        QVERIFY(iniciado.takeFirst().at(0).toLongLong() > 0);
    }

    void cleanupTestCase() {
        m_servidor.detener();
    }

private:
    UpstreamFalso m_upstream;
    Servidor m_servidor;
    Api m_api;
    Portadas m_portadas;
    QVariantList m_fuentesPrueba;
};

QTEST_GUILESS_MAIN(IntegracionNativa)
#include "integracion.moc"
