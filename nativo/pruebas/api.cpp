// Pruebas del cliente HTTP nativo contra un servidor local controlado:
// errores de búsqueda, cancelación, respuestas viejas y paginación de episodios.

#include <QHash>
#include <QHostAddress>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPointer>
#include <QSet>
#include <QSignalSpy>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTest>
#include <QTimer>
#include <QUrl>
#include <QUrlQuery>
#include <QVariantList>
#include <QVariantMap>

#include "api.h"

namespace {

class ServidorFalsoApi : public QObject {
    Q_OBJECT

public:
    explicit ServidorFalsoApi(QObject *parent = nullptr) : QObject(parent) {
        connect(&m_servidor, &QTcpServer::newConnection, this, &ServidorFalsoApi::aceptar);
    }

    bool iniciar() { return m_servidor.listen(QHostAddress::LocalHost, 0); }

    QString baseUrl() const {
        return QStringLiteral("http://127.0.0.1:%1").arg(m_servidor.serverPort());
    }

    void limpiarRutas() { rutas.clear(); }

    QStringList rutas;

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
                const QString metodo = QString::fromLatin1(primera.value(0));
                const QString objetivo = QString::fromLatin1(primera.value(1));
                rutas.append(objetivo);
                m_respondidas.insert(socket);

                const QUrl url(QStringLiteral("http://local") + objetivo);
                const QString ruta = url.path();
                const QUrlQuery consulta(url);

