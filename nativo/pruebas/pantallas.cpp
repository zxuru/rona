// Sonda QML de las pantallas nuevas: carga Ajustes.qml, Descargas.qml, Ficha.qml
// e Inicio.qml reales con una Api simulada y pulsa sus botones, para comprobar
// que cada control llama a la operación correcta con los datos que toca.

#include <QCoreApplication>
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
#include <QQuickWindow>
#include <QScopedPointer>
#include <QSignalSpy>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>

#include <memory>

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

class VentanaFalsa : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool servidorListo READ servidorListo WRITE setServidorListo NOTIFY servidorListoChanged)
    Q_PROPERTY(bool adultosActivo READ adultosActivo WRITE setAdultosActivo NOTIFY adultosActivoChanged)

public:
    explicit VentanaFalsa(QObject *parent = nullptr) : QObject(parent) {}
    bool servidorListo() const { return m_servidorListo; }
    void setServidorListo(bool valor) {
        if (m_servidorListo == valor) return;
        m_servidorListo = valor;
        emit servidorListoChanged();
    }
    bool adultosActivo() const { return m_adultosActivo; }
    void setAdultosActivo(bool valor) {
        if (m_adultosActivo == valor) return;
        m_adultosActivo = valor;
        emit adultosActivoChanged();
    }

signals:
    void adultosActivoChanged();
    void servidorListoChanged();

private:
    bool m_adultosActivo = false;
    bool m_servidorListo = false;
};

class ApiPantallasFalsa : public QObject {
    Q_OBJECT

public:
    struct Marca {
        QString tipo;
        QVariantMap ref;
        bool valor = false;
    };
    struct Descarga {
        QVariantMap animeRef;
        QVariantMap episodeRef;
        QString modo;
    };

    QList<Marca> marcas;
    QList<Descarga> descargasCreadas;
    QList<qint64> pausadas;
    QList<qint64> reanudadas;
    QList<qint64> eliminadas;
    QList<QVariantMap> quitados;
    QList<QVariantMap> parches;
    QList<qint64> historialesPedidos;
    QList<QVariantMap> listasAgregadas;
    QStringList listasCreadas;
    QList<QPair<qint64, QString>> listasRenombradas;
    QList<qint64> listasEliminadas;
    QList<qint64> listasPedidas;
    QStringList listasQuitadas;
    QStringList consultasListas;
    int vecesDescubrimiento = 0;
    int vecesPerfil = 0;
    int vecesListas = 0;
    int vecesBiblioteca = 0;
    int vecesEpisodiosVistos = 0;
    int vecesAjustes = 0;
    int vecesDescargas = 0;
    int vecesEspacio = 0;
    int vecesFicha = 0;

    Q_INVOKABLE void cargarAjustes() { vecesAjustes++; }
    Q_INVOKABLE void cargarDescubrimiento() { vecesDescubrimiento++; }
    Q_INVOKABLE void cargarHistorial(int pagina = 1) { historialesPedidos.append(pagina); }
    Q_INVOKABLE void cargarPerfil() { vecesPerfil++; }
    Q_INVOKABLE void cargarListas(const QString &proveedor = QString(), const QString &referencia = QString()) {
        vecesListas++;
        consultasListas.append(proveedor + QStringLiteral("/") + referencia);
    }
    Q_INVOKABLE void cargarLista(qint64 id) { listasPedidas.append(id); }
    Q_INVOKABLE void crearLista(const QString &nombre) { listasCreadas.append(nombre); }
    Q_INVOKABLE void renombrarLista(qint64 id, const QString &nombre) {
        listasRenombradas.append({id, nombre});
    }
    Q_INVOKABLE void eliminarLista(qint64 id) { listasEliminadas.append(id); }
    Q_INVOKABLE void agregarALista(qint64, const QVariantMap &ref) { listasAgregadas.append(ref); }
    Q_INVOKABLE void quitarDeLista(qint64, const QString &proveedor, const QString &ref) {
        listasQuitadas.append(proveedor + QStringLiteral("/") + ref);
    }
    Q_INVOKABLE void actualizarAjustes(const QVariantMap &cambios) { parches.append(cambios); }
    Q_INVOKABLE void cargarBiblioteca() { vecesBiblioteca++; }
    Q_INVOKABLE void cargarFicha(const QString &, const QString &) { vecesFicha++; }
    Q_INVOKABLE void cargarRelacionados(const QString &, const QString &) {}
    Q_INVOKABLE void cargarEpisodiosVistos(const QString &, const QString &) {
        vecesEpisodiosVistos++;
    }
    Q_INVOKABLE void marcarFavorito(const QVariantMap &ref, bool valor) {
        marcas.append({QStringLiteral("favorito"), ref, valor});
    }
    Q_INVOKABLE void marcarQuieroVer(const QVariantMap &ref, bool valor) {
        marcas.append({QStringLiteral("quieroVer"), ref, valor});
    }
    Q_INVOKABLE void marcarVisto(const QVariantMap &ref, bool valor) {
        marcas.append({QStringLiteral("visto"), ref, valor});
    }
    Q_INVOKABLE void quitarDelHistorial(const QVariantMap &ref) { quitados.append(ref); }
    Q_INVOKABLE void cargarDescargas() { vecesDescargas++; }
    Q_INVOKABLE void cargarEspacioDescargas() { vecesEspacio++; }
    Q_INVOKABLE void crearDescarga(const QVariantMap &animeRef, const QVariantMap &episodeRef,
                                   const QString &modo) {
        descargasCreadas.append({animeRef, episodeRef, modo});
    }
    Q_INVOKABLE void pausarDescarga(qint64 id) { pausadas.append(id); }
    Q_INVOKABLE void reanudarDescarga(qint64 id) { reanudadas.append(id); }
    Q_INVOKABLE void eliminarDescarga(qint64 id) { eliminadas.append(id); }

signals:
    void feedListo(const QVariantList &items);
    void descubrimientoTopListo(const QVariantList &items);
    void descubrimientoPopularListo(const QVariantList &items);
    void descubrimientoPeliculasListo(const QVariantList &items);
    void descubrimientoFallido(const QString &mensaje);
    void historialCargado(const QVariantList &items, int pagina, bool hayMas);
    void historialCargaFallida(const QString &mensaje);
    void perfilListo(const QVariantMap &perfil);
    void perfilFallido(const QString &mensaje);
    void listasCargadas(const QVariantList &listas, const QString &proveedor,
                        const QString &referencia);
    void listaDetalleListo(const QVariantMap &lista);
    void listaCreada(const QVariantMap &lista);
    void listaRenombrada(const QVariantMap &lista);
    void listaEliminada(qint64 id);
    void listasCambiadas();
    void listaFallida(const QString &mensaje);
    void recomendacionesListas(const QVariantList &items, bool coldStart);
    void recomendacionesFallidas(const QString &mensaje);
    void tendenciasListas(const QVariantList &items);
    void continuarListo(const QVariantList &items);
    void busquedaResultados(const QVariantList &items);
    void busquedaTerminada();
    void fuentesListas(const QVariantList &items);
    void subtituloListo(const QString &url, const QVariantList &cues);
    void subtituloFallido(const QString &url, const QString &mensaje);
    void saltosListos(const QVariantList &intervalos);
    void watchIniciado(qint64 id);
    void ajustesListos(const QVariantMap &ajustes);
    void ajustesActualizados();
    void ajustesFallidos(const QString &mensaje);
    void descargasListas(const QVariantList &items);
    void espacioDescargasListo(const QVariantMap &espacio);
    void descargaCreada(qint64 id);
    void descargaFallida(const QString &mensaje);
    void descargasCambiadas();
    void descargasFallidas(const QString &mensaje);
    void favoritosListos(const QVariantList &items);
    void quieroVerListos(const QVariantList &items);
    void vistosListos(const QVariantList &items);
    void marcaAplicada(const QString &tipo, const QString &clave, bool valor);
    void marcaFallida(const QString &tipo, const QString &clave, bool valor, const QString &mensaje);
    void historialQuitado(const QString &clave);
    void historialFallido(const QString &clave, const QString &mensaje);
    void episodiosVistosListos(const QString &clave, const QVariantList &episodios);
    void fichaLista(const QVariantMap &ficha);
    void relacionadosListos(const QString &proveedor, const QString &referencia,
                            const QVariantList &items);
    void episodiosListos(const QVariantList &episodios);
    void error(const QString &mensaje);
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

struct Pagina {
    QQmlEngine motor;
    ApiPantallasFalsa api;
    PortadasFalsas portadas;
    VentanaFalsa ventana;
    std::unique_ptr<QQmlComponent> componente;
    QScopedPointer<QObject> raiz;

