// Prueba de integración del cliente nativo contra el servidor Bun real.
//
// No usa interfaz gráfica: arranca `Servidor` (que lanza el CLI de RoNa con el
// proveedor de fixture), canjea el token de arranque y recorre la misma cadena
// que la ventana: inicio, búsqueda SSE, ficha, episodios y resolución de fuente.
//
// Se ejecuta con `nativo/pruebas/ejecutar.sh`, que prepara un directorio de
// configuración temporal con el plugin de fixture.

#include <QCoreApplication>
#include <QSignalSpy>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>

#include "api.h"
#include "servidor.h"

class IntegracionNativa : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QSignalSpy listo(&m_servidor, &Servidor::listo);
        m_servidor.iniciar();
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0, 30000);

        QVERIFY(m_servidor.baseUrl().startsWith(QStringLiteral("http://127.0.0.1:")));
        QVERIFY(m_servidor.cookie().startsWith(QStringLiteral("nn_session=")));
        m_api.configurar(m_servidor.baseUrl(), m_servidor.cookie());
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

    void resuelveFuenteDelEpisodio() {
        QSignalSpy fuente(&m_api, &Api::fuenteLista);
        QSignalSpy error(&m_api, &Api::error);
        m_api.reproducirEpisodio(QStringLiteral("fixture"),
                                 QStringLiteral("aurora-nocturna#1"),
                                 QStringLiteral("sub"));
        QTRY_VERIFY_WITH_TIMEOUT(fuente.count() > 0 || error.count() > 0, 20000);
        QVERIFY2(error.isEmpty(), error.isEmpty() ? "" : qPrintable(error.takeFirst().at(0).toString()));

        const QVariantMap datos = fuente.takeFirst().at(0).toMap();
        const QString url = datos.value(QStringLiteral("url")).toString();
        QVERIFY2(url.startsWith(m_servidor.baseUrl() + QStringLiteral("/stream/")), qPrintable(url));
        QVERIFY(!datos.value(QStringLiteral("kind")).toString().isEmpty());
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
    Servidor m_servidor;
    Api m_api;
};

QTEST_GUILESS_MAIN(IntegracionNativa)
#include "integracion.moc"
