// Pruebas de Inicio y las tarjetas: una sola carga inicial por visita, sin
// recargas cuando llegan portadas y sin cambiar la URL de una portada ya pintada.

#include <QCoreApplication>
#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QImage>
#include <QMetaObject>
#include <QObject>
#include <QQmlComponent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QQuickImageProvider>
#include <QQuickItem>
#include <QQuickWindow>
#include <QQuickStyle>
#include <QScopedPointer>
#include <QSet>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>
#include <QSignalSpy>

#include "iconos.h"
#include "procesos.h"

namespace {

class ImagenVacia : public QQuickImageProvider {
public:
    ImagenVacia() : QQuickImageProvider(QQuickImageProvider::Image) {}
    QImage requestImage(const QString &, QSize *tamano, const QSize &) override {
        QImage imagen(1, 1, QImage::Format_RGB32);
        imagen.fill(Qt::transparent);
        if (tamano != nullptr) *tamano = imagen.size();
        return imagen;
    }
};

class PortadasInicio : public QObject {
    Q_OBJECT
    Q_PROPERTY(int revision READ revision NOTIFY revisionCambiada)

public:
    int revisionValor = 0;
    int solicitudes = 0;
    QSet<QString> listas;

    int revision() const { return revisionValor; }

    Q_INVOKABLE void configurar(const QString &, const QString &) {}
    Q_INVOKABLE QString idPara(const QString &proveedor, const QString &referencia) const {
        return QStringLiteral("id-") + proveedor + QStringLiteral("-") + referencia;
    }
    Q_INVOKABLE void solicitar(const QString &, const QString &) { solicitudes++; }
    Q_INVOKABLE bool cargada(const QString &id) const { return listas.contains(id); }

    void marcarLista(const QString &id) {
        listas.insert(id);
        ++revisionValor;
        emit revisionCambiada();
    }
    void nuevaRevision() {
        ++revisionValor;
        emit revisionCambiada();
    }

signals:
    void revisionCambiada();
    void portadaLista(const QString &proveedor, const QString &referencia);
    void portadaFallida(const QString &proveedor, const QString &referencia);
};

class VentanaInicio : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool servidorListo READ servidorListo WRITE setServidorListo NOTIFY servidorListoChanged)

public:
    bool servidorListo() const { return m_listo; }
    void setServidorListo(bool valor) {
        if (m_listo == valor) return;
        m_listo = valor;
        emit servidorListoChanged();
    }

signals:
    void servidorListoChanged();

private:
    bool m_listo = false;
};

class ApiInicio : public QObject {
    Q_OBJECT

public:
    int inicios = 0;
    int ajustes = 0;
    QList<QVariantMap> quitados;