    bool cargar(const QString &directorio, const QString &archivo, QString *error) {
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(directorio).filePath(QStringLiteral("iconos"))));
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());
        componente = std::make_unique<QQmlComponent>(
            &motor, QUrl::fromLocalFile(QDir(directorio).filePath(QStringLiteral("paginas/") + archivo)));
        if (componente->isError()) {
            *error = componente->errorString();
            return false;
        }
        raiz.reset(componente->create());
        if (raiz.isNull()) {
            *error = QStringLiteral("create() devolvió null");
            return false;
        }
        return true;
    }
};

// Los delegates de Repeater y ListView no cuelgan del árbol QObject del padre
// visual: hay que recorrer también QQuickItem::childItems() para encontrarlos.
void recorrer(QObject *objeto, QList<QObject *> *salida) {
    if (objeto == nullptr || salida->contains(objeto)) return;
    salida->append(objeto);
    for (QObject *h : objeto->children()) recorrer(h, salida);
    if (auto *item = qobject_cast<QQuickItem *>(objeto)) {
        for (QQuickItem *h : item->childItems()) recorrer(h, salida);
    }
}

QObject *hijo(QObject *raiz, const QString &nombre) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *h : todos) {
        if (h->objectName() == nombre) return h;
    }
    return nullptr;
}

bool visible(QObject *objeto) {
    return objeto != nullptr && objeto->property("visible").toBool();
}

bool hayTextoVisible(QObject *raiz, const QString &texto) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *h : todos) {
        const QVariant valor = h->property("text");
        if (valor.isValid() && valor.toString() == texto && visible(h)) return true;
    }
    return false;
}

bool hayTextoQueContenga(QObject *raiz, const QString &texto) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *h : todos) {
        const QVariant valor = h->property("text");
        if (valor.isValid() && valor.toString().contains(texto) && visible(h)) return true;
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

QString textoDe(QObject *raiz, const QString &nombre) {
    QObject *h = hijo(raiz, nombre);
    return h != nullptr ? h->property("text").toString() : QStringLiteral("<sin objeto>");
}

bool habilitado(QObject *raiz, const QString &nombre) {
    QObject *h = hijo(raiz, nombre);
    return h != nullptr && h->property("enabled").toBool();
}

bool pulsar(QObject *raiz, const QString &nombre) {
    QObject *boton = hijo(raiz, nombre);
    if (boton == nullptr || !visible(boton) || !boton->property("enabled").toBool()) return false;
    if (!QMetaObject::invokeMethod(boton, "pulsado")) return false;
    QCoreApplication::processEvents();
    return true;
}

// Monta la página en una ventana real para que los Popup/Dialog tengan Overlay
// y se puedan probar abriéndolos con los mismos botones que usa una persona.
bool montarEnVentana(QObject *raiz, QQuickWindow &ventana) {
    auto *vista = qobject_cast<QQuickItem *>(raiz);
    if (vista == nullptr) return false;
    ventana.resize(1100, 820);
    vista->setParentItem(ventana.contentItem());
    vista->setWidth(1100);
    vista->setHeight(820);
    ventana.show();
    return QTest::qWaitForWindowExposed(&ventana);
}

QVariantMap refMapa(const QString &proveedor, const QString &valor) {
    QVariantMap ref;
    ref.insert(QStringLiteral("providerId"), proveedor);
    ref.insert(QStringLiteral("value"), valor);
    return ref;
}

QString claveDe(const QString &proveedor, const QString &valor) {
    return proveedor + QChar(0x1f) + valor;
}

QVariantMap proveedorMapa(const QString &id, const QString &name, const QString &estado) {
    QVariantMap p;
    p.insert(QStringLiteral("id"), id);
    p.insert(QStringLiteral("name"), name);
    p.insert(QStringLiteral("status"), estado);
    p.insert(QStringLiteral("capabilities"),
             QVariantMap{{QStringLiteral("search"), true}, {QStringLiteral("sub"), true}});
    if (estado == QLatin1String("rejected")) p.insert(QStringLiteral("reason"), QStringLiteral("plugin roto"));
    return p;
}

}  // namespace