                if (ruta == QLatin1String("/api/watch") && metodo == QLatin1String("POST")) {
                    responder(socket, 201, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"id\":77}"));
                    return;
                }
                if (ruta == QLatin1String("/api/watch/77") && metodo == QLatin1String("PATCH")) {
                    responder(socket, 204, QByteArrayLiteral("application/json"), QByteArray());
                    return;
                }
                if (ruta == QLatin1String("/api/stream/resolve")
                    && metodo == QLatin1String("POST")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"sources\":[{\"url\":\"/stream/t/resolve\","
                                                "\"kind\":\"hls\"}]}"),
                              350);
                    return;
                }

                if (ruta == QLatin1String("/api/discover/top100")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"items\":[{\"anilistId\":1,\"title\":\"Top Uno\","
                                                "\"cover\":\"/api/anilist/image/cover/1\",\"score\":88}]}"));
                    return;
                }
                if (ruta == QLatin1String("/api/discover/trending")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"items\":[{\"anilistId\":2,\"title\":\"Popular Dos\","
                                                "\"cover\":\"/api/anilist/image/cover/2\"}]}"));
                    return;
                }
                if (ruta == QLatin1String("/api/discover/movies")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"items\":[{\"anilistId\":3,\"title\":\"Película Tres\","
                                                "\"cover\":\"/api/anilist/image/cover/3\"}]}"));
                    return;
                }
                if (ruta == QLatin1String("/api/watch/history")) {
                    const int numero = consulta.queryItemValue(QStringLiteral("page")).toInt();
                    QJsonObject item;
                    item.insert(QStringLiteral("id"), 11);
                    item.insert(QStringLiteral("title"), QStringLiteral("Aurora Nocturna"));
                    item.insert(QStringLiteral("episodeNumber"), 3);
                    item.insert(QStringLiteral("ratio"), 0.25);
                    item.insert(QStringLiteral("finished"), false);
                    QJsonArray items;
                    items.append(item);
                    QJsonObject cuerpo;
                    cuerpo.insert(QStringLiteral("items"), items);
                    cuerpo.insert(QStringLiteral("page"), numero <= 0 ? 1 : numero);
                    cuerpo.insert(QStringLiteral("hasMore"), numero <= 1);
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
                    return;
                }
                if (ruta == QLatin1String("/api/profile")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"favorites\":[{\"title\":\"Favorita\"}],"
                                                "\"watched\":[],\"planToWatch\":[{\"title\":\"Pendiente\"}],"
                                                "\"history\":{\"items\":[{\"title\":\"Última\"}],"
                                                "\"page\":1,\"hasMore\":false}}"));
                    return;
                }
                if (ruta == QLatin1String("/api/lists") && metodo == QLatin1String("GET")) {
                    const QString providerId = consulta.queryItemValue(QStringLiteral("providerId"));
                    QJsonObject lista;
                    lista.insert(QStringLiteral("id"), 7);
                    lista.insert(QStringLiteral("name"), QStringLiteral("Finde"));
                    lista.insert(QStringLiteral("itemCount"), 2);
                    if (!providerId.isEmpty()) lista.insert(QStringLiteral("contains"), true);
                    QJsonArray listas;
                    listas.append(lista);
                    QJsonObject cuerpo;
                    cuerpo.insert(QStringLiteral("lists"), listas);
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
                    return;
                }
                if (ruta == QLatin1String("/api/lists") && metodo == QLatin1String("POST")) {
                    responder(socket, 201, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"id\":8,\"name\":\"Nueva\",\"itemCount\":0}"));
                    return;
                }
                if (ruta == QLatin1String("/api/lists/7") && metodo == QLatin1String("GET")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"id\":7,\"name\":\"Finde\",\"items\":[{\"title\":\"Aurora\","
                                                "\"ref\":{\"providerId\":\"p\",\"value\":\"r\"}}]}"));
                    return;
                }
                if (ruta == QLatin1String("/api/lists/7") && metodo == QLatin1String("PATCH")) {
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QByteArrayLiteral("{\"id\":7,\"name\":\"Renombrada\",\"itemCount\":2}"));
                    return;
                }
                if (ruta == QLatin1String("/api/lists/7") && metodo == QLatin1String("DELETE")) {
                    responder(socket, 204, QByteArrayLiteral("application/json"), QByteArray());
                    return;
                }
                if (ruta == QLatin1String("/api/lists/7/items")
                    && (metodo == QLatin1String("POST") || metodo == QLatin1String("DELETE"))) {
                    responder(socket, 204, QByteArrayLiteral("application/json"), QByteArray());
                    return;
                }

                if (ruta == QLatin1String("/api/search")) {
                    const QString q = consulta.queryItemValue(QStringLiteral("q"));
                    if (q == QLatin1String("error-http")) {
                        responder(socket, 503, QByteArrayLiteral("application/json"),
                                  QByteArrayLiteral("{\"error\":\"detalle crudo del servidor\"}"));
                        return;
                    }
                    if (q == QLatin1String("lento")) {
                        responder(socket, 200, QByteArrayLiteral("text/event-stream"),
                                  QByteArrayLiteral("data: {\"type\":\"results\",\"providerId\":\"falso\","
                                                    "\"results\":[{\"title\":\"Tarde\"}]}\n\n"),
                                  350);
                        return;
                    }
                    QJsonObject item;
                    item.insert(QStringLiteral("title"), QStringLiteral("Normal"));
                    QJsonObject ref;
                    ref.insert(QStringLiteral("providerId"), QStringLiteral("falso"));
                    ref.insert(QStringLiteral("value"), QStringLiteral("normal"));
                    item.insert(QStringLiteral("ref"), ref);
                    QJsonArray resultados;
                    resultados.append(item);
                    QJsonObject evento;
                    evento.insert(QStringLiteral("type"), QStringLiteral("results"));
                    evento.insert(QStringLiteral("providerId"), QStringLiteral("falso"));
                    evento.insert(QStringLiteral("results"), resultados);
                    const QByteArray cuerpo =
                        QByteArrayLiteral("data: ")
                        + QJsonDocument(evento).toJson(QJsonDocument::Compact)
                        + QByteArrayLiteral("\n\n");
                    responder(socket, 200, QByteArrayLiteral("text/event-stream"), cuerpo);
                    return;
                }

                if (ruta == QLatin1String("/api/anime/paginado/serie")) {
                    QJsonObject detalle;
                    detalle.insert(QStringLiteral("title"), QStringLiteral("Serie paginada"));
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(detalle).toJson(QJsonDocument::Compact));
                    return;
                }

                if (ruta == QLatin1String("/api/anime/paginado/serie/episodes")) {
                    int page = consulta.queryItemValue(QStringLiteral("page")).toInt();
                    if (page <= 0) page = 1;
                    QJsonArray episodios;
                    auto anadir = [&episodios](int numero) {
                        QJsonObject ep;
                        ep.insert(QStringLiteral("number"), numero);
                        ep.insert(QStringLiteral("title"), QStringLiteral("Episodio %1").arg(numero));
                        episodios.append(ep);
                    };
                    bool hasMore = false;
                    if (page == 1) {
                        anadir(1);
                        anadir(2);
                        hasMore = true;
                    } else if (page == 2) {
                        anadir(3);
                        anadir(4);
                        hasMore = true;
                    } else if (page == 3) {
                        anadir(5);
                    }
                    QJsonObject cuerpo;
                    cuerpo.insert(QStringLiteral("episodes"), episodios);
                    cuerpo.insert(QStringLiteral("page"), page);
                    cuerpo.insert(QStringLiteral("hasMore"), hasMore);
                    cuerpo.insert(QStringLiteral("total"), 5);
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
                    return;
                }

                if (ruta == QLatin1String("/api/anime/lento/primera")) {
                    QJsonObject detalle;
                    detalle.insert(QStringLiteral("title"), QStringLiteral("Vieja"));
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(detalle).toJson(QJsonDocument::Compact), 500);
                    return;
                }

                if (ruta == QLatin1String("/api/anime/lento/primera/episodes")) {
                    QJsonObject ep;
                    ep.insert(QStringLiteral("number"), 99);
                    QJsonArray episodios;
                    episodios.append(ep);
                    QJsonObject cuerpo;
                    cuerpo.insert(QStringLiteral("episodes"), episodios);
                    cuerpo.insert(QStringLiteral("page"), 1);
                    cuerpo.insert(QStringLiteral("hasMore"), false);
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(cuerpo).toJson(QJsonDocument::Compact), 500);
                    return;
                }

                if (ruta == QLatin1String("/api/anime/rapido/segunda")) {
                    QJsonObject detalle;
                    detalle.insert(QStringLiteral("title"), QStringLiteral("Nueva"));
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(detalle).toJson(QJsonDocument::Compact));
                    return;
                }

                if (ruta == QLatin1String("/api/anime/rapido/segunda/episodes")) {
                    QJsonObject ep;
                    ep.insert(QStringLiteral("number"), 7);
                    QJsonArray episodios;
                    episodios.append(ep);
                    QJsonObject cuerpo;
                    cuerpo.insert(QStringLiteral("episodes"), episodios);
                    cuerpo.insert(QStringLiteral("page"), 1);
                    cuerpo.insert(QStringLiteral("hasMore"), false);
                    responder(socket, 200, QByteArrayLiteral("application/json"),
                              QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
                    return;
                }

                responder(socket, 404, QByteArrayLiteral("application/json"),
                          QByteArrayLiteral("{\"error\":\"no existe\"}"));
            });
            connect(socket, &QTcpSocket::disconnected, this, [this, socket]() {
                m_buffers.remove(socket);
                m_respondidas.remove(socket);
                socket->deleteLater();
            });
        }
    }

