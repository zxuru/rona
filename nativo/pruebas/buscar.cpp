// Sonda QML de Buscar: carga la pantalla real con una API simulada para
// comprobar que al dejar menos de dos letras se cancela la búsqueda y se vacía.

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QMetaObject>
#include <QObject>
#include <QQmlComponent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QQuickItem>
#include <QQuickStyle>
#include <QScopedPointer>
#include <QTemporaryDir>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>

namespace {

class PortadasFalsas : public QObject {
    Q_OBJECT
    Q_PROPERTY(int revision READ revision CONSTANT)

public:
    explicit PortadasFalsas(QObject *parent = nullptr) : QObject(parent) {}
    int revision() const { return 0; }
    Q_INVOKABLE QString idPara(const QString &, const QString &) const { return QString(); }
    Q_INVOKABLE void solicitar(const QString &, const QString &) {}
    Q_INVOKABLE bool cargada(const QString &) const { return false; }
};

class ApiBusquedaFalsa : public QObject {
    Q_OBJECT

public:
    QStringList buscadas;
    int canceladas = 0;

    Q_INVOKABLE void buscar(const QString &texto) { buscadas.append(texto); }
    Q_INVOKABLE void cancelarBusqueda() { canceladas++; }

signals:
    void busquedaResultados(const QVariantList &items);
    void busquedaTerminada();
};

bool copiarArchivo(const QString &origen, const QString &destino) {
    QDir().mkpath(QFileInfo(destino).absolutePath());
    if (QFileInfo::exists(destino)) QFile::remove(destino);
    return QFile::copy(origen, destino);
}

}  // namespace

class BuscarNativo : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QQuickStyle::setStyle(QStringLiteral("Basic"));
        QVERIFY(m_temporal.isValid());
        const QDir origen(QStringLiteral(RONA_RAIZ "/nativo/qml"));
        const QDir destino(m_temporal.path());
        QVERIFY(destino.mkpath(QStringLiteral("paginas")));
        QVERIFY(destino.mkpath(QStringLiteral("componentes")));
        // Las pantallas importan el directorio padre: Tema y Textos son singletons
        // declarados en su qmldir, así que la copia temporal también los necesita.
        QVERIFY(copiarArchivo(origen.filePath(QStringLiteral("qmldir")),
                              destino.filePath(QStringLiteral("qmldir"))));
        QVERIFY(copiarArchivo(origen.filePath(QStringLiteral("tema.js")),
                              destino.filePath(QStringLiteral("tema.js"))));
        QVERIFY(copiarArchivo(origen.filePath(QStringLiteral("textos.js")),
                              destino.filePath(QStringLiteral("textos.js"))));

        const QDir componentesOrigen(origen.filePath(QStringLiteral("componentes")));
        const QDir componentesDestino(destino.filePath(QStringLiteral("componentes")));
        for (const QString &archivo : componentesOrigen.entryList(QDir::Files)) {
            QVERIFY(copiarArchivo(componentesOrigen.filePath(archivo),
                                  componentesDestino.filePath(archivo)));
        }

        QFile entrada(origen.filePath(QStringLiteral("paginas/Buscar.qml")));
        QVERIFY(entrada.open(QIODevice::ReadOnly));
        QByteArray fuente = entrada.readAll();
        entrada.close();
        // La pantalla real vive dentro de Main.qml, que le da el id `ventana`.
        QVERIFY(fuente.contains("ventana.servidorListo"));
        fuente.replace("ventana.servidorListo", "true");

        QFile salida(destino.filePath(QStringLiteral("paginas/Buscar.qml")));
        QVERIFY(salida.open(QIODevice::WriteOnly | QIODevice::Truncate));
        QCOMPARE(salida.write(fuente), fuente.size());
        salida.close();
        m_rutaQml = destino.filePath(QStringLiteral("paginas/Buscar.qml"));
    }

    void dejarUnaLetraCancelaYVaciaLosResultados() {
        QQmlEngine motor;
        ApiBusquedaFalsa api;
        PortadasFalsas portadas;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());

        QQmlComponent componente(&motor, QUrl::fromLocalFile(m_rutaQml));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);

        QObject *campo = nullptr;
        const QList<QObject *> hijos = raiz->findChildren<QObject *>();
        for (QObject *hijo : hijos) {
            if (hijo->property("placeholderText").toString()
                == QStringLiteral("Título, estudio o género…")) {
                campo = hijo;
                break;
            }
        }
        QVERIFY2(campo, "no se encontró el campo de búsqueda");

        QVERIFY(campo->setProperty("text", QStringLiteral("ab")));
        QVERIFY(QMetaObject::invokeMethod(raiz.data(), "lanzarBusqueda"));
        QCOMPARE(api.buscadas, QStringList({QStringLiteral("ab")}));
        QCOMPARE(raiz->property("buscando").toBool(), true);

        QVariantMap item;
        item.insert(QStringLiteral("title"), QStringLiteral("Resultado anterior"));
        emit api.busquedaResultados({item});
        QCOMPARE(raiz->property("resultados").toList().size(), 1);

        QVERIFY(campo->setProperty("text", QStringLiteral("a")));
        QCoreApplication::processEvents();

        QCOMPARE(api.canceladas, 1);
        QCOMPARE(raiz->property("resultados").toList().size(), 0);
        QCOMPARE(raiz->property("buscando").toBool(), false);

        QTest::qWait(340);
        QCOMPARE(api.buscadas, QStringList({QStringLiteral("ab")}));
    }

private:
    QTemporaryDir m_temporal;
    QString m_rutaQml;
};

QTEST_MAIN(BuscarNativo)
#include "buscar.moc"