class PantallasNativas : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QQuickStyle::setStyle(QStringLiteral("Basic"));
        QVERIFY(m_temporal.isValid());
        QVERIFY2(copiarArbol(QStringLiteral(RONA_RAIZ "/nativo/qml"), m_temporal.path()),
                 "no se pudo copiar nativo/qml al directorio temporal");
    }

    void ajustesMuestraYEnviaElParcheCorrecto() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Ajustes.qml"), &error),
                 qPrintable(error));

        QVariantMap datos;
        datos.insert(QStringLiteral("theme"), QStringLiteral("dark"));
        datos.insert(QStringLiteral("language"), QStringLiteral("es"));
        datos.insert(QStringLiteral("autoSpeedPriority"), false);
        datos.insert(QStringLiteral("providerPriority"),
                     QStringList{QStringLiteral("prueba"), QStringLiteral("fixture")});
        datos.insert(QStringLiteral("disabledProviders"), QStringList());
        datos.insert(QStringLiteral("adultContent"), false);
        datos.insert(QStringLiteral("locked"), false);
        datos.insert(QStringLiteral("providerSpeeds"), QVariantList{
            QVariantMap{{QStringLiteral("id"), QStringLiteral("prueba")},
                        {QStringLiteral("mediaMs"), 120}, {QStringLiteral("apiMs"), 80},
                        {QStringLiteral("apiSamples"), 3}, {QStringLiteral("mediaSamples"), 2}}});
        datos.insert(QStringLiteral("providers"), QVariantList{
            proveedorMapa(QStringLiteral("prueba"), QStringLiteral("Proveedor de integración"),
                          QStringLiteral("active")),
            proveedorMapa(QStringLiteral("fixture"), QStringLiteral("Fixture"), QStringLiteral("active")),
            proveedorMapa(QStringLiteral("roto"), QStringLiteral("roto"), QStringLiteral("rejected"))});
        datos.insert(QStringLiteral("paths"), QVariantMap{{QStringLiteral("data"), QStringLiteral("/datos")},
                                                         {QStringLiteral("config"), QStringLiteral("/config")},
                                                         {QStringLiteral("cache"), QStringLiteral("/cache")}});
        emit pagina.api.ajustesListos(datos);
        QCoreApplication::processEvents();

        QCOMPARE(pagina.raiz->property("temaActual").toString(), QStringLiteral("dark"));
        QCOMPARE(pagina.raiz->property("bloqueado").toBool(), false);

        // Orden manual guardado: prueba primero, fixture después; la flecha de
        // subir de fixture tiene que cambiar el orden entero enviado.
        // La confirmación del PATCH (204) desbloquea los controles mientras se
        // relee el servidor; cada pulsación se confirma aquí como haría Api.
        auto confirmar = [&pagina]() {
            emit pagina.api.ajustesActualizados();
            QCoreApplication::processEvents();
        };

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("temaClaro")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("theme")).toString(), QStringLiteral("light"));
        QCOMPARE(pagina.api.parches.last().size(), 1);
        QVERIFY(!pagina.api.parches.last().contains(QStringLiteral("language")));
        QVERIFY(!habilitado(pagina.raiz.data(), QStringLiteral("idiomaEn")));
        confirmar();

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("idiomaEn")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("language")).toString(), QStringLiteral("en"));
        QVERIFY(!pagina.api.parches.last().contains(QStringLiteral("theme")));
        confirmar();

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonAdultos")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("adultContent")).toBool(), true);
        confirmar();

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("proveedorSubir_fixture")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("providerPriority")).toStringList(),
                 QStringList({QStringLiteral("fixture"), QStringLiteral("prueba")}));
        confirmar();

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("proveedorActivar_prueba")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("disabledProviders")).toStringList(),
                 QStringList({QStringLiteral("prueba")}));
        confirmar();
        // El proveedor rechazado se enseña con su motivo y no ofrece interruptor.
        QObject *botonRechazado =
            hijo(pagina.raiz.data(), QStringLiteral("proveedorActivar_roto"));
        QVERIFY(botonRechazado == nullptr || !visible(botonRechazado));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("plugin roto")));

        // Tras leer el servidor con prueba desactivado, pulsar de nuevo lo reactiva.
        datos.insert(QStringLiteral("disabledProviders"), QStringList{QStringLiteral("prueba")});
        emit pagina.api.ajustesListos(datos);
        QCoreApplication::processEvents();
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("proveedorActivar_prueba")));
        QVERIFY(pagina.api.parches.last().value(QStringLiteral("disabledProviders")).toStringList().isEmpty());

        // Orden automático: manda la velocidad medida (fixture sin medidas va
        // detrás de prueba, que tiene 120 ms) y no se ofrecen flechas.
        QVariantMap automatico = datos;
        automatico.insert(QStringLiteral("autoSpeedPriority"), true);
        emit pagina.api.ajustesListos(automatico);
        QCoreApplication::processEvents();
        QVariantList orden = pagina.raiz->property("proveedoresOrdenados").toList();
        QCOMPARE(orden.size(), 3);
        QCOMPARE(orden.at(0).toMap().value(QStringLiteral("id")).toString(), QStringLiteral("prueba"));
        QCOMPARE(orden.at(1).toMap().value(QStringLiteral("id")).toString(), QStringLiteral("fixture"));
        QCOMPARE(orden.at(2).toMap().value(QStringLiteral("id")).toString(), QStringLiteral("roto"));
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("proveedorSubir_fixture"))));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("prioridadManual")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("autoSpeedPriority")).toBool(), false);
        confirmar();

        // Velocidad medida visible en el formato del idioma activo (español).
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("120 ms")));

        // Modo restringido: lo anuncia y sigue dejando cambiar lo que sí es del usuario.
        QVariantMap bloqueado = datos;
        bloqueado.insert(QStringLiteral("locked"), true);
        emit pagina.api.ajustesListos(bloqueado);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("bloqueado").toBool(), true);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Servidor en modo restringido")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("temaClaro")));
        QCOMPARE(pagina.api.parches.last().value(QStringLiteral("theme")).toString(), QStringLiteral("light"));
    }

    void descargasPausaReanudaQuitaYPintaEspacio() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Descargas.qml"), &error),
                 qPrintable(error));

        auto item = [](qint64 id, const QString &title, const QString &status) {
            QVariantMap d;
            d.insert(QStringLiteral("id"), id);
            d.insert(QStringLiteral("title"), title);
            d.insert(QStringLiteral("episodeLabel"), QStringLiteral("Episodio %1").arg(id));
            d.insert(QStringLiteral("status"), status);
            d.insert(QStringLiteral("mode"), id == 2 ? QStringLiteral("dub") : QStringLiteral("sub"));
            d.insert(QStringLiteral("bytes"), id == 3 ? 2048 : 100);
            if (id != 3) d.insert(QStringLiteral("totalBytes"), 1000);
            if (status == QLatin1String("failed"))
                d.insert(QStringLiteral("error"), QStringLiteral("destino no permitido: loopback"));
            return d;
        };

        QVariantList lista{item(1, QStringLiteral("Bajando"), QStringLiteral("downloading")),
                           item(2, QStringLiteral("En pausa"), QStringLiteral("paused")),
                           item(3, QStringLiteral("Completa"), QStringLiteral("complete")),
                           item(4, QStringLiteral("Fallida"), QStringLiteral("failed"))};
        emit pagina.api.descargasListas(lista);
        QVariantMap espacio;
        espacio.insert(QStringLiteral("path"), QStringLiteral("/tmp/descargas"));
        espacio.insert(QStringLiteral("freeBytes"), qint64(500) * 1024 * 1024);
        espacio.insert(QStringLiteral("totalBytes"), qint64(1024) * 1024 * 1024);
        espacio.insert(QStringLiteral("downloadsBytes"), qint64(1024) * 1024);
        emit pagina.api.espacioDescargasListo(espacio);
        QCoreApplication::processEvents();

        QCOMPARE(pagina.raiz->property("items").toList().size(), 4);
        QCOMPARE(pagina.raiz->property("hayActivas").toBool(), true);
        QCOMPARE(textoDe(pagina.raiz.data(), QStringLiteral("estadoDescarga_1")), QStringLiteral("Descargando"));
        QCOMPARE(textoDe(pagina.raiz.data(), QStringLiteral("estadoDescarga_2")), QStringLiteral("En pausa"));
        QCOMPARE(textoDe(pagina.raiz.data(), QStringLiteral("estadoDescarga_3")), QStringLiteral("Completa"));
        QCOMPARE(textoDe(pagina.raiz.data(), QStringLiteral("estadoDescarga_4")), QStringLiteral("Falló"));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("destino no permitido: loopback")));

        // Espacio real formateado y carpeta.
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("500.0 MB")));
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("1.0 GB")));
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("/tmp/descargas")));

        // Botones por estado: pausar sólo en la activa, reanudar en pausada y fallida.
        QVERIFY(visible(hijo(pagina.raiz.data(), QStringLiteral("botonPausar_1"))));
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("botonPausar_2"))));
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("botonReanudar_1"))));
        QVERIFY(visible(hijo(pagina.raiz.data(), QStringLiteral("botonReanudar_2"))));
        QVERIFY(visible(hijo(pagina.raiz.data(), QStringLiteral("botonReanudar_4"))));
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("botonReanudar_3"))));
        QVERIFY(visible(hijo(pagina.raiz.data(), QStringLiteral("botonQuitarDescarga_3"))));

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonPausar_1")));
        QCOMPARE(pagina.api.pausadas, QList<qint64>({1}));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonReanudar_2")));
        QCOMPARE(pagina.api.reanudadas, QList<qint64>({2}));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonQuitarDescarga_3")));
        QCOMPARE(pagina.api.eliminadas, QList<qint64>({3}));

        // La acción confirmada recarga lista y espacio contra la API.
        const int descargasAntes = pagina.api.vecesDescargas;
        const int espacioAntes = pagina.api.vecesEspacio;
        emit pagina.api.descargasCambiadas();
        QCoreApplication::processEvents();
        QVERIFY(pagina.api.vecesDescargas > descargasAntes);
        QVERIFY(pagina.api.vecesEspacio > espacioAntes);

        // Cuando no queda nada activo se apaga el sondeo y los botones cambian.
        emit pagina.api.descargasListas(QVariantList{
            item(1, QStringLiteral("Bajando"), QStringLiteral("complete")),
            item(4, QStringLiteral("Fallida"), QStringLiteral("failed"))});
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("hayActivas").toBool(), false);
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("botonPausar_1"))));
        QVERIFY(visible(hijo(pagina.raiz.data(), QStringLiteral("botonQuitarDescarga_1"))));

        // Lista vacía: se enseña el estado vacío, no una pantalla en blanco.
        emit pagina.api.descargasListas(QVariantList{});
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("items").toList().size(), 0);
        QVERIFY(hayTextoVisible(pagina.raiz.data(),
                                QStringLiteral("No hay descargas todavía. Pide una desde la ficha de un título.")));
    }

    void fichaAlternaMarcasDescargaYEnseniaEpisodiosVistos() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Ficha.qml"), &error),
                 qPrintable(error));
        pagina.raiz->setProperty("proveedor", QStringLiteral("fixture"));
        pagina.raiz->setProperty("referencia", QStringLiteral("aurora-nocturna"));
        QCoreApplication::processEvents();
        const QString clave = claveDe(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"));
        QVERIFY(pagina.api.vecesBiblioteca >= 1);
        QVERIFY(pagina.api.vecesEpisodiosVistos >= 1);

        // Mientras la ficha no llega, el esqueleto está visible: portada 200×300,
        // barras de título/chips/sinopsis y seis filas de 58 px.
        QCOMPARE(pagina.raiz->property("cargando").toBool(), true);
        QVERIFY(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoFicha"), true) >= 11);
        QObject *esqueletoPortada = hijo(pagina.raiz.data(), QStringLiteral("esqueletoFicha"));
        QVERIFY(esqueletoPortada != nullptr);
        QCOMPARE(esqueletoPortada->property("width").toReal(), 200.0);
        QCOMPARE(esqueletoPortada->property("height").toReal(), 300.0);

        QVariantMap fichaDatos;
        fichaDatos.insert(QStringLiteral("title"), QStringLiteral("Aurora Nocturna"));
        fichaDatos.insert(QStringLiteral("titleAlt"), QStringLiteral("Aurora de prueba"));
        fichaDatos.insert(QStringLiteral("year"), 2019);
        fichaDatos.insert(QStringLiteral("format"), QStringLiteral("series"));
        fichaDatos.insert(QStringLiteral("status"), QStringLiteral("finished"));
        fichaDatos.insert(QStringLiteral("episodeCount"), 2);
        fichaDatos.insert(QStringLiteral("synopsis"),
                          QStringLiteral("Una sinopsis larga de prueba para comprobar que la ficha pliega el texto y ofrece leer más sin ocupar toda la pantalla. ")
                              .repeated(4));
        fichaDatos.insert(QStringLiteral("genres"), QStringList{QStringLiteral("Drama")});
        fichaDatos.insert(QStringLiteral("studios"), QStringList{QStringLiteral("Estudio Prueba")});
        emit pagina.api.fichaLista(fichaDatos);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("cargando").toBool(), false);
        QCOMPARE(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoFicha"), true), 0);

        // La cabecera usa etiquetas legibles, no los valores crudos de la API.
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Serie")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Finalizado")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("2 episodios")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Estudio: Estudio Prueba")));
        QVERIFY2(!hayTextoVisible(pagina.raiz.data(), QStringLiteral("finished")),
                 "el estado crudo de la API no debe verse en la ficha");

        // Sinopsis plegada a 4 líneas y enlace para desplegar/plegar.
        QObject *textoSinopsis = hijo(pagina.raiz.data(), QStringLiteral("textoSinopsis"));
        QObject *enlaceSinopsis = hijo(pagina.raiz.data(), QStringLiteral("botonLeerSinopsis"));
        QVERIFY(textoSinopsis != nullptr && enlaceSinopsis != nullptr);
        QVERIFY(visible(enlaceSinopsis));
        QCOMPARE(textoSinopsis->property("maximumLineCount").toInt(), 4);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Leer más")));
        QVERIFY(QMetaObject::invokeMethod(enlaceSinopsis, "clicked"));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("sinopsisExpandida").toBool(), true);
        QVERIFY(textoSinopsis->property("maximumLineCount").toInt() > 4);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Leer menos")));
        QVERIFY(QMetaObject::invokeMethod(enlaceSinopsis, "clicked"));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("sinopsisExpandida").toBool(), false);
        QCOMPARE(textoSinopsis->property("maximumLineCount").toInt(), 4);

        emit pagina.api.favoritosListos(QVariantList{});
        emit pagina.api.quieroVerListos(QVariantList{});
        emit pagina.api.vistosListos(QVariantList{});
        QCoreApplication::processEvents();

        QCOMPARE(pagina.raiz->property("esFavorito").toBool(), false);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Añadir a favoritos")));

        // Favorito: se pinta al instante, se bloquea el botón mientras tanto y
        // la lista real del servidor confirma el estado.
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonFavorito")));
        QCOMPARE(pagina.api.marcas.size(), 1);
        QCOMPARE(pagina.api.marcas.last().tipo, QStringLiteral("favorito"));
        QCOMPARE(pagina.api.marcas.last().valor, true);
        QCOMPARE(pagina.api.marcas.last().ref, refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));
        QCOMPARE(pagina.raiz->property("esFavorito").toBool(), true);
        QVERIFY(!habilitado(pagina.raiz.data(), QStringLiteral("botonFavorito")));
        emit pagina.api.marcaAplicada(QStringLiteral("favorito"), clave, true);
        emit pagina.api.favoritosListos(QVariantList{
            QVariantMap{{QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"))}}});
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("esFavorito").toBool(), true);
        QVERIFY(habilitado(pagina.raiz.data(), QStringLiteral("botonFavorito")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Quitar de favoritos")));

        // Quitarlo vuelve a enviar value=false y la lista vacía lo confirma.
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonFavorito")));
        QCOMPARE(pagina.api.marcas.last().valor, false);
        emit pagina.api.marcaAplicada(QStringLiteral("favorito"), clave, false);
        emit pagina.api.favoritosListos(QVariantList{});
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("esFavorito").toBool(), false);

        // Quiero ver: misma mecánica, con su propia lista.
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonQuieroVer")));
        QCOMPARE(pagina.api.marcas.last().tipo, QStringLiteral("quieroVer"));
        QCOMPARE(pagina.api.marcas.last().valor, true);
        emit pagina.api.marcaAplicada(QStringLiteral("quieroVer"), clave, true);
        emit pagina.api.quieroVerListos(QVariantList{
            QVariantMap{{QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"))}}});
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("enQuieroVer").toBool(), true);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Quitar de «Quiero ver»")));

        // Marcar visto y después un fallo al quitarlo: el estado se revierte.
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonVisto")));
        QCOMPARE(pagina.api.marcas.last().tipo, QStringLiteral("visto"));
        QCOMPARE(pagina.api.marcas.last().valor, true);
        emit pagina.api.marcaAplicada(QStringLiteral("visto"), clave, true);
        emit pagina.api.vistosListos(QVariantList{
            QVariantMap{{QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"))}}});
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("marcadoVisto").toBool(), true);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Quitar de vistos")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonVisto")));
        QCOMPARE(pagina.api.marcas.last().valor, false);
        emit pagina.api.marcaFallida(QStringLiteral("visto"), clave, false,
                                     QStringLiteral("no se pudo guardar"));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("marcadoVisto").toBool(), true);
        QVERIFY(habilitado(pagina.raiz.data(), QStringLiteral("botonVisto")));

        // Episodios: se enseña «Visto» o el porcentaje, y la clave ajena se ignora.
        emit pagina.api.episodiosListos(QVariantList{
            QVariantMap{{QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#1"))},
                        {QStringLiteral("animeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"))},
                        {QStringLiteral("number"), 1}, {QStringLiteral("title"), QStringLiteral("Episodio 1")},
                        {QStringLiteral("mode"), QStringLiteral("sub")}, {QStringLiteral("durationS"), 1440}},
            QVariantMap{{QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#2"))},
                        {QStringLiteral("animeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"))},
                        {QStringLiteral("number"), 2}, {QStringLiteral("title"), QStringLiteral("Episodio 2")},
                        {QStringLiteral("mode"), QStringLiteral("sub")}, {QStringLiteral("durationS"), 1440}}});
        QCoreApplication::processEvents();

        // Sin progreso todavía, la acción principal es «Ver Ep. 1».
        QObject *principal = hijo(pagina.raiz.data(), QStringLiteral("botonPrincipalFicha"));
        QVERIFY(principal != nullptr && visible(principal));
        QCOMPARE(principal->property("texto").toString(), QStringLiteral("Ver Ep. 1"));

        emit pagina.api.episodiosVistosListos(QStringLiteral("otra"), QVariantList{
            QVariantMap{{QStringLiteral("number"), 1}, {QStringLiteral("finished"), true}, {QStringLiteral("ratio"), 1.0}}});
        QCoreApplication::processEvents();
        QVERIFY(!hayTextoVisible(pagina.raiz.data(), QStringLiteral("Visto")));

        emit pagina.api.episodiosVistosListos(clave, QVariantList{
            QVariantMap{{QStringLiteral("number"), 1}, {QStringLiteral("finished"), true}, {QStringLiteral("ratio"), 1.0}},
            QVariantMap{{QStringLiteral("number"), 2}, {QStringLiteral("finished"), false}, {QStringLiteral("ratio"), 0.5}}});
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Visto")));
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("50 %")));
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("12 min restantes")));

        // Con el episodio 1 visto y el 2 a medias, la acción principal continúa
        // el 2 y sólo esa fila lleva el «Ver» primario; el resumen usa singular.
        QCOMPARE(principal->property("texto").toString(), QStringLiteral("Continuar Ep. 2"));
        QCOMPARE(textoDe(pagina.raiz.data(), QStringLiteral("resumenEpisodios")),
                 QStringLiteral("1 visto · 1 en curso · 1 restante"));
        QObject *ver0 = hijo(pagina.raiz.data(), QStringLiteral("botonVer_0"));
        QObject *ver1 = hijo(pagina.raiz.data(), QStringLiteral("botonVer_1"));
        QVERIFY(ver0 != nullptr && ver1 != nullptr);
        QCOMPARE(ver0->property("variante").toString(), QStringLiteral("secundaria"));
        QCOMPARE(ver1->property("variante").toString(), QStringLiteral("primaria"));

        // Descargar el episodio llama al alta con la referencia y el modo.
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonDescargar_0")));
        QCOMPARE(pagina.api.descargasCreadas.size(), 1);
        QCOMPARE(pagina.api.descargasCreadas.last().animeRef,
                 refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));
        QCOMPARE(pagina.api.descargasCreadas.last().episodeRef,
                 refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#1")));
        QCOMPARE(pagina.api.descargasCreadas.last().modo, QStringLiteral("sub"));
        QCOMPARE(pagina.raiz->property("descargandoClave").toString(),
                 claveDe(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#1")));
        QVERIFY(!habilitado(pagina.raiz.data(), QStringLiteral("botonDescargar_0")));
        QVERIFY(habilitado(pagina.raiz.data(), QStringLiteral("botonDescargar_1")));

        emit pagina.api.descargaCreada(55);
        QCoreApplication::processEvents();
        QVERIFY(pagina.raiz->property("descargandoClave").toString().isEmpty());
        QVERIFY(habilitado(pagina.raiz.data(), QStringLiteral("botonDescargar_0")));

        // Cada fila tiene un único botón primario «Ver» y la fila entera abre
        // el episodio (el MouseArea de la fila existe y el botón emite reproducir).
        QObject *botonVer = hijo(pagina.raiz.data(), QStringLiteral("botonVer_0"));
        QVERIFY(botonVer != nullptr && botonVer->property("visible").toBool());
        QObject *filaEpisodio = hijo(pagina.raiz.data(), QStringLiteral("filaEpisodio_0"));
        QVERIFY(filaEpisodio != nullptr);
        QSignalSpy espiaReproducir(pagina.raiz.data(), SIGNAL(reproducir(QVariant)));
        QVERIFY(QMetaObject::invokeMethod(botonVer, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(espiaReproducir.count(), 1);
        QCOMPARE(espiaReproducir.first().first().toMap().value(QStringLiteral("number")).toInt(), 1);

        // Relacionados reales de la saga: la fila aparece sólo con datos y se
        // ignoran respuestas de otra ficha.
        QVERIFY(!hayTextoVisible(pagina.raiz.data(), QStringLiteral("Relacionados")));
        QVariantMap relacionado;
        relacionado.insert(QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("otra-saga")));
        relacionado.insert(QStringLiteral("title"), QStringLiteral("Otra saga"));
        relacionado.insert(QStringLiteral("year"), 2020);
        relacionado.insert(QStringLiteral("kind"), QStringLiteral("tv"));
        emit pagina.api.relacionadosListos(QStringLiteral("otra"), QStringLiteral("x"), QVariantList{relacionado});
        QCoreApplication::processEvents();
        QVERIFY(!hayTextoVisible(pagina.raiz.data(), QStringLiteral("Relacionados")));
        emit pagina.api.relacionadosListos(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"),
                                           QVariantList{relacionado});
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Relacionados")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Otra saga")));

        // Series largas: sólo se montan 24 filas al principio y el botón pide el
        // resto; así un título de cientos de capítulos no ralentiza la ficha.
        QVariantList muchos;
        for (int i = 1; i <= 30; i++) {
            muchos.append(QVariantMap{
                {QStringLiteral("ref"), refMapa(QStringLiteral("fixture"),
                                                QStringLiteral("aurora-nocturna#%1").arg(i))},
                {QStringLiteral("animeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna"))},
                {QStringLiteral("number"), i},
                {QStringLiteral("title"), QStringLiteral("Episodio %1").arg(i)},
                {QStringLiteral("mode"), QStringLiteral("sub")},
                {QStringLiteral("durationS"), 1440}});
        }
        emit pagina.api.episodiosListos(muchos);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("totalEpisodios").toInt(), 30);
        QCOMPARE(pagina.raiz->property("episodiosVisibles").toInt(), 24);
        QCOMPARE(pagina.raiz->property("hayMasEpisodios").toBool(), true);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Mostrar más episodios (quedan 6)")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonMasEpisodios")));
        QCOMPARE(pagina.raiz->property("episodiosVisibles").toInt(), 30);
        QCOMPARE(pagina.raiz->property("hayMasEpisodios").toBool(), false);
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("botonMasEpisodios"))));
    }

    void fichaErrorMuestraAvisoYReintento() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Ficha.qml"), &error),
                 qPrintable(error));
        pagina.raiz->setProperty("proveedor", QStringLiteral("fixture"));
        pagina.raiz->setProperty("referencia", QStringLiteral("rota"));
        QCoreApplication::processEvents();
        QVERIFY(pagina.raiz->property("cargando").toBool());
        QVERIFY(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoFicha"), true) >= 11);

        emit pagina.api.error(QStringLiteral("ficha no encontrada"));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.raiz->property("cargando").toBool(), false);
        QCOMPARE(pagina.raiz->property("errorCarga").toString(), QStringLiteral("ficha no encontrada"));
        QVERIFY(hayTextoVisible(pagina.raiz.data(),
                                QStringLiteral("No se pudo cargar la ficha: ficha no encontrada")));
        QCOMPARE(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoFicha"), true), 0);
        const int antes = pagina.api.vecesFicha;
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonReintentarFicha")));
        QCOMPARE(pagina.api.vecesFicha, antes + 1);
        QCOMPARE(pagina.raiz->property("cargando").toBool(), true);
        QVERIFY(pagina.raiz->property("errorCarga").toString().isEmpty());
        QVERIFY(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoFicha"), true) >= 11);
    }

    void inicioQuitaDelHistorialYEnseniaQuieroVer() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Inicio.qml"), &error),
                 qPrintable(error));

        QVariantMap item;
        item.insert(QStringLiteral("animeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));
        item.insert(QStringLiteral("episodeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#3")));
        item.insert(QStringLiteral("title"), QStringLiteral("Aurora Nocturna"));
        item.insert(QStringLiteral("episodeNumber"), 3);
        item.insert(QStringLiteral("positionS"), 300);
        item.insert(QStringLiteral("durationS"), 1440);
        item.insert(QStringLiteral("ratio"), 0.2);
        item.insert(QStringLiteral("mode"), QStringLiteral("sub"));
        // Antes de que llegue el feed se ve el esqueleto de dos filas de cinco.
        QCOMPARE(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoInicio"), true), 10);
        emit pagina.api.feedListo(QVariantList{item});
        emit pagina.api.continuarListo(QVariantList{item});
        QCoreApplication::processEvents();
        QCOMPARE(contarPorNombre(pagina.raiz.data(), QStringLiteral("esqueletoInicio"), true), 0);

        // La tarjeta ancha de Continuar viendo enseña episodio y minutos restantes
        // reales; quitar emite la baja del episodio igual que antes.
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Episodio 3")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("19 min restantes")));
        QObject *fila = hijo(pagina.raiz.data(), QStringLiteral("filaContinuar"));
        QVERIFY2(fila != nullptr, "no se encontró la fila de Continuar viendo");
        QVERIFY(QMetaObject::invokeMethod(fila, "quitar", Q_ARG(QVariant, QVariant(item))));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.quitados.size(), 1);
        QCOMPARE(pagina.api.quitados.first(),
                 refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#3")));

        // «Quiero ver» está siempre visible, con su pista cuando no hay nada; en
        // cuanto llega un título se pinta su tarjeta.
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Quiero ver")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(),
                                QStringLiteral("Todavía no has guardado nada en Quiero ver")));
        QVERIFY(!hayTextoVisible(pagina.raiz.data(), QStringLiteral("Otra serie")));
        QVariantMap pendiente;
        pendiente.insert(QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), QStringLiteral("otra")));
        pendiente.insert(QStringLiteral("title"), QStringLiteral("Otra serie"));
        emit pagina.api.quieroVerListos(QVariantList{pendiente});
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Otra serie")));
    }

    void fichaAnadeYQuitaListasYCreaUna() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Ficha.qml"), &error),
                 qPrintable(error));
        QQuickWindow ventanaPrueba;
        QVERIFY(montarEnVentana(pagina.raiz.data(), ventanaPrueba));
        pagina.raiz->setProperty("proveedor", QStringLiteral("fixture"));
        pagina.raiz->setProperty("referencia", QStringLiteral("aurora-nocturna"));
        QCoreApplication::processEvents();

        QVariantMap fichaDatos;
        fichaDatos.insert(QStringLiteral("title"), QStringLiteral("Aurora Nocturna"));
        fichaDatos.insert(QStringLiteral("format"), QStringLiteral("series"));
        fichaDatos.insert(QStringLiteral("status"), QStringLiteral("finished"));
        emit pagina.api.fichaLista(fichaDatos);
        QCoreApplication::processEvents();
        QVERIFY(pagina.api.consultasListas.contains(QStringLiteral("fixture/aurora-nocturna")));

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonListasFicha")));
        QCoreApplication::processEvents();
        QObject *dialogo = hijo(pagina.raiz.data(), QStringLiteral("dialogoListasFicha"));
        QVERIFY(dialogo != nullptr && dialogo->property("opened").toBool());
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Todavía no tienes listas. Crea la primera aquí abajo.")));

        QVariantMap lista;
        lista.insert(QStringLiteral("id"), 7);
        lista.insert(QStringLiteral("name"), QStringLiteral("Finde"));
        lista.insert(QStringLiteral("itemCount"), 2);
        lista.insert(QStringLiteral("contains"), false);
        emit pagina.api.listasCargadas(QVariantList{lista}, QStringLiteral("fixture"),
                                       QStringLiteral("aurora-nocturna"));
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Finde")));

        QVERIFY(QMetaObject::invokeMethod(pagina.raiz.data(), "alternarLista",
                                          Q_ARG(QVariant, QVariant(lista))));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasAgregadas.size(), 1);
        QCOMPARE(pagina.api.listasAgregadas.first(),
                 refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));

        emit pagina.api.listasCambiadas();
        QCoreApplication::processEvents();
        lista.insert(QStringLiteral("contains"), true);
        emit pagina.api.listasCargadas(QVariantList{lista}, QStringLiteral("fixture"),
                                       QStringLiteral("aurora-nocturna"));
        QCoreApplication::processEvents();
        const QVariantMap listaMarcada = pagina.raiz->property("listasFicha").toList().first().toMap();
        QCOMPARE(listaMarcada.value(QStringLiteral("contains")).toBool(), true);

        QVERIFY(QMetaObject::invokeMethod(pagina.raiz.data(), "alternarLista",
                                          Q_ARG(QVariant, QVariant(listaMarcada))));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasQuitadas,
                 QStringList({QStringLiteral("fixture/aurora-nocturna")}));
        emit pagina.api.listasCambiadas();
        QCoreApplication::processEvents();

        QObject *campo = hijo(pagina.raiz.data(), QStringLiteral("campoNuevaListaFicha"));
        QVERIFY(campo != nullptr);
        QVERIFY(campo->setProperty("text", QStringLiteral("Nueva")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonCrearListaFicha")));
        QCOMPARE(pagina.api.listasCreadas, QStringList({QStringLiteral("Nueva")}));
        QVariantMap nueva;
        nueva.insert(QStringLiteral("id"), 8);
        nueva.insert(QStringLiteral("name"), QStringLiteral("Nueva"));
        nueva.insert(QStringLiteral("itemCount"), 0);
        emit pagina.api.listaCreada(nueva);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasAgregadas.size(), 2);
        QCOMPARE(pagina.api.listasAgregadas.last(),
                 refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));
        emit pagina.api.listasCambiadas();
        QCoreApplication::processEvents();

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonCerrarListasFicha")));
        QCoreApplication::processEvents();
        QVERIFY(!dialogo->property("opened").toBool());
    }

    void historialPaginaCargaQuitaYCargaMas() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Historial.qml"), &error),
                 qPrintable(error));
        pagina.ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.historialesPedidos, QList<qint64>({1}));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Cargando tu historial…")));

        QVariantMap item;
        item.insert(QStringLiteral("id"), 1);
        item.insert(QStringLiteral("animeRef"),
                    refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));
        item.insert(QStringLiteral("episodeRef"),
                    refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#3")));
        item.insert(QStringLiteral("title"), QStringLiteral("Aurora Nocturna"));
        item.insert(QStringLiteral("episodeNumber"), 3);
        item.insert(QStringLiteral("positionS"), 300);
        item.insert(QStringLiteral("durationS"), 1440);
        item.insert(QStringLiteral("ratio"), 0.2);
        item.insert(QStringLiteral("finished"), false);
        item.insert(QStringLiteral("watchedAt"), QStringLiteral("2026-12-29T12:00:00Z"));
        QVariantList primera;
        primera.append(item);
        emit pagina.api.historialCargado(primera, 1, true);
        QCoreApplication::processEvents();

        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Aurora Nocturna")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Ep. 3")));
        QVERIFY(hayTextoQueContenga(pagina.raiz.data(), QStringLiteral("19 min restantes")));

        QObject *tarjeta = hijo(pagina.raiz.data(), QStringLiteral("tarjetaHistorial_0"));
        QVERIFY(tarjeta != nullptr);
        QVERIFY(QMetaObject::invokeMethod(tarjeta, "quitar"));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.quitados.size(), 1);
        QCOMPARE(pagina.api.quitados.first(),
                 refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna#3")));

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonCargarMasHistorial")));
        QCOMPARE(pagina.api.historialesPedidos, QList<qint64>({1, 2}));

        QVariantMap segundo = item;
        segundo.insert(QStringLiteral("id"), 2);
        segundo.insert(QStringLiteral("title"), QStringLiteral("Otra serie"));
        segundo.insert(QStringLiteral("finished"), true);
        QVariantList dos;
        dos.append(segundo);
        emit pagina.api.historialCargado(dos, 2, false);
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Otra serie")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Aurora Nocturna")));
        QVERIFY(!visible(hijo(pagina.raiz.data(), QStringLiteral("contenedorCargarMasHistorial"))));
    }

    void listasCreaYRenombraConDialogo() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Listas.qml"), &error),
                 qPrintable(error));
        QQuickWindow ventanaPrueba;
        QVERIFY(montarEnVentana(pagina.raiz.data(), ventanaPrueba));
        pagina.ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.vecesListas, 1);
        emit pagina.api.listasCargadas(QVariantList{}, QString(), QString());
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Aún no tienes listas")));

        QVariantMap lista;
        lista.insert(QStringLiteral("id"), 7);
        lista.insert(QStringLiteral("name"), QStringLiteral("Finde"));
        lista.insert(QStringLiteral("itemCount"), 2);
        emit pagina.api.listasCargadas(QVariantList{lista}, QString(), QString());
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Finde")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("2 títulos")));

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonNuevaLista")));
        QCoreApplication::processEvents();
        QObject *dialogo = hijo(pagina.raiz.data(), QStringLiteral("dialogoLista"));
        QVERIFY(dialogo != nullptr && dialogo->property("opened").toBool());
        QObject *campo = hijo(pagina.raiz.data(), QStringLiteral("campoNombreLista"));
        QVERIFY(campo != nullptr);
        QVERIFY(campo->setProperty("text", QStringLiteral("Nueva")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonConfirmarLista")));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasCreadas, QStringList({QStringLiteral("Nueva")}));

        QVariantMap nueva;
        nueva.insert(QStringLiteral("id"), 8);
        nueva.insert(QStringLiteral("name"), QStringLiteral("Nueva"));
        nueva.insert(QStringLiteral("itemCount"), 0);
        emit pagina.api.listaCreada(nueva);
        emit pagina.api.listasCambiadas();
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.vecesListas, 2);

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonRenombrarLista_7")));
        QCoreApplication::processEvents();
        QVERIFY(dialogo->property("opened").toBool());
        campo = hijo(pagina.raiz.data(), QStringLiteral("campoNombreLista"));
        QVERIFY(campo != nullptr);
        QVERIFY(campo->setProperty("text", QStringLiteral("Finde largo")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonConfirmarLista")));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasRenombradas.size(), 1);
        QCOMPARE(pagina.api.listasRenombradas.first().first, qint64(7));
        QCOMPARE(pagina.api.listasRenombradas.first().second, QStringLiteral("Finde largo"));
    }

    void listaDetalleQuitaTituloRenombraYElimina() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("ListaDetalle.qml"), &error),
                 qPrintable(error));
        QQuickWindow ventanaPrueba;
        QVERIFY(montarEnVentana(pagina.raiz.data(), ventanaPrueba));
        QVERIFY(pagina.raiz->setProperty("listaId", 7));
        pagina.ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasPedidas, QList<qint64>({7}));

        QVariantMap item;
        item.insert(QStringLiteral("ref"),
                    refMapa(QStringLiteral("fixture"), QStringLiteral("aurora-nocturna")));
        item.insert(QStringLiteral("title"), QStringLiteral("Aurora Nocturna"));
        QVariantList items;
        items.append(item);
        QVariantMap detalle;
        detalle.insert(QStringLiteral("id"), 7);
        detalle.insert(QStringLiteral("name"), QStringLiteral("Finde"));
        detalle.insert(QStringLiteral("items"), items);
        emit pagina.api.listaDetalleListo(detalle);
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Finde")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Aurora Nocturna")));

        QObject *tarjeta = hijo(pagina.raiz.data(), QStringLiteral("tarjetaLista_0"));
        QVERIFY(tarjeta != nullptr);
        QVERIFY(QMetaObject::invokeMethod(tarjeta, "quitar"));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasQuitadas,
                 QStringList({QStringLiteral("fixture/aurora-nocturna")}));

        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonRenombrarEstaLista")));
        QCoreApplication::processEvents();
        QObject *dialogo = hijo(pagina.raiz.data(), QStringLiteral("dialogoListaDetalle"));
        QVERIFY(dialogo != nullptr && dialogo->property("opened").toBool());
        QObject *campo = hijo(pagina.raiz.data(), QStringLiteral("campoNombreListaDetalle"));
        QVERIFY(campo != nullptr);
        QVERIFY(campo->setProperty("text", QStringLiteral("Finde largo")));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonConfirmarDialogoLista")));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasRenombradas.size(), 1);
        QCOMPARE(pagina.api.listasRenombradas.first().first, qint64(7));
        QCOMPARE(pagina.api.listasRenombradas.first().second, QStringLiteral("Finde largo"));
        QVariantMap renombrada = detalle;
        renombrada.insert(QStringLiteral("name"), QStringLiteral("Finde largo"));
        emit pagina.api.listaRenombrada(renombrada);
        QCoreApplication::processEvents();
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Finde largo")));

        QSignalSpy eliminada(pagina.raiz.data(), SIGNAL(eliminada()));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonEliminarEstaLista")));
        QCoreApplication::processEvents();
        QVERIFY(dialogo->property("opened").toBool());
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonConfirmarDialogoLista")));
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.listasEliminadas, QList<qint64>({7}));
        emit pagina.api.listaEliminada(7);
        QCoreApplication::processEvents();
        QCOMPARE(eliminada.count(), 1);
    }

    void perfilPintaSeccionesYAbreHistorial() {
        Pagina pagina;
        QString error;
        QVERIFY2(pagina.cargar(m_temporal.path(), QStringLiteral("Perfil.qml"), &error),
                 qPrintable(error));
        pagina.ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        QCOMPARE(pagina.api.vecesPerfil, 1);
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Cargando tu perfil…")));

        auto resumen = [](const QString &titulo, const QString &valor) {
            QVariantMap item;
            item.insert(QStringLiteral("ref"), refMapa(QStringLiteral("fixture"), valor));
            item.insert(QStringLiteral("title"), titulo);
            return item;
        };
        QVariantMap historialItem;
        historialItem.insert(QStringLiteral("animeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("u")));
        historialItem.insert(QStringLiteral("episodeRef"), refMapa(QStringLiteral("fixture"), QStringLiteral("u#1")));
        historialItem.insert(QStringLiteral("title"), QStringLiteral("Última serie"));
        historialItem.insert(QStringLiteral("episodeNumber"), 1);
        historialItem.insert(QStringLiteral("ratio"), 0.5);
        historialItem.insert(QStringLiteral("finished"), false);
        historialItem.insert(QStringLiteral("watchedAt"), QStringLiteral("2026-12-29T12:00:00Z"));
        QVariantMap historial;
        historial.insert(QStringLiteral("items"), QVariantList{historialItem});
        historial.insert(QStringLiteral("page"), 1);
        historial.insert(QStringLiteral("hasMore"), false);
        QVariantMap datos;
        datos.insert(QStringLiteral("favorites"), QVariantList{resumen(QStringLiteral("Favorita A"), QStringLiteral("a"))});
        datos.insert(QStringLiteral("planToWatch"), QVariantList{resumen(QStringLiteral("Pendiente B"), QStringLiteral("b"))});
        datos.insert(QStringLiteral("watched"), QVariantList{resumen(QStringLiteral("Vista C"), QStringLiteral("c"))});
        datos.insert(QStringLiteral("history"), historial);
        emit pagina.api.perfilListo(datos);
        QCoreApplication::processEvents();

        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Favorita A")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Pendiente B")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Vista C")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Última serie")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Favoritos")));
        QVERIFY(hayTextoVisible(pagina.raiz.data(), QStringLiteral("Últimas reproducciones")));

        QSignalSpy espia(pagina.raiz.data(), SIGNAL(abrirHistorial()));
        QVERIFY(pulsar(pagina.raiz.data(), QStringLiteral("botonVerHistorial")));
        QCOMPARE(espia.count(), 1);
    }

private:
    DirectorioTemporal m_temporal;
};

QTEST_MAIN(PantallasNativas)
#include "pantallas.moc"