    Q_INVOKABLE void configurar(const QString &, const QString &) {}
    Q_INVOKABLE void cargarInicio() { inicios++; }
    Q_INVOKABLE void cargarDescubrimiento() {}
    Q_INVOKABLE void cargarHistorial(int = 1) {}
    Q_INVOKABLE void cargarPerfil() {}
    Q_INVOKABLE void cargarListas(const QString & = QString(), const QString & = QString()) {}
    Q_INVOKABLE void cargarLista(qint64) {}
    Q_INVOKABLE void crearLista(const QString &) {}
    Q_INVOKABLE void renombrarLista(qint64, const QString &) {}
    Q_INVOKABLE void eliminarLista(qint64) {}
    Q_INVOKABLE void agregarALista(qint64, const QVariantMap &) {}
    Q_INVOKABLE void quitarDeLista(qint64, const QString &, const QString &) {}
    Q_INVOKABLE void cargarAjustes() { ajustes++; }
    Q_INVOKABLE void actualizarAjustes(const QVariantMap &) {}
    Q_INVOKABLE void cargarBiblioteca() {}
    Q_INVOKABLE void cargarEpisodiosVistos(const QString &, const QString &) {}
    Q_INVOKABLE void buscar(const QString &) {}
    Q_INVOKABLE void cancelarBusqueda() {}
    Q_INVOKABLE void cargarFicha(const QString &, const QString &) {}
    Q_INVOKABLE void cargarRelacionados(const QString &, const QString &) {}
    Q_INVOKABLE void reproducirEpisodio(const QString &, const QString &, const QString &,
                                        const QString & = QString(), bool = false) {}
    Q_INVOKABLE void cancelarReproduccion() {}
    Q_INVOKABLE void cargarSubtitulo(const QString &) {}
    Q_INVOKABLE void cargarSaltos(const QString &, const QString &, int, double) {}
    Q_INVOKABLE void iniciarWatch(const QVariantMap &, const QVariantMap &, const QString &, double) {}
    Q_INVOKABLE void actualizarWatch(qint64, double, double) {}
    Q_INVOKABLE void marcarFavorito(const QVariantMap &, bool) {}
    Q_INVOKABLE void marcarQuieroVer(const QVariantMap &, bool) {}
    Q_INVOKABLE void marcarVisto(const QVariantMap &, bool) {}
    Q_INVOKABLE void quitarDelHistorial(const QVariantMap &episodeRef) { quitados.append(episodeRef); }
    Q_INVOKABLE void cargarDescargas() {}
    Q_INVOKABLE void cargarEspacioDescargas() {}
    Q_INVOKABLE void crearDescarga(const QVariantMap &, const QVariantMap &, const QString &) {}
    Q_INVOKABLE void pausarDescarga(qint64) {}
    Q_INVOKABLE void reanudarDescarga(qint64) {}
    Q_INVOKABLE void eliminarDescarga(qint64) {}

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
    void favoritosListos(const QVariantList &items);
    void quieroVerListos(const QVariantList &items);
    void vistosListos(const QVariantList &items);
    void marcaAplicada(const QString &tipo, const QString &clave, bool valor);
    void marcaFallida(const QString &tipo, const QString &clave, bool valor, const QString &mensaje);
    void historialQuitado(const QString &clave);
    void historialFallido(const QString &clave, const QString &mensaje);
    void episodiosVistosListos(const QString &clave, const QVariantList &episodios);
    void busquedaResultados(const QVariantList &items);
    void busquedaTerminada();
    void fichaLista(const QVariantMap &ficha);
    void relacionadosListos(const QString &proveedor, const QString &referencia,
                            const QVariantList &items);
    void episodiosListos(const QVariantList &episodios);
    void fuentesListas(const QVariantList &fuentes);
    void subtituloListo(const QString &url, const QVariantList &cues);
    void subtituloFallido(const QString &url, const QString &mensaje);
    void saltosListos(const QVariantList &intervalos);
    void ajustesListos(const QVariantMap &ajustes);
    void ajustesActualizados();
    void ajustesFallidos(const QString &mensaje);
    void descargasListas(const QVariantList &items);
    void espacioDescargasListo(const QVariantMap &espacio);
    void descargaCreada(qint64 id);
    void descargaFallida(const QString &mensaje);
    void descargasCambiadas();
    void descargasFallidas(const QString &mensaje);
    void watchIniciado(qint64 id);
    void error(const QString &mensaje);
};

class ServidorInicio : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString estado READ estado NOTIFY estadoCambiado)
    Q_PROPERTY(QString error READ error NOTIFY estadoCambiado)
    Q_PROPERTY(QString baseUrl READ baseUrl NOTIFY listo)
    Q_PROPERTY(QString cookie READ cookie NOTIFY listo)

public:
    QString estado() const { return m_estado; }
    QString error() const { return QString(); }
    QString baseUrl() const { return QStringLiteral("http://127.0.0.1:1"); }
    QString cookie() const { return QStringLiteral("nn_session=prueba"); }
    Q_INVOKABLE void iniciar(const QString & = QString()) {}

    void quedarListo() {
        m_estado = QStringLiteral("listo");
        emit estadoCambiado();
        emit listo();
    }

signals:
    void listo();
    void estadoCambiado();

private:
    QString m_estado = QStringLiteral("iniciando");
};

class BandejaInicio : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool disponible READ disponible CONSTANT)

public:
    bool disponible() const { return false; }
    Q_INVOKABLE void mostrar() {}
    Q_INVOKABLE void ocultar() {}
    Q_INVOKABLE void alternar() {}
    Q_INVOKABLE void salir() {}
    Q_INVOKABLE void avisarOculto(const QString &) {}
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