private:
    void responder(QTcpSocket *socket, int estado, const QByteArray &tipo,
                   const QByteArray &cuerpo, int retrasoMs = 0) {
        QPointer<QTcpSocket> guardia(socket);
        auto escribir = [guardia, estado, tipo, cuerpo]() {
            if (!guardia || guardia->state() != QAbstractSocket::ConnectedState) return;
            const QByteArray razon = estado == 200   ? QByteArrayLiteral("OK")
                                     : estado == 201 ? QByteArrayLiteral("Created")
                                     : estado == 204 ? QByteArrayLiteral("No Content")
                                     : estado == 503 ? QByteArrayLiteral("Service Unavailable")
                                                     : QByteArrayLiteral("Not Found");
            const QByteArray respuesta =
                "HTTP/1.1 " + QByteArray::number(estado) + " " + razon + "\r\nContent-Type: "
                + tipo + "\r\nContent-Length: " + QByteArray::number(cuerpo.size())
                + "\r\nConnection: close\r\n\r\n" + cuerpo;
            guardia->write(respuesta);
            guardia->flush();
            guardia->disconnectFromHost();
        };
        if (retrasoMs > 0) {
            QTimer::singleShot(retrasoMs, this, escribir);
        } else {
            escribir();
        }
    }

    QTcpServer m_servidor;
    QHash<QTcpSocket *, QByteArray> m_buffers;
    QSet<QTcpSocket *> m_respondidas;
};

}  // namespace

