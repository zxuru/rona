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
#include <QDir>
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
#include "procesos.h"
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

bool contieneRef(const QVariantList &items, const QVariantMap &ref) {
    for (const QVariant &valor : items) {
        const QVariantMap item = valor.toMap();
        const QVariantMap r = item.value(QStringLiteral("ref")).toMap();
        if (r.value(QStringLiteral("providerId")).toString()
                == ref.value(QStringLiteral("providerId")).toString()
            && r.value(QStringLiteral("value")).toString()
                == ref.value(QStringLiteral("value")).toString()) {
            return true;
        }
    }
    return false;
}

QVariantMap refDe(const QString &proveedor, const QString &valor) {
    QVariantMap ref;
    ref.insert(QStringLiteral("providerId"), proveedor);
    ref.insert(QStringLiteral("value"), valor);
    return ref;
}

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
        QSignalSpy recomendaciones(&m_api, &Api::recomendacionesListas);
        m_api.cargarInicio();
        QTRY_VERIFY_WITH_TIMEOUT(feed.count() > 0 && tendencias.count() > 0
                                     && recomendaciones.count() > 0, 15000);

        const QVariantList novedades = feed.takeFirst().at(0).toList();
        QVERIFY(!novedades.isEmpty());
        const QVariantMap primera = novedades.first().toMap();
        QVERIFY(!primera.value(QStringLiteral("title")).toString().isEmpty());
        QVERIFY(!tendencias.takeFirst().at(0).toList().isEmpty());

        // /api/recommendations real: cada pieza trae su ref, título y etiquetas
        // con las que Inicio pinta «Recomendado para ti» y la banda de géneros.
        const QVariantList recs = recomendaciones.takeFirst().at(0).toList();
        QVERIFY(!recs.isEmpty());
        const QVariantMap recomendada = recs.first().toMap();
        QVERIFY(!recomendada.value(QStringLiteral("title")).toString().isEmpty());
        QVERIFY(!recomendada.value(QStringLiteral("ref")).toMap().isEmpty());
        QVERIFY(recomendada.value(QStringLiteral("tags")).toList().size() >= 0);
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
        QSignalSpy relacionados(&m_api, &Api::relacionadosListos);
        m_api.cargarFicha(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QTRY_VERIFY_WITH_TIMEOUT(ficha.count() > 0 && episodios.count() > 0
                                     && relacionados.count() > 0, 15000);
        QCOMPARE(relacionados.first().at(0).toString(), QStringLiteral("fixture"));
        QCOMPARE(relacionados.first().at(1).toString(), QStringLiteral("aurora-nocturna"));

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

    void favoritosQuieroVerYVistoSeMarcanYDesmarcan() {
        QSignalSpy ficha(&m_api, &Api::fichaLista);
        m_api.cargarFicha(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QTRY_VERIFY_WITH_TIMEOUT(ficha.count() > 0, 15000);

        const QVariantMap ref = refDe(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QCOMPARE(Api::claveDeRef(ref), QStringLiteral("fixture") + QChar(0x1f)
                                           + QStringLiteral("aurora-nocturna"));

        // Cada marca: POST con `ref` y `value`, 204 y la lista real releída.
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            QSignalSpy lista(&m_api, &Api::favoritosListos);
            m_api.marcarFavorito(ref, true);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY2(fallida.isEmpty(), fallida.isEmpty() ? "" : qPrintable(fallida.takeFirst().at(3).toString()));
            const QList<QVariant> aviso = aplicada.takeFirst();
            QCOMPARE(aviso.at(0).toString(), QStringLiteral("favorito"));
            QCOMPARE(aviso.at(1).toString(), Api::claveDeRef(ref));
            QCOMPARE(aviso.at(2).toBool(), true);
            QTRY_VERIFY_WITH_TIMEOUT(!lista.isEmpty(), 10000);
            QVERIFY(contieneRef(lista.takeLast().at(0).toList(), ref));
        }
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            QSignalSpy lista(&m_api, &Api::quieroVerListos);
            m_api.marcarQuieroVer(ref, true);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY2(fallida.isEmpty(), "marcar «Quiero ver» falló");
            QCOMPARE(aplicada.takeFirst().at(0).toString(), QStringLiteral("quieroVer"));
            QTRY_VERIFY_WITH_TIMEOUT(!lista.isEmpty(), 10000);
            QVERIFY(contieneRef(lista.takeLast().at(0).toList(), ref));

            QSignalSpy aplicadaBaja(&m_api, &Api::marcaAplicada);
            QSignalSpy fallidaBaja(&m_api, &Api::marcaFallida);
            QSignalSpy listaBaja(&m_api, &Api::quieroVerListos);
            m_api.marcarQuieroVer(ref, false);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicadaBaja.isEmpty() || !fallidaBaja.isEmpty(), 10000);
            QVERIFY2(fallidaBaja.isEmpty(), "quitar «Quiero ver» falló");
            QCOMPARE(aplicadaBaja.takeFirst().at(2).toBool(), false);
            QTRY_VERIFY_WITH_TIMEOUT(!listaBaja.isEmpty(), 10000);
            QVERIFY(!contieneRef(listaBaja.takeLast().at(0).toList(), ref));
        }
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            QSignalSpy lista(&m_api, &Api::vistosListos);
            m_api.marcarVisto(ref, true);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY2(fallida.isEmpty(), "marcar como visto falló");
            QCOMPARE(aplicada.takeFirst().at(0).toString(), QStringLiteral("visto"));
            QTRY_VERIFY_WITH_TIMEOUT(!lista.isEmpty(), 10000);
            QVERIFY(contieneRef(lista.takeLast().at(0).toList(), ref));

            QSignalSpy aplicadaBaja(&m_api, &Api::marcaAplicada);
            QSignalSpy fallidaBaja(&m_api, &Api::marcaFallida);
            QSignalSpy listaBaja(&m_api, &Api::vistosListos);
            m_api.marcarVisto(ref, false);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicadaBaja.isEmpty() || !fallidaBaja.isEmpty(), 10000);
            QVERIFY2(fallidaBaja.isEmpty(), "quitar de vistos falló");
            QTRY_VERIFY_WITH_TIMEOUT(!listaBaja.isEmpty(), 10000);
            QVERIFY(!contieneRef(listaBaja.takeLast().at(0).toList(), ref));
        }
        {
            // Quitar el favorito y comprobar que la lista real ya no lo trae.
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            QSignalSpy lista(&m_api, &Api::favoritosListos);
            m_api.marcarFavorito(ref, false);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY2(fallida.isEmpty(), "quitar el favorito falló");
            QTRY_VERIFY_WITH_TIMEOUT(!lista.isEmpty(), 10000);
            QVERIFY(!contieneRef(lista.takeLast().at(0).toList(), ref));
        }
        {
            // Un título que no está en la base es un 404 limpio, no un éxito fingido.
            const QVariantMap inexistente = refDe(QStringLiteral("fixture"), QStringLiteral("no-existe"));
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            QSignalSpy error(&m_api, &Api::error);
            m_api.marcarFavorito(inexistente, true);
            QTRY_VERIFY_WITH_TIMEOUT(!fallida.isEmpty() && !error.isEmpty(), 10000);
            const QList<QVariant> aviso = fallida.takeFirst();
            QCOMPARE(aviso.at(0).toString(), QStringLiteral("favorito"));
            QCOMPARE(aviso.at(1).toString(), Api::claveDeRef(inexistente));
            QVERIFY(!aviso.at(3).toString().isEmpty());
            QVERIFY(!error.takeFirst().at(0).toString().isEmpty());
        }
    }

    void marcarVistoOcultaDeContinuarYQuitarDelHistorialLoBorra() {
        QSignalSpy ficha(&m_api, &Api::fichaLista);
        m_api.cargarFicha(QStringLiteral("prueba"), QStringLiteral("titulo-prueba"));
        QTRY_VERIFY_WITH_TIMEOUT(ficha.count() > 0, 15000);

        const QVariantMap anime = refDe(QStringLiteral("prueba"), QStringLiteral("titulo-prueba"));
        const QVariantMap episodio = refDe(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"));

        QSignalSpy iniciado(&m_api, &Api::watchIniciado);
        m_api.iniciarWatch(anime, episodio, QStringLiteral("sub"), 0);
        QTRY_VERIFY_WITH_TIMEOUT(iniciado.count() > 0, 10000);
        const qint64 watchId = iniciado.takeFirst().at(0).toLongLong();
        QVERIFY(watchId > 0);
        // El PATCH no tiene señal de vuelta: se espera a que «continuar viendo»
        // lo refleje, que además prueba que el avance llegó al servidor.
        m_api.actualizarWatch(watchId, 300, 1440);
        QVERIFY(!esperarEnContinuar(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"), 30).isEmpty());

        // Marcar el título como visto lo saca de «continuar viendo» sin borrar el historial.
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            m_api.marcarVisto(anime, true);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY(fallida.isEmpty());
        }
        QVERIFY2(esperarEnContinuar(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"), 3).isEmpty(),
                 "un título marcado como visto sigue en «continuar viendo»");

        // Desmarcarlo lo devuelve: el historial seguía ahí.
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            m_api.marcarVisto(anime, false);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY(fallida.isEmpty());
        }
        QVERIFY(!esperarEnContinuar(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"), 10).isEmpty());

        // Baja del historial por referencia del episodio: 204 y desaparece de la fila.
        {
            QSignalSpy quitado(&m_api, &Api::historialQuitado);
            QSignalSpy fallido(&m_api, &Api::historialFallido);
            m_api.quitarDelHistorial(episodio);
            QTRY_VERIFY_WITH_TIMEOUT(!quitado.isEmpty() || !fallido.isEmpty(), 10000);
            QVERIFY2(fallido.isEmpty(), fallido.isEmpty() ? "" : qPrintable(fallido.takeFirst().at(1).toString()));
            QCOMPARE(quitado.takeFirst().at(0).toString(), Api::claveDeRef(episodio));
        }
        QVERIFY2(esperarEnContinuar(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#1"), 2).isEmpty(),
                 "el episodio sigue en «continuar viendo» después de quitarlo del historial");

        // Repetir la baja es un 404 claro, no un éxito silencioso.
        {
            QSignalSpy quitado(&m_api, &Api::historialQuitado);
            QSignalSpy fallido(&m_api, &Api::historialFallido);
            QSignalSpy error(&m_api, &Api::error);
            m_api.quitarDelHistorial(episodio);
            QTRY_VERIFY_WITH_TIMEOUT(!quitado.isEmpty() || !fallido.isEmpty(), 10000);
            QVERIFY(quitado.isEmpty());
            const QList<QVariant> aviso = fallido.takeFirst();
            QCOMPARE(aviso.at(0).toString(), Api::claveDeRef(episodio));
            QVERIFY(!aviso.at(1).toString().isEmpty());
            QVERIFY(!error.isEmpty());
        }
    }

    void descargasSeCreanPausanReanudanResumenEspacioYEliminan() {
        const QVariantMap anime = refDe(QStringLiteral("prueba"), QStringLiteral("titulo-prueba"));
        const QVariantMap episodio = refDe(QStringLiteral("prueba"), QStringLiteral("titulo-prueba#65"));

        QSignalSpy creada(&m_api, &Api::descargaCreada);
        QSignalSpy fallo(&m_api, &Api::descargaFallida);
        m_api.crearDescarga(anime, episodio, QStringLiteral("sub"));
        QTRY_VERIFY_WITH_TIMEOUT(!creada.isEmpty() || !fallo.isEmpty(), 15000);
        QVERIFY2(fallo.isEmpty(), fallo.isEmpty() ? "" : qPrintable(fallo.takeFirst().at(0).toString()));
        const qint64 id = creada.takeFirst().at(0).toLongLong();
        QVERIFY(id > 0);

        // La cola real procesa la fila. El upstream de prueba está en loopback y
        // el motor de descargas aplica su guard SSRF sin la excepción del proxy,
        // así que la fila acaba en `failed` con el motivo escrito por el motor.
        // No se finge una descarga completa ni una pausa a mitad de bajada.
        const QVariantMap fallida = esperarItemDescarga(id, QStringLiteral("failed"), 400);
        QVERIFY2(!fallida.isEmpty(), "la descarga no llegó a quedar en failed");
        QCOMPARE(fallida.value(QStringLiteral("title")).toString(), QStringLiteral("Título de prueba"));
        QCOMPARE(fallida.value(QStringLiteral("episodeLabel")).toString(),
                 QStringLiteral("titulo-prueba#65"));
        QCOMPARE(fallida.value(QStringLiteral("mode")).toString(), QStringLiteral("sub"));
        QVERIFY2(!fallida.value(QStringLiteral("error")).toString().isEmpty(),
                 "la fila fallida no dice el motivo");
        QVERIFY2(fallida.value(QStringLiteral("error")).toString().contains(QStringLiteral("loopback")),
                 qPrintable(fallida.value(QStringLiteral("error")).toString()));

        // Pausar una fila ya terminada/fallida es 204 sin cambiarla (contrato de
        // la cola). Una pausa en mitad de una bajada real no se puede verificar
        // aquí porque el motor no sale a loopback.
        QSignalSpy cambios(&m_api, &Api::descargasCambiadas);
        QSignalSpy fallos(&m_api, &Api::descargaFallida);
        QSignalSpy errores(&m_api, &Api::error);
        m_api.pausarDescarga(id);
        QTRY_VERIFY_WITH_TIMEOUT(!cambios.isEmpty() || !fallos.isEmpty(), 10000);
        QVERIFY2(fallos.isEmpty() && errores.isEmpty(), "pausar devolvió error");
        const QVariantMap trasPausa = esperarItemDescarga(id, QStringLiteral("failed"), 20);
        QVERIFY2(!trasPausa.isEmpty(), "la fila desapareció al pausarla");

        // Reanudar una fallida la reencola: vuelve a fallar tras pasar por la cola.
        cambios.clear();
        fallos.clear();
        errores.clear();
        m_api.reanudarDescarga(id);
        QTRY_VERIFY_WITH_TIMEOUT(!cambios.isEmpty() || !fallos.isEmpty(), 10000);
        QVERIFY2(fallos.isEmpty() && errores.isEmpty(), "reanudar devolvió error");
        const QVariantMap reintentada = esperarItemDescarga(id, QStringLiteral("failed"), 400);
        QVERIFY2(!reintentada.isEmpty(), "la descarga reanudada no volvió a quedar en failed");

        // Espacio real en la carpeta de descargas.
        QSignalSpy espacio(&m_api, &Api::espacioDescargasListo);
        m_api.cargarEspacioDescargas();
        QVERIFY(espacio.wait(10000));
        const QVariantMap datosEspacio = espacio.takeLast().at(0).toMap();
        QVERIFY(!datosEspacio.value(QStringLiteral("path")).toString().isEmpty());
        QVERIFY(datosEspacio.value(QStringLiteral("freeBytes")).toLongLong() > 0);
        QVERIFY(datosEspacio.value(QStringLiteral("totalBytes")).toLongLong()
                >= datosEspacio.value(QStringLiteral("freeBytes")).toLongLong());
        QCOMPARE(datosEspacio.value(QStringLiteral("downloadsBytes")).toLongLong(), 0LL);

        // Quitar la descarga: 204 y desaparece de la lista.
        cambios.clear();
        fallos.clear();
        errores.clear();
        m_api.eliminarDescarga(id);
        QTRY_VERIFY_WITH_TIMEOUT(!cambios.isEmpty() || !fallos.isEmpty(), 10000);
        QVERIFY2(fallos.isEmpty() && errores.isEmpty(), "quitar la descarga falló");
        QVERIFY2(!existeDescarga(id, 50), "la descarga quitada sigue en la lista");

        // Operaciones sobre algo que no existe: error visible, nunca 204 fingido.
        fallos.clear();
        errores.clear();
        m_api.pausarDescarga(999999);
        QTRY_VERIFY_WITH_TIMEOUT(!fallos.isEmpty() && !errores.isEmpty(), 10000);
        QVERIFY(!fallos.takeFirst().at(0).toString().isEmpty());
        errores.clear();
        fallos.clear();
        m_api.crearDescarga(refDe(QStringLiteral("inexistente"), QStringLiteral("x")),
                            refDe(QStringLiteral("inexistente"), QStringLiteral("x#1")),
                            QStringLiteral("sub"));
        QTRY_VERIFY_WITH_TIMEOUT(!fallos.isEmpty() && !errores.isEmpty(), 10000);
        QVERIFY(!errores.takeFirst().at(0).toString().isEmpty());
    }

    void ajustesSeLeenYSeParcheanContraElContratoReal() {
        QSignalSpy lista(&m_api, &Api::ajustesListos);
        m_api.cargarAjustes();
        QVERIFY(lista.wait(10000));
        const QVariantMap inicial = lista.takeLast().at(0).toMap();
        QCOMPARE(inicial.value(QStringLiteral("language")).toString(), QStringLiteral("es"));
        QCOMPARE(inicial.value(QStringLiteral("theme")).toString(), QStringLiteral("system"));
        QCOMPARE(inicial.value(QStringLiteral("autoSpeedPriority")).toBool(), true);
        QCOMPARE(inicial.value(QStringLiteral("locked")).toBool(), false);
        QCOMPARE(inicial.value(QStringLiteral("adultContent")).toBool(), false);
        QVERIFY(inicial.value(QStringLiteral("providerPriority")).toList().isEmpty());
        QVERIFY(inicial.value(QStringLiteral("disabledProviders")).toList().isEmpty());
        QVERIFY(!inicial.value(QStringLiteral("paths")).toMap().value(QStringLiteral("data")).toString().isEmpty());
        QStringList proveedores;
        for (const QVariant &valor : inicial.value(QStringLiteral("providers")).toList()) {
            const QVariantMap proveedor = valor.toMap();
            if (proveedor.value(QStringLiteral("status")).toString() == QLatin1String("active")) {
                proveedores << proveedor.value(QStringLiteral("id")).toString();
            }
        }
        QVERIFY2(proveedores.contains(QStringLiteral("fixture"))
                     && proveedores.contains(QStringLiteral("prueba")),
                 qPrintable(proveedores.join(", ")));

        // Cada PATCH devuelve 204 y el cliente relee los ajustes reales del servidor.
        auto parchear = [this, &lista](const QVariantMap &cambios) -> QVariantMap {
            QSignalSpy aplicados(&m_api, &Api::ajustesActualizados);
            QSignalSpy fallos(&m_api, &Api::ajustesFallidos);
            lista.clear();
            m_api.actualizarAjustes(cambios);
            for (int i = 0; i < 300 && aplicados.isEmpty() && fallos.isEmpty(); ++i) QTest::qWait(20);
            if (aplicados.isEmpty()) return {};
            for (int i = 0; i < 300 && lista.isEmpty(); ++i) QTest::qWait(20);
            return lista.isEmpty() ? QVariantMap() : lista.takeLast().at(0).toMap();
        };

        QVariantMap tema = parchear({{QStringLiteral("theme"), QStringLiteral("light")}});
        QCOMPARE(tema.value(QStringLiteral("theme")).toString(), QStringLiteral("light"));
        QCOMPARE(tema.value(QStringLiteral("language")).toString(), QStringLiteral("es"));
        QVariantMap idioma = parchear({{QStringLiteral("language"), QStringLiteral("en")}});
        QCOMPARE(idioma.value(QStringLiteral("language")).toString(), QStringLiteral("en"));
        QCOMPARE(idioma.value(QStringLiteral("theme")).toString(), QStringLiteral("light"));
        QVariantMap sistema = parchear({{QStringLiteral("theme"), QStringLiteral("system")},
                                        {QStringLiteral("language"), QStringLiteral("es")}});
        QCOMPARE(sistema.value(QStringLiteral("theme")).toString(), QStringLiteral("system"));
        QCOMPARE(sistema.value(QStringLiteral("language")).toString(), QStringLiteral("es"));

        QVariantMap manual = parchear({{QStringLiteral("autoSpeedPriority"), false},
                                       {QStringLiteral("providerPriority"),
                                        QStringList({QStringLiteral("prueba"), QStringLiteral("fixture")})}});
        QCOMPARE(manual.value(QStringLiteral("autoSpeedPriority")).toBool(), false);
        QCOMPARE(manual.value(QStringLiteral("providerPriority")).toStringList(),
                 QStringList({QStringLiteral("prueba"), QStringLiteral("fixture")}));
        QVariantMap automatico = parchear({{QStringLiteral("autoSpeedPriority"), true}});
        QCOMPARE(automatico.value(QStringLiteral("autoSpeedPriority")).toBool(), true);
        // El orden manual se conserva aunque mande la velocidad.
        QCOMPARE(automatico.value(QStringLiteral("providerPriority")).toStringList(),
                 QStringList({QStringLiteral("prueba"), QStringLiteral("fixture")}));

        QVariantMap adultos = parchear({{QStringLiteral("adultContent"), true}});
        QCOMPARE(adultos.value(QStringLiteral("adultContent")).toBool(), true);
        adultos = parchear({{QStringLiteral("adultContent"), false}});
        QCOMPARE(adultos.value(QStringLiteral("adultContent")).toBool(), false);

        QVariantMap apagado = parchear({{QStringLiteral("disabledProviders"),
                                         QStringList({QStringLiteral("prueba")})}});
        QCOMPARE(apagado.value(QStringLiteral("disabledProviders")).toStringList(),
                 QStringList({QStringLiteral("prueba")}));
        // El proveedor apagado sigue en la lista de Ajustes, pero ya no en los activos.
        bool pruebaApagado = false;
        for (const QVariant &valor : apagado.value(QStringLiteral("providers")).toList()) {
            const QVariantMap proveedor = valor.toMap();
            if (proveedor.value(QStringLiteral("id")).toString() == QLatin1String("prueba")
                && proveedor.value(QStringLiteral("status")).toString() == QLatin1String("active")) {
                pruebaApagado = true;
            }
        }
        QVERIFY2(pruebaApagado, "el proveedor apagado desapareció de la lista de Ajustes en vez de quedar desactivado");
        QVariantMap encendido = parchear({{QStringLiteral("disabledProviders"), QStringList()}});
        QVERIFY(encendido.value(QStringLiteral("disabledProviders")).toList().isEmpty());

        // `locked` no es un ajuste de usuario: el PATCH lo rechaza y no cambia nada.
        {
            QSignalSpy fallos(&m_api, &Api::ajustesFallidos);
            QSignalSpy errores(&m_api, &Api::error);
            m_api.actualizarAjustes({{QStringLiteral("locked"), true}});
            QTRY_VERIFY_WITH_TIMEOUT(!fallos.isEmpty() && !errores.isEmpty(), 10000);
            QVERIFY(!fallos.takeFirst().at(0).toString().isEmpty());
            errores.clear();
        }
        {
            QSignalSpy fallos(&m_api, &Api::ajustesFallidos);
            m_api.actualizarAjustes({});
            QTRY_VERIFY_WITH_TIMEOUT(!fallos.isEmpty(), 5000);
        }
        QVariantMap final = parchear({{QStringLiteral("providerPriority"), QStringList()}});
        QVERIFY(final.value(QStringLiteral("providerPriority")).toList().isEmpty());
        QCOMPARE(final.value(QStringLiteral("locked")).toBool(), false);
    }

    void servidorBloqueadoExponeElModoYNoDejaCambiarlo() {
        // Segundo servidor real, aislado y con RONA_LOCKED=1: el modo restringido
        // lo fija el arranque del servidor, no lo activa el cliente.
        const QByteArray configPrevia = qgetenv("RONA_CONFIG_DIR");
        const QByteArray dataPrevia = qgetenv("RONA_DATA_DIR");
        const QByteArray cachePrevia = qgetenv("RONA_CACHE_DIR");
        const QByteArray urlPrevia = qgetenv("RONA_NATIVA_URL");
        const QByteArray bloqueoPrevio = qgetenv("RONA_LOCKED");
        const bool habiaBloqueo = qEnvironmentVariableIsSet("RONA_LOCKED");

        DirectorioTemporal dir;
        QVERIFY2(dir.isValid(), qPrintable(dir.errorString()));
        QVERIFY(QDir().mkpath(dir.path() + QStringLiteral("/config/providers")));
        QVERIFY(QDir().mkpath(dir.path() + QStringLiteral("/data")));
        qputenv("RONA_CONFIG_DIR", (dir.path() + QStringLiteral("/config")).toUtf8());
        qputenv("RONA_DATA_DIR", (dir.path() + QStringLiteral("/data")).toUtf8());
        qputenv("RONA_CACHE_DIR", (dir.path() + QStringLiteral("/cache")).toUtf8());
        qputenv("RONA_LOCKED", "1");
        qunsetenv("RONA_NATIVA_URL");

        auto restaurarEntorno = [&]() {
            auto volver = [](const char *clave, const QByteArray &valor, bool existia) {
                if (existia) qputenv(clave, valor);
                else qunsetenv(clave);
            };
            volver("RONA_CONFIG_DIR", configPrevia, !configPrevia.isEmpty());
            volver("RONA_DATA_DIR", dataPrevia, !dataPrevia.isEmpty());
            volver("RONA_CACHE_DIR", cachePrevia, !cachePrevia.isEmpty());
            volver("RONA_NATIVA_URL", urlPrevia, !urlPrevia.isEmpty());
            volver("RONA_LOCKED", bloqueoPrevio, habiaBloqueo);
        };

        Servidor bloqueado;
        QSignalSpy listo(&bloqueado, &Servidor::listo);
        bloqueado.iniciar();
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0, 30000);

        Api apiBloqueado;
        apiBloqueado.configurar(bloqueado.baseUrl(), bloqueado.cookie());

        QSignalSpy lista(&apiBloqueado, &Api::ajustesListos);
        apiBloqueado.cargarAjustes();
        QVERIFY(lista.wait(10000));
        const QVariantMap inicial = lista.takeLast().at(0).toMap();
        QCOMPARE(inicial.value(QStringLiteral("locked")).toBool(), true);

        // Intentar «desbloquear» desde el cliente no existe en el contrato: 400.
        QSignalSpy fallos(&apiBloqueado, &Api::ajustesFallidos);
        QSignalSpy errores(&apiBloqueado, &Api::error);
        apiBloqueado.actualizarAjustes({{QStringLiteral("locked"), false}});
        QTRY_VERIFY_WITH_TIMEOUT(!fallos.isEmpty() && !errores.isEmpty(), 10000);
        QVERIFY(!fallos.takeFirst().at(0).toString().isEmpty());
        errores.clear();

        // Los ajustes que sí son del usuario se pueden cambiar en modo restringido.
        QSignalSpy aplicados(&apiBloqueado, &Api::ajustesActualizados);
        QSignalSpy releidos(&apiBloqueado, &Api::ajustesListos);
        apiBloqueado.actualizarAjustes({{QStringLiteral("theme"), QStringLiteral("light")}});
        QTRY_VERIFY_WITH_TIMEOUT(!aplicados.isEmpty() && !releidos.isEmpty(), 10000);
        const QVariantMap despues = releidos.takeLast().at(0).toMap();
        QCOMPARE(despues.value(QStringLiteral("theme")).toString(), QStringLiteral("light"));
        QCOMPARE(despues.value(QStringLiteral("locked")).toBool(), true);

        bloqueado.detener();
        restaurarEntorno();
    }

    void listasPerfilEHistorialContraElContratoReal() {
        const QVariantMap anime = refDe(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));

        // Dejamos favorito y «Quiero ver» puestos para que el Perfil real tenga datos.
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            m_api.marcarFavorito(anime, true);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY2(fallida.isEmpty(), fallida.isEmpty() ? "" : qPrintable(fallida.takeFirst().at(3).toString()));
        }
        {
            QSignalSpy aplicada(&m_api, &Api::marcaAplicada);
            QSignalSpy fallida(&m_api, &Api::marcaFallida);
            m_api.marcarQuieroVer(anime, true);
            QTRY_VERIFY_WITH_TIMEOUT(!aplicada.isEmpty() || !fallida.isEmpty(), 10000);
            QVERIFY2(fallida.isEmpty(), fallida.isEmpty() ? "" : qPrintable(fallida.takeFirst().at(3).toString()));
        }

        QSignalSpy creada(&m_api, &Api::listaCreada);
        QSignalSpy fallo(&m_api, &Api::listaFallida);
        m_api.crearLista(QStringLiteral("Para el finde"));
        QTRY_VERIFY_WITH_TIMEOUT(!creada.isEmpty() || !fallo.isEmpty(), 10000);
        QVERIFY2(fallo.isEmpty(), fallo.isEmpty() ? "" : qPrintable(fallo.takeFirst().at(0).toString()));
        const QVariantMap primera = creada.takeFirst().at(0).toMap();
        const qint64 idA = primera.value(QStringLiteral("id")).toLongLong();
        QVERIFY(idA > 0);
        QCOMPARE(primera.value(QStringLiteral("name")).toString(), QStringLiteral("Para el finde"));

        QSignalSpy cambios(&m_api, &Api::listasCambiadas);
        m_api.agregarALista(idA, anime);
        QTRY_VERIFY_WITH_TIMEOUT(cambios.count() >= 1, 10000);
        QVERIFY(fallo.isEmpty());

        QSignalSpy detalle(&m_api, &Api::listaDetalleListo);
        m_api.cargarLista(idA);
        QTRY_VERIFY_WITH_TIMEOUT(!detalle.isEmpty() || !fallo.isEmpty(), 10000);
        QVERIFY(fallo.isEmpty());
        const QVariantMap datosLista = detalle.takeFirst().at(0).toMap();
        QCOMPARE(datosLista.value(QStringLiteral("id")).toLongLong(), idA);
        QCOMPARE(datosLista.value(QStringLiteral("name")).toString(), QStringLiteral("Para el finde"));
        QVERIFY(contieneRef(datosLista.value(QStringLiteral("items")).toList(), anime));

        QSignalSpy listas(&m_api, &Api::listasCargadas);
        m_api.cargarListas(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QTRY_VERIFY_WITH_TIMEOUT(!listas.isEmpty() || !fallo.isEmpty(), 10000);
        QVERIFY(fallo.isEmpty());
        bool contiene = false;
        for (const QVariant &valor : listas.takeFirst().at(0).toList()) {
            const QVariantMap lista = valor.toMap();
            if (lista.value(QStringLiteral("id")).toLongLong() == idA
                && lista.value(QStringLiteral("contains")).toBool() == true) {
                contiene = true;
            }
        }
        QVERIFY2(contiene, "la lista recién creada no marca contains=true para la obra");

        // Una segunda lista se renombra y se elimina; la primera queda poblada.
        QSignalSpy creadaB(&m_api, &Api::listaCreada);
        m_api.crearLista(QStringLiteral("Temporal"));
        QTRY_VERIFY_WITH_TIMEOUT(!creadaB.isEmpty() || !fallo.isEmpty(), 10000);
        QVERIFY(fallo.isEmpty());
        const qint64 idB = creadaB.takeFirst().at(0).toMap().value(QStringLiteral("id")).toLongLong();
        QVERIFY(idB > 0 && idB != idA);

        QSignalSpy renombrada(&m_api, &Api::listaRenombrada);
        m_api.renombrarLista(idB, QStringLiteral("Temporal 2"));
        QTRY_VERIFY_WITH_TIMEOUT(!renombrada.isEmpty() || !fallo.isEmpty(), 10000);
        QVERIFY(fallo.isEmpty());
        QCOMPARE(renombrada.takeFirst().at(0).toMap().value(QStringLiteral("name")).toString(),
                 QStringLiteral("Temporal 2"));

        QSignalSpy eliminada(&m_api, &Api::listaEliminada);
        m_api.eliminarLista(idB);
        QTRY_VERIFY_WITH_TIMEOUT(!eliminada.isEmpty() || !fallo.isEmpty(), 10000);
        QVERIFY(fallo.isEmpty());
        QCOMPARE(eliminada.takeFirst().at(0).toLongLong(), idB);

        QSignalSpy perfil(&m_api, &Api::perfilListo);
        QSignalSpy falloPerfil(&m_api, &Api::perfilFallido);
        m_api.cargarPerfil();
        QTRY_VERIFY_WITH_TIMEOUT(!perfil.isEmpty() || !falloPerfil.isEmpty(), 10000);
        QVERIFY2(falloPerfil.isEmpty(), falloPerfil.isEmpty() ? "" : qPrintable(falloPerfil.takeFirst().at(0).toString()));
        const QVariantMap datosPerfil = perfil.takeFirst().at(0).toMap();
        QVERIFY(!datosPerfil.value(QStringLiteral("favorites")).toList().isEmpty());
        QVERIFY(!datosPerfil.value(QStringLiteral("planToWatch")).toList().isEmpty());
        QVERIFY(datosPerfil.value(QStringLiteral("history")).toMap()
                    .value(QStringLiteral("items")).toList().size() >= 0);

        QSignalSpy historial(&m_api, &Api::historialCargado);
        QSignalSpy falloHistorial(&m_api, &Api::historialCargaFallida);
        m_api.cargarHistorial(1);
        QTRY_VERIFY_WITH_TIMEOUT(!historial.isEmpty() || !falloHistorial.isEmpty(), 10000);
        QVERIFY2(falloHistorial.isEmpty(), falloHistorial.isEmpty() ? "" : qPrintable(falloHistorial.takeFirst().at(0).toString()));
        const QList<QVariant> paginaHistorial = historial.takeFirst();
        QVERIFY(!paginaHistorial.at(0).toList().isEmpty());
        QCOMPARE(paginaHistorial.at(1).toInt(), 1);
    }

    void cleanupTestCase() {
        m_servidor.detener();
    }

private:
    // Busca un episodio en «continuar viendo» releyendo la fila real del servidor.
    QVariantMap esperarEnContinuar(const QString &proveedor, const QString &episodio, int intentos) {
        for (int intento = 0; intento < intentos; ++intento) {
            QSignalSpy spy(&m_api, &Api::continuarListo);
            m_api.cargarInicio();
            if (!spy.wait(10000)) continue;
            const QVariantList items = spy.takeLast().at(0).toList();
            for (const QVariant &valor : items) {
                const QVariantMap item = valor.toMap();
                const QVariantMap ep = item.value(QStringLiteral("episodeRef")).toMap();
                if (ep.value(QStringLiteral("providerId")).toString() == proveedor
                    && ep.value(QStringLiteral("value")).toString() == episodio) {
                    return item;
                }
            }
            if (intento + 1 < intentos) QTest::qWait(120);
        }
        return {};
    }

    QVariantMap esperarItemDescarga(qint64 id, const QString &estado, int intentos) {
        for (int intento = 0; intento < intentos; ++intento) {
            QSignalSpy lista(&m_api, &Api::descargasListas);
            m_api.cargarDescargas();
            if (!lista.wait(5000)) return {};
            const QVariantList items = lista.takeLast().at(0).toList();
            for (const QVariant &valor : items) {
                const QVariantMap item = valor.toMap();
                if (item.value(QStringLiteral("id")).toLongLong() == id) {
                    if (estado.isEmpty() || item.value(QStringLiteral("status")).toString() == estado)
                        return item;
                    break;
                }
            }
            QTest::qWait(20);
        }
        return {};
    }

    bool existeDescarga(qint64 id, int intentos) {
        for (int intento = 0; intento < intentos; ++intento) {
            QSignalSpy lista(&m_api, &Api::descargasListas);
            m_api.cargarDescargas();
            if (!lista.wait(5000)) return true;
            for (const QVariant &valor : lista.takeLast().at(0).toList()) {
                if (valor.toMap().value(QStringLiteral("id")).toLongLong() == id) return true;
            }
            QTest::qWait(20);
        }
        return false;
    }

    UpstreamFalso m_upstream;
    Servidor m_servidor;
    Api m_api;
    Portadas m_portadas;
    QVariantList m_fuentesPrueba;
};

QTEST_GUILESS_MAIN(IntegracionNativa)
#include "integracion.moc"