QObject *imagenDePortada(QObject *raiz) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *objeto : todos) {
        const QVariant fuente = objeto->property("source");
        if (fuente.isValid() && fuente.toString().startsWith(QStringLiteral("image://portada/"))) {
            return objeto;
        }
    }
    return nullptr;
}

QObject *hijo(QObject *raiz, const QString &nombre) {
    QList<QObject *> todos;
    recorrer(raiz, &todos);
    for (QObject *objeto : todos) {
        if (objeto->objectName() == nombre) return objeto;
    }
    return nullptr;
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

}  // namespace

class InicioNativo : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QQuickStyle::setStyle(QStringLiteral("Basic"));
        QVERIFY(m_temporal.isValid());
        QVERIFY2(copiarArbol(QStringLiteral(RONA_RAIZ "/nativo/qml"), m_temporal.path()),
                 "no se pudo copiar nativo/qml al directorio temporal");
    }

    void inicioCargaUnaSolaVezPorVisita() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiInicio api;
        PortadasInicio portadas;
        VentanaInicio ventana;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);

        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("paginas/Inicio.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        auto *vista = qobject_cast<QQuickItem *>(raiz.data());
        QVERIFY(vista);
        QQuickWindow ventanaPrueba;
        ventanaPrueba.resize(800, 600);
        vista->setParentItem(ventanaPrueba.contentItem());
        vista->setWidth(800);
        vista->setHeight(600);
        ventanaPrueba.show();
        QVERIFY(QTest::qWaitForWindowExposed(&ventanaPrueba));
        QCoreApplication::processEvents();

        // Aún no hay servidor: no se pide nada.
        QCOMPARE(api.inicios, 0);

        // Cuando el servidor termina de arrancar, Inicio pide su carga inicial
        // exactamente una vez, aunque siga visible y lleguen respuestas.
        ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 1);
        QTest::qWait(120);
        QCOMPARE(api.inicios, 1);

        // Mientras la primera carga no termina hay 2 filas de 5 tarjetas de
        // esqueleto de 158×204; al llegar el feed desaparecen.
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoInicio"), true), 10);
        QObject *primerEsqueleto = hijo(raiz.data(), QStringLiteral("esqueletoInicio"));
        QVERIFY(primerEsqueleto != nullptr);
        QCOMPARE(primerEsqueleto->property("width").toReal(), 158.0);
        QCOMPARE(primerEsqueleto->property("height").toReal(), 204.0);

        QVariantMap item;
        item.insert(QStringLiteral("ref"),
                    QVariantMap{{QStringLiteral("providerId"), QStringLiteral("p")},
                                {QStringLiteral("value"), QStringLiteral("r")}});
        item.insert(QStringLiteral("title"), QStringLiteral("Título"));
        QVariantMap continuar = item;
        continuar.insert(QStringLiteral("animeRef"), item.value(QStringLiteral("ref")));
        QVariantMap episodio;
        episodio.insert(QStringLiteral("providerId"), QStringLiteral("p"));
        episodio.insert(QStringLiteral("value"), QStringLiteral("r#3"));
        continuar.insert(QStringLiteral("episodeRef"), episodio);
        continuar.insert(QStringLiteral("episodeNumber"), 3);
        emit api.feedListo(QVariantList{item});
        emit api.tendenciasListas(QVariantList{item});
        emit api.continuarListo(QVariantList{continuar});
        emit api.favoritosListos(QVariantList{item});
        emit api.quieroVerListos(QVariantList{item});
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 1);
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoInicio"), true), 0);
        QCOMPARE(raiz->property("favoritos").toList().size(), 1);
        QCOMPARE(raiz->property("continuar").toList().size(), 1);

        // Cada visita a Inicio vuelve a pedir una sola vez.
        QVERIFY(raiz->setProperty("visible", false));
        QCoreApplication::processEvents();
        QVERIFY(raiz->setProperty("visible", true));
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 2);

        QVERIFY(raiz->setProperty("visible", false));
        QCoreApplication::processEvents();
        QVERIFY(raiz->setProperty("visible", true));
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 3);

        // Quitar del historial sigue funcionando y no recarga Inicio entero.
        QObject *fila = hijo(raiz.data(), QStringLiteral("filaContinuar"));
        QVERIFY2(fila, "no se encontró la fila de Continuar viendo");
        QVERIFY(QMetaObject::invokeMethod(fila, "quitar", Q_ARG(QVariant, QVariant(continuar))));
        QCoreApplication::processEvents();
        QCOMPARE(api.quitados.size(), 1);
        QCOMPARE(api.quitados.first().value(QStringLiteral("value")).toString(),
                 QStringLiteral("r#3"));
        QCOMPARE(api.inicios, 3);
    }

    void portadaPintadaNoCambiaDeUrlNiSeVuelveAPedir() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        motor.addImageProvider(QStringLiteral("portada"), new ImagenVacia());
        PortadasInicio portadas;
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);

        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("componentes/Pieza.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);

        QVariantMap ref;
        ref.insert(QStringLiteral("providerId"), QStringLiteral("p"));
        ref.insert(QStringLiteral("value"), QStringLiteral("r"));
        QVariantMap item;
        item.insert(QStringLiteral("ref"), ref);
        item.insert(QStringLiteral("title"), QStringLiteral("Aurora"));
        QVERIFY(raiz->setProperty("item", item));
        QCoreApplication::processEvents();
        QCOMPARE(portadas.solicitudes, 1);

        const QString id = portadas.idPara(QStringLiteral("p"), QStringLiteral("r"));
        portadas.marcarLista(id);
        QCoreApplication::processEvents();

        QObject *imagen = imagenDePortada(raiz.data());
        QVERIFY2(imagen, "la portada pintada no aparece en la tarjeta");
        const QString fuenteInicial = imagen->property("source").toString();
        QCOMPARE(fuenteInicial, QStringLiteral("image://portada/") + id);

        // La revisión global cambia cada vez que llega cualquier otra portada:
        // las tarjetas ya pintadas no deben recargar su imagen.
        for (int i = 0; i < 6; i++) {
            portadas.nuevaRevision();
            QCoreApplication::processEvents();
            QCOMPARE(imagen->property("source").toString(), fuenteInicial);
        }

        // Cambiar el modelo sin cambiar de título no vuelve a pedir portada.
        QVariantMap item2 = item;
        item2.insert(QStringLiteral("title"), QStringLiteral("Aurora (actualizado)"));
        item2.insert(QStringLiteral("year"), 2024);
        QVERIFY(raiz->setProperty("item", item2));
        QCoreApplication::processEvents();
        QCOMPARE(portadas.solicitudes, 1);
        QCOMPARE(imagen->property("source").toString(), fuenteInicial);
    }

    void mainCargaInicioUnaSolaVezAlPasarElServidorAListo() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiInicio api;
        PortadasInicio portadas;
        ServidorInicio servidor;
        BandejaInicio bandeja;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("servidor"), &servidor);
        motor.rootContext()->setContextProperty(QStringLiteral("bandeja"), &bandeja);
        motor.rootContext()->setContextProperty(QStringLiteral("enlaceArranque"), QVariantMap());
        motor.rootContext()->setContextProperty(QStringLiteral("versionAplicacion"),
                                                QStringLiteral("prueba"));
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());

        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("Main.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 0);

        servidor.quedarListo();
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 1);
        QCOMPARE(api.ajustes, 1);
        QTest::qWait(120);
        QCOMPARE(api.inicios, 1);
    }

    void errorDeCargaCambiaEsqueletoPorAvisoYReintento() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiInicio api;
        PortadasInicio portadas;
        VentanaInicio ventana;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());

        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("paginas/Inicio.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 1);
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoInicio"), true), 10);

        emit api.error(QStringLiteral("sin red"));
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("cargando").toBool(), false);
        QCOMPARE(raiz->property("errorCarga").toString(), QStringLiteral("sin red"));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("No se pudo cargar el inicio: sin red")));
        // El esqueleto ya no late: su columna está oculta.
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoInicio"), true), 0);
        QObject *reintentar = hijo(raiz.data(), QStringLiteral("botonReintentarInicio"));
        QVERIFY(reintentar != nullptr && reintentar->property("visible").toBool());
        QVERIFY(QMetaObject::invokeMethod(reintentar, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(api.inicios, 2);
        QCOMPARE(raiz->property("cargando").toBool(), true);
        QVERIFY(raiz->property("errorCarga").toString().isEmpty());

        emit api.feedListo(QVariantList{});
        emit api.recomendacionesListas(QVariantList{}, true);
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("cargando").toBool(), false);
        QCOMPARE(contarPorNombre(raiz.data(), QStringLiteral("esqueletoInicio"), true), 0);
    }

    void recomendacionesYGenerosSalenDeDatosReales() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiInicio api;
        PortadasInicio portadas;
        VentanaInicio ventana;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());

        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("paginas/Inicio.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        emit api.feedListo(QVariantList{});
        QCoreApplication::processEvents();

        auto recomendacion = [](const QString &titulo, const QStringList &tags) {
            QVariantMap item;
            item.insert(QStringLiteral("ref"),
                        QVariantMap{{QStringLiteral("providerId"), QStringLiteral("p")},
                                    {QStringLiteral("value"), titulo}});
            item.insert(QStringLiteral("title"), titulo);
            item.insert(QStringLiteral("year"), 2024);
            item.insert(QStringLiteral("kind"), QStringLiteral("tv"));
            item.insert(QStringLiteral("format"), QStringLiteral("series"));
            item.insert(QStringLiteral("tags"), tags);
            return item;
        };
        emit api.recomendacionesListas(QVariantList{
            recomendacion(QStringLiteral("Uno"), {QStringLiteral("Acción"), QStringLiteral("Drama")}),
            recomendacion(QStringLiteral("Dos"), {QStringLiteral("Acción")})}, false);
        QCoreApplication::processEvents();

        QCOMPARE(raiz->property("recomendaciones").toList().size(), 2);
        const QVariantList generos = raiz->property("generos").toList();
        QCOMPARE(generos.size(), 2);
        QCOMPARE(generos.first().toMap().value(QStringLiteral("name")).toString(), QStringLiteral("Acción"));
        QCOMPARE(generos.first().toMap().value(QStringLiteral("count")).toInt(), 2);
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Recomendado para ti")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Géneros")));

        QSignalSpy espia(raiz.data(), SIGNAL(buscarTexto(QString)));
        QObject *chip = hijo(raiz.data(), QStringLiteral("genero_0"));
        QVERIFY(chip != nullptr && chip->property("visible").toBool());
        QVERIFY(QMetaObject::invokeMethod(chip, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(espia.count(), 1);
        QCOMPARE(espia.first().first().toString(), QStringLiteral("Acción"));
    }

    void inicioPintaDescubrimientoYListas() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        ApiInicio api;
        PortadasInicio portadas;
        VentanaInicio ventana;
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        motor.rootContext()->setContextProperty(QStringLiteral("ventana"), &ventana);
        motor.rootContext()->setContextProperty(QStringLiteral("guion"), QString());

        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("paginas/Inicio.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        ventana.setServidorListo(true);
        QCoreApplication::processEvents();
        emit api.feedListo(QVariantList{});
        QCoreApplication::processEvents();

        auto descubrir = [](int id, const QString &titulo) {
            QVariantMap item;
            item.insert(QStringLiteral("anilistId"), id);
            item.insert(QStringLiteral("title"), titulo);
            item.insert(QStringLiteral("cover"), QStringLiteral("/api/anilist/image/cover/%1").arg(id));
            item.insert(QStringLiteral("score"), 86);
            return item;
        };
        emit api.descubrimientoTopListo(QVariantList{descubrir(1, QStringLiteral("Top Uno"))});
        emit api.descubrimientoPopularListo(QVariantList{descubrir(2, QStringLiteral("Popular Dos"))});
        emit api.descubrimientoPeliculasListo(QVariantList{descubrir(3, QStringLiteral("Película Tres"))});
        QCoreApplication::processEvents();

        QCOMPARE(raiz->property("top100").toList().size(), 1);
        QCOMPARE(raiz->property("popular").toList().size(), 1);
        QCOMPARE(raiz->property("peliculas").toList().size(), 1);
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Top 100 de AniList")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Popular ahora")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Películas más vistas")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Top Uno")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Popular Dos")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Película Tres")));

        QVariantMap lista;
        lista.insert(QStringLiteral("id"), 7);
        lista.insert(QStringLiteral("name"), QStringLiteral("Finde"));
        lista.insert(QStringLiteral("itemCount"), 1);
        emit api.listasCargadas(QVariantList{lista}, QString(), QString());
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("listas").toList().size(), 1);
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Finde")));

        QVariantMap itemLista = descubrir(4, QStringLiteral("Dentro de la lista"));
        QVariantMap detalle;
        detalle.insert(QStringLiteral("id"), 7);
        detalle.insert(QStringLiteral("name"), QStringLiteral("Finde"));
        detalle.insert(QStringLiteral("items"), QVariantList{itemLista});
        emit api.listaDetalleListo(detalle);
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("listas").toList().first().toMap()
                     .value(QStringLiteral("items")).toList().size(), 1);
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Dentro de la lista")));

        emit api.descubrimientoFallido(QStringLiteral("AniList no responde"));
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("descubrimientoError").toString(), QStringLiteral("AniList no responde"));
        QVERIFY(hayTextoVisible(raiz.data(),
                                QStringLiteral("No se pudo cargar el descubrimiento de AniList: AniList no responde")));
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Popular Dos")));
    }

    void piezaMuestraMetaProgresoYQuitarSinCambiarAlto() {
        QQmlEngine motor;
        motor.addImageProvider(QStringLiteral("portada"), new ImagenVacia());
        PortadasInicio portadas;
        motor.rootContext()->setContextProperty(QStringLiteral("portadas"), &portadas);
        QQmlComponent componente(
            &motor, QUrl::fromLocalFile(m_temporal.filePath(QStringLiteral("componentes/Pieza.qml"))));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);

        QVariantMap item;
        item.insert(QStringLiteral("ref"), QVariantMap{{QStringLiteral("providerId"), QStringLiteral("p")},
                                                       {QStringLiteral("value"), QStringLiteral("r")}});
        item.insert(QStringLiteral("title"), QStringLiteral("Aurora"));
        item.insert(QStringLiteral("year"), 2024);
        item.insert(QStringLiteral("kind"), QStringLiteral("tv"));
        item.insert(QStringLiteral("format"), QStringLiteral("series"));
        QVERIFY(raiz->setProperty("item", item));
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("metaLinea").toString(), QStringLiteral("2024 · Serie"));
        QCOMPARE(raiz->property("height").toReal(), 252.0);
        QVERIFY(!hayTextoVisible(raiz.data(), QStringLiteral("p")));

        QVariantMap continuar = item;
        continuar.insert(QStringLiteral("episodeNumber"), 3);
        continuar.insert(QStringLiteral("positionS"), 300);
        continuar.insert(QStringLiteral("durationS"), 1440);
        continuar.insert(QStringLiteral("ratio"), 0.2);
        continuar.insert(QStringLiteral("episodeRef"),
                         QVariantMap{{QStringLiteral("providerId"), QStringLiteral("p")},
                                     {QStringLiteral("value"), QStringLiteral("r#3")}});
        QVERIFY(raiz->setProperty("item", continuar));
        QVERIFY(raiz->setProperty("mostrarQuitar", true));
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("metaLinea").toString(), QStringLiteral("Ep. 3 · 19 min restantes"));
        QCOMPARE(raiz->property("height").toReal(), 252.0);
        QVERIFY(hayTextoVisible(raiz.data(), QStringLiteral("Ep. 3 · 19 min restantes")));
        QObject *quitar = hijo(raiz.data(), QStringLiteral("botonQuitarHistorial"));
        QVERIFY(quitar != nullptr && quitar->property("visible").toBool());
        // Sin hover el icono está atenuado a opacidad 0, pero sigue en su sitio.
        QCOMPARE(quitar->property("opacity").toReal(), 0.0);
        QSignalSpy espia(raiz.data(), SIGNAL(quitar()));
        QVERIFY(QMetaObject::invokeMethod(quitar, "pulsado"));
        QCOMPARE(espia.count(), 1);
    }

private:
    DirectorioTemporal m_temporal;
};

QTEST_MAIN(InicioNativo)
#include "inicio.moc"
