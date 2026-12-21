// Sonda QML de Buscar: carga la pantalla real con una API simulada para
// comprobar que al dejar menos de dos letras se cancela la búsqueda y se vacía.

#include <QDir>
#include <QDirIterator>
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
#include <QSignalSpy>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>

#include "iconos.h"
#include "procesos.h"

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
    void error(const QString &mensaje);
};

class VentanaBusqueda : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool adultosActivo READ adultosActivo WRITE setAdultosActivo NOTIFY adultosActivoChanged)

public:
    bool adultosActivo() const { return m_adultos; }
    void setAdultosActivo(bool valor) {
        if (m_adultos == valor) return;
        m_adultos = valor;
        emit adultosActivoChanged();
    }

signals:
    void adultosActivoChanged();

private:
    bool m_adultos = false;
};

bool copiarArchivo(const QString &origen, const QString &destino) {
    QDir().mkpath(QFileInfo(destino).absolutePath());
    if (QFileInfo::exists(destino)) QFile::remove(destino);
    return QFile::copy(origen, destino);
}

bool copiarArbol(const QString &origen, const QString &destino) {
    const QDir raiz(origen);
    QDirIterator it(origen, QDir::Files, QDirIterator::Subdirectories);
    bool ok = true;
    while (it.hasNext()) {
        const QString archivo = it.next();
        ok = copiarArchivo(archivo, QDir(destino).filePath(raiz.relativeFilePath(archivo))) && ok;
    }
    return ok;
}

void recorrer(QObject *objeto, QList<QObject *> *salida) {
    if (objeto == nullptr || salida->contains(objeto)) return;
    salida->append(objeto);
    for (QObject *hijo : objeto->children()) recorrer(hijo, salida);
    if (auto *item = qobject_cast<QQuickItem *>(objeto)) {
        for (QQuickItem *hijo : item->childItems()) recorrer(hijo, salida);
    }
}

QObject *hijo(QObject *raiz, const QString &nombre) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *objeto : todos) {
        if (objeto->objectName() == nombre) return objeto;
    }
    return nullptr;
}

bool hayTextoVisible(QObject *raiz, const QString &texto) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *objeto : todos) {
        const QVariant valor = objeto->property("text");
        if (valor.isValid() && valor.toString() == texto && objeto->property("visible").toBool()) {
            return true;
        }
    }
    return false;
}

int contarPorNombre(QObject *raiz, const QString &nombre, bool visibles) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    int cuenta = 0;
    for (QObject *objeto : todos) {
        if (objeto->objectName() != nombre) continue;
        if (visibles && !objeto->property("visible").toBool()) continue;
        cuenta++;
    }
    return cuenta;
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
        QVERIFY(copiarArbol(origen.absolutePath(), m_temporal.path()));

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
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiBusquedaFalsa api;
        PortadasFalsas portadas;
        VentanaBusqueda ventana;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);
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

    void estadosVacioSinResultadosErrorYFiltroAdultos() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiBusquedaFalsa api;
        PortadasFalsas portadas;
        VentanaBusqueda ventana;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());

        QQmlComponent componente(&motor, QUrl::fromLocalFile(m_rutaQml));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        QCoreApplication::processEvents();

        // Vacío inicial: título y ayuda, no un contador a cero.
        QObject *vacio = hijo(raiz.data(), QStringLiteral("buscarVacioTitulo"));
        QVERIFY(vacio != nullptr && vacio->property("visible").toBool());
        QCOMPARE(vacio->property("text").toString(), QStringLiteral("¿Qué quieres ver?"));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Escribe al menos dos letras para buscar en tus proveedores.")));

        // Chip del filtro +18 sólo con el ajuste activo; sin cifra inventada.
        QObject *chip = hijo(raiz.data(), QStringLiteral("chipFiltroAdultos"));
        QVERIFY(chip != nullptr && !chip->property("visible").toBool());
        ventana.setAdultosActivo(true);
        QCoreApplication::processEvents();
        QVERIFY(chip->property("visible").toBool());
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Filtro +18 activo · Cambiar en Ajustes")));

        QObject *campo = hijo(raiz.data(), QStringLiteral("campoBuscar"));
        QVERIFY(campo != nullptr);
        QVERIFY(campo->setProperty("text", QStringLiteral("zz")));
        QVERIFY(QMetaObject::invokeMethod(raiz.data(), "lanzarBusqueda"));
        QCoreApplication::processEvents();
        QVERIFY(raiz->property("buscando").toBool());

        // Ocho tarjetas de esqueleto de 158×204 mientras busca sin resultados.
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoBuscar"), true), 8);
        QObject *esqueleto = hijo(raiz.data(), QStringLiteral("esqueletoBuscar"));
        QVERIFY(esqueleto != nullptr);
        QCOMPARE(esqueleto->property("width").toReal(), 158.0);
        QCOMPARE(esqueleto->property("height").toReal(), 204.0);

        emit api.busquedaTerminada();
        QCoreApplication::processEvents();
        QVERIFY(!raiz->property("buscando").toBool());
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoBuscar"), true), 0);
        QObject *sinResultados = hijo(raiz.data(), QStringLiteral("sinResultadosBusqueda"));
        QVERIFY(sinResultados != nullptr && sinResultados->property("visible").toBool());
        QCOMPARE(sinResultados->property("text").toString(), QStringLiteral("Nada para “zz”"));
        QObject *borrar = hijo(raiz.data(), QStringLiteral("botonBorrarBusqueda"));
        QVERIFY(borrar != nullptr && borrar->property("visible").toBool());
        QVERIFY(QMetaObject::invokeMethod(borrar, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(campo->property("text").toString(), QString());
        QCOMPARE(raiz->property("consulta").toString(), QString());
        QVERIFY(vacio->property("visible").toBool());

        // Error: mensaje en Tema.peligro y «Reintentar» que vuelve a buscar.
        QVERIFY(campo->setProperty("text", QStringLiteral("error")));
        QVERIFY(QMetaObject::invokeMethod(raiz.data(), "lanzarBusqueda"));
        emit api.error(QStringLiteral("servidor caído"));
        emit api.busquedaTerminada();
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("errorBusqueda").toString(), QStringLiteral("servidor caído"));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("No se pudo completar la búsqueda: servidor caído")));
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoBuscar"), true), 0);
        QObject *reintentar = hijo(raiz.data(), QStringLiteral("botonReintentarBusqueda"));
        QVERIFY(reintentar != nullptr && reintentar->property("visible").toBool());
        const int antes = api.buscadas.size();
        QVERIFY(QMetaObject::invokeMethod(reintentar, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(api.buscadas.size(), antes + 1);
        QCOMPARE(api.buscadas.last(), QStringLiteral("error"));
        QVERIFY(raiz->property("buscando").toBool());
        QVERIFY(raiz->property("errorBusqueda").toString().isEmpty());
    }

private:
    DirectorioTemporal m_temporal;
    QString m_rutaQml;
};

QTEST_MAIN(BuscarNativo)
#include "buscar.moc"