class ApiNativa : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QVERIFY(m_servidor.iniciar());
        m_api.configurar(m_servidor.baseUrl(), QStringLiteral("nn_session=prueba"));
    }

    void falloDeConexionEmiteErrorYConservaElCuerpoCrudo() {
        QSignalSpy errores(&m_api, &Api::error);
        QSignalSpy fin(&m_api, &Api::busquedaTerminada);
        m_api.buscar(QStringLiteral("error-http"));
        QTRY_VERIFY_WITH_TIMEOUT(fin.count() > 0, 5000);
        QCOMPARE(errores.count(), 1);
        QCOMPARE(errores.takeFirst().at(0).toString(),
                 QStringLiteral("detalle crudo del servidor"));

        QTcpServer cerrado;
        QVERIFY(cerrado.listen(QHostAddress::LocalHost, 0));
        const quint16 puerto = cerrado.serverPort();
        cerrado.close();

        Api sinConexion;
        sinConexion.configurar(QStringLiteral("http://127.0.0.1:%1").arg(puerto),
                               QStringLiteral("nn_session=prueba"));
        QSignalSpy erroresSinConexion(&sinConexion, &Api::error);
        QSignalSpy finSinConexion(&sinConexion, &Api::busquedaTerminada);
        sinConexion.buscar(QStringLiteral("x"));
        QTRY_VERIFY_WITH_TIMEOUT(finSinConexion.count() > 0, 5000);
        QCOMPARE(erroresSinConexion.count(), 1);
        QCOMPARE(erroresSinConexion.takeFirst().at(0).toString(),
                 QStringLiteral("No se pudo conectar con el servidor local."));
    }

    void cancelarBusquedaAbortaLaActivaSinAvisar() {
        m_servidor.limpiarRutas();
        QSignalSpy resultados(&m_api, &Api::busquedaResultados);
        QSignalSpy fin(&m_api, &Api::busquedaTerminada);
        QSignalSpy errores(&m_api, &Api::error);

        m_api.buscar(QStringLiteral("lento"));
        QTRY_VERIFY_WITH_TIMEOUT(
            m_servidor.rutas.contains(QStringLiteral("/api/search?q=lento")), 5000);
        m_api.cancelarBusqueda();
        QTest::qWait(450);

        QCOMPARE(resultados.count(), 0);
        QCOMPARE(fin.count(), 0);
        QCOMPARE(errores.count(), 0);

        m_api.buscar(QStringLiteral("lento"));
        QTRY_VERIFY_WITH_TIMEOUT(
            m_servidor.rutas.contains(QStringLiteral("/api/search?q=lento")), 5000);
        m_servidor.limpiarRutas();
        m_api.buscar(QStringLiteral("normal"));
        QTRY_VERIFY_WITH_TIMEOUT(fin.count() > 0, 5000);
        QCOMPARE(errores.count(), 0);
        QVERIFY(resultados.count() > 0);
        const QVariantList items = resultados.takeFirst().at(0).toList();
        QCOMPARE(items.first().toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Normal"));
        QTest::qWait(450);
        QCOMPARE(fin.count(), 1);
        QCOMPARE(errores.count(), 0);
    }

    void fichaNoSeMezclaConRespuestasViejas() {
        m_servidor.limpiarRutas();
        QSignalSpy fichas(&m_api, &Api::fichaLista);
        QSignalSpy episodios(&m_api, &Api::episodiosListos);
        QSignalSpy errores(&m_api, &Api::error);

        m_api.cargarFicha(QStringLiteral("lento"), QStringLiteral("primera"));
        QTRY_VERIFY_WITH_TIMEOUT(
            m_servidor.rutas.contains(QStringLiteral("/api/anime/lento/primera"))
                && m_servidor.rutas.contains(QStringLiteral("/api/anime/lento/primera/episodes")),
            5000);
        m_api.cargarFicha(QStringLiteral("rapido"), QStringLiteral("segunda"));
        QTRY_VERIFY_WITH_TIMEOUT(fichas.count() > 0 && episodios.count() > 0, 5000);
        QTest::qWait(650);

        QCOMPARE(errores.count(), 0);
        QCOMPARE(fichas.count(), 1);
        QCOMPARE(episodios.count(), 1);
        QCOMPARE(fichas.first().at(0).toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Nueva"));
        const QVariantList lista = episodios.first().at(0).toList();
        QCOMPARE(lista.size(), 1);
        QCOMPARE(lista.first().toMap().value(QStringLiteral("number")).toInt(), 7);
    }

    void cancelarReproduccionDescartaLaResolucionEnCurso() {
        m_servidor.limpiarRutas();
        QSignalSpy fuentes(&m_api, &Api::fuentesListas);
        QSignalSpy errores(&m_api, &Api::error);
        m_api.reproducirEpisodio(QStringLiteral("p"), QStringLiteral("e#1"),
                                 QStringLiteral("sub"));
        QTRY_VERIFY_WITH_TIMEOUT(
            m_servidor.rutas.contains(QStringLiteral("/api/stream/resolve")), 5000);
        m_api.cancelarReproduccion();
        QTest::qWait(450);
        QCOMPARE(fuentes.count(), 0);
        QCOMPARE(errores.count(), 0);
    }

    void esperarWatchPendienteProcesaElAltaYElAvance() {
        QSignalSpy iniciados(&m_api, &Api::watchIniciado);
        QVariantMap anime{{QStringLiteral("providerId"), QStringLiteral("p")},
                          {QStringLiteral("value"), QStringLiteral("a")}};
        QVariantMap episodio{{QStringLiteral("providerId"), QStringLiteral("p")},
                             {QStringLiteral("value"), QStringLiteral("a#1")}};
        m_api.iniciarWatch(anime, episodio, QStringLiteral("sub"), 0);
        QVERIFY(m_api.esperarWatchPendiente(2000));
        QTRY_COMPARE_WITH_TIMEOUT(iniciados.count(), 1, 3000);
        QCOMPARE(iniciados.first().at(0).toLongLong(), qint64(77));

        m_api.actualizarWatch(77, 12.5, 1440.0);
        QVERIFY(m_api.esperarWatchPendiente(2000));
    }

    void cargaTodasLasPaginasDeEpisodios() {
        m_servidor.limpiarRutas();
        QSignalSpy fichas(&m_api, &Api::fichaLista);
        QSignalSpy episodios(&m_api, &Api::episodiosListos);
        QSignalSpy errores(&m_api, &Api::error);

        m_api.cargarFicha(QStringLiteral("paginado"), QStringLiteral("serie"));
        QTRY_VERIFY_WITH_TIMEOUT(episodios.count() > 0 || errores.count() > 0, 5000);
        QVERIFY2(errores.isEmpty(),
                 errores.isEmpty() ? "" : qPrintable(errores.takeFirst().at(0).toString()));
        QCOMPARE(fichas.count(), 1);
        QCOMPARE(episodios.count(), 1);

        const QVariantList lista = episodios.takeFirst().at(0).toList();
        QCOMPARE(lista.size(), 5);
        QVariantList numeros;
        for (const QVariant &valor : lista) {
            numeros.append(valor.toMap().value(QStringLiteral("number")).toInt());
        }
        QCOMPARE(numeros, QVariantList({1, 2, 3, 4, 5}));
        QVERIFY(m_servidor.rutas.contains(QStringLiteral("/api/anime/paginado/serie/episodes")));
        QVERIFY(m_servidor.rutas.contains(
            QStringLiteral("/api/anime/paginado/serie/episodes?page=2")));
        QVERIFY(m_servidor.rutas.contains(
            QStringLiteral("/api/anime/paginado/serie/episodes?page=3")));
    }

    void descubrimientoHistorialPerfilYListasLleganPorLaApi() {
        m_servidor.limpiarRutas();

        QSignalSpy top(&m_api, &Api::descubrimientoTopListo);
        QSignalSpy popular(&m_api, &Api::descubrimientoPopularListo);
        QSignalSpy peliculas(&m_api, &Api::descubrimientoPeliculasListo);
        QSignalSpy falloDescubrimiento(&m_api, &Api::descubrimientoFallido);
        m_api.cargarDescubrimiento();
        QTRY_VERIFY_WITH_TIMEOUT(top.count() == 1 && popular.count() == 1
                                     && peliculas.count() == 1, 5000);
        QVERIFY(falloDescubrimiento.isEmpty());
        QCOMPARE(top.takeFirst().at(0).toList().first().toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Top Uno"));
        QCOMPARE(popular.takeFirst().at(0).toList().first().toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Popular Dos"));
        QCOMPARE(peliculas.takeFirst().at(0).toList().first().toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Película Tres"));
        QVERIFY(m_servidor.rutas.contains(QStringLiteral("/api/discover/top100")));
        QVERIFY(m_servidor.rutas.contains(QStringLiteral("/api/discover/trending")));
        QVERIFY(m_servidor.rutas.contains(QStringLiteral("/api/discover/movies?limit=30")));

        QSignalSpy historial(&m_api, &Api::historialCargado);
        QSignalSpy falloHistorial(&m_api, &Api::historialCargaFallida);
        m_api.cargarHistorial(1);
        QTRY_COMPARE_WITH_TIMEOUT(historial.count(), 1, 5000);
        QVERIFY(falloHistorial.isEmpty());
        const QList<QVariant> carga = historial.takeFirst();
        QCOMPARE(carga.at(0).toList().size(), 1);
        QCOMPARE(carga.at(0).toList().first().toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Aurora Nocturna"));
        QCOMPARE(carga.at(1).toInt(), 1);
        QCOMPARE(carga.at(2).toBool(), true);
        QVERIFY(m_servidor.rutas.contains(QStringLiteral("/api/watch/history?page=1")));

        QSignalSpy perfil(&m_api, &Api::perfilListo);
        QSignalSpy falloPerfil(&m_api, &Api::perfilFallido);
        m_api.cargarPerfil();
        QTRY_COMPARE_WITH_TIMEOUT(perfil.count(), 1, 5000);
        QVERIFY(falloPerfil.isEmpty());
        const QVariantMap datos = perfil.takeFirst().at(0).toMap();
        QCOMPARE(datos.value(QStringLiteral("favorites")).toList().size(), 1);
        QCOMPARE(datos.value(QStringLiteral("history")).toMap()
                     .value(QStringLiteral("items")).toList().size(), 1);

        QSignalSpy listas(&m_api, &Api::listasCargadas);
        QSignalSpy detalle(&m_api, &Api::listaDetalleListo);
        QSignalSpy creada(&m_api, &Api::listaCreada);
        QSignalSpy renombrada(&m_api, &Api::listaRenombrada);
        QSignalSpy eliminada(&m_api, &Api::listaEliminada);
        QSignalSpy cambios(&m_api, &Api::listasCambiadas);
        QSignalSpy falloLista(&m_api, &Api::listaFallida);

        m_api.cargarListas(QStringLiteral("p"), QStringLiteral("r"));
        QTRY_COMPARE_WITH_TIMEOUT(listas.count(), 1, 5000);
        const QList<QVariant> consultaLista = listas.takeFirst();
        QCOMPARE(consultaLista.at(0).toList().first().toMap()
                     .value(QStringLiteral("contains")).toBool(), true);
        QCOMPARE(consultaLista.at(1).toString(), QStringLiteral("p"));
        QCOMPARE(consultaLista.at(2).toString(), QStringLiteral("r"));
        QVERIFY(m_servidor.rutas.contains(QStringLiteral("/api/lists?providerId=p&ref=r")));

        m_api.cargarLista(7);
        QTRY_COMPARE_WITH_TIMEOUT(detalle.count(), 1, 5000);
        QCOMPARE(detalle.takeFirst().at(0).toMap().value(QStringLiteral("name")).toString(),
                 QStringLiteral("Finde"));

        m_api.crearLista(QStringLiteral("  Nueva  "));
        QTRY_COMPARE_WITH_TIMEOUT(creada.count(), 1, 5000);
        QCOMPARE(creada.takeFirst().at(0).toMap().value(QStringLiteral("id")).toLongLong(), 8LL);

        m_api.renombrarLista(7, QStringLiteral("Renombrada"));
        QTRY_COMPARE_WITH_TIMEOUT(renombrada.count(), 1, 5000);
        QCOMPARE(renombrada.takeFirst().at(0).toMap().value(QStringLiteral("name")).toString(),
                 QStringLiteral("Renombrada"));

        QVariantMap ref{{QStringLiteral("providerId"), QStringLiteral("p")},
                        {QStringLiteral("value"), QStringLiteral("r")}};
        m_api.agregarALista(7, ref);
        QTRY_VERIFY_WITH_TIMEOUT(cambios.count() >= 3, 5000);
        m_api.quitarDeLista(7, QStringLiteral("p"), QStringLiteral("r"));
        QTRY_VERIFY_WITH_TIMEOUT(cambios.count() >= 4, 5000);
        QVERIFY(m_servidor.rutas.contains(
            QStringLiteral("/api/lists/7/items?providerId=p&ref=r")));

        m_api.eliminarLista(7);
        QTRY_COMPARE_WITH_TIMEOUT(eliminada.count(), 1, 5000);
        QCOMPARE(eliminada.takeFirst().at(0).toLongLong(), 7LL);
        QTRY_VERIFY_WITH_TIMEOUT(cambios.count() >= 5, 5000);
        QVERIFY(falloLista.isEmpty());
    }

private:
    ServidorFalsoApi m_servidor;
    Api m_api;
};

QTEST_GUILESS_MAIN(ApiNativa)
#include "api.moc"
