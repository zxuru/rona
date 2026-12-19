// Sonda QML del reproductor: carga el Reproductor.qml real con un MediaPlayer
// simulado para comprobar el orden de guardado y parada al volver.

#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QFileInfo>
#include <QGuiApplication>
#include <QHoverEvent>
#include <QMediaPlayer>
#include <QMetaObject>
#include <QObject>
#include <QPointer>
#include <QQmlComponent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QQuickItem>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QSignalSpy>
#include <QTest>
#include <QTimer>
#include <QUrl>
#include <QVariantList>
#include <QVariantMap>
#include <cmath>

#include "iconos.h"
#include "procesos.h"

namespace {

class VideoOutputFalso : public QQuickItem {
    Q_OBJECT
    Q_PROPERTY(int fillMode READ fillMode WRITE setFillMode)

public:
    enum FillMode { Stretch = 0, PreserveAspectFit = 1, PreserveAspectCrop = 2 };
    Q_ENUM(FillMode)

    explicit VideoOutputFalso(QQuickItem *parent = nullptr) : QQuickItem(parent) {}
    int fillMode() const { return m_fillMode; }
    void setFillMode(int valor) { m_fillMode = valor; }

private:
    int m_fillMode = Stretch;
};

class AudioOutputFalso : public QObject {
    Q_OBJECT
    Q_PROPERTY(double volume READ volume WRITE setVolume NOTIFY volumeChanged)

public:
    explicit AudioOutputFalso(QObject *parent = nullptr) : QObject(parent) {}
    double volume() const { return m_volume; }
    void setVolume(double valor) {
        if (m_volume == valor) return;
        m_volume = valor;
        emit volumeChanged();
    }

signals:
    void volumeChanged();

private:
    double m_volume = 1.0;
};

class MediaPlayerFalso : public QObject {
    Q_OBJECT
    Q_PROPERTY(qint64 position READ position NOTIFY positionChanged)
    Q_PROPERTY(qint64 duration READ duration NOTIFY durationChanged)
    Q_PROPERTY(int playbackState READ playbackState NOTIFY playbackStateChanged)
    Q_PROPERTY(int mediaStatus READ mediaStatus NOTIFY mediaStatusChanged)
    Q_PROPERTY(QString source READ source WRITE setSource NOTIFY sourceChanged)
    Q_PROPERTY(QObject *videoOutput READ videoOutput WRITE setVideoOutput)
    Q_PROPERTY(QObject *audioOutput READ audioOutput WRITE setAudioOutput)

public:
    enum Estado {
        NoError = 0,
        StoppedState = 0,
        PlayingState = 1,
        PausedState = 2,
        LoadedMedia = 7,
        EndOfMedia = 8
    };
    Q_ENUM(Estado)

    explicit MediaPlayerFalso(QObject *parent = nullptr) : QObject(parent) {}

    qint64 position() const { return m_position; }
    qint64 duration() const { return m_duration; }
    int playbackState() const { return m_playbackState; }
    int mediaStatus() const { return m_mediaStatus; }
    QString source() const { return m_source; }
    QObject *videoOutput() const { return m_videoOutput; }
    QObject *audioOutput() const { return m_audioOutput; }

    void setSource(const QString &valor) {
        if (m_source == valor) return;
        m_source = valor;
        emit sourceChanged();
    }
    void setVideoOutput(QObject *valor) { m_videoOutput = valor; }
    void setAudioOutput(QObject *valor) { m_audioOutput = valor; }

    Q_INVOKABLE void stop() {
        if (m_position != 0) {
            m_position = 0;
            emit positionChanged();
        }
        if (m_playbackState != 0) {
            m_playbackState = 0;
            emit playbackStateChanged();
        }
    }

    Q_INVOKABLE void play() {
        if (m_playbackState == PlayingState) return;
        m_playbackState = PlayingState;
        emit playbackStateChanged();
    }

    Q_INVOKABLE void pause() {
        if (m_playbackState != PlayingState) return;
        m_playbackState = PausedState;
        emit playbackStateChanged();
    }

    Q_INVOKABLE void setMediaStatus(int estado) {
        if (m_mediaStatus == estado) return;
        m_mediaStatus = estado;
        emit mediaStatusChanged();
    }

    Q_INVOKABLE void setPosition(qint64 valor) {
        if (m_position == valor) return;
        m_position = valor;
        emit positionChanged();
    }

signals:
    void positionChanged();
    void durationChanged();
    void playbackStateChanged();
    void mediaStatusChanged();
    void sourceChanged();
    void errorOccurred(int error, const QString &mensaje);

private:
    qint64 m_position = 42500;
    qint64 m_duration = 1440000;
    int m_playbackState = PlayingState;
    int m_mediaStatus = LoadedMedia;
    QString m_source;
    QObject *m_videoOutput = nullptr;
    QObject *m_audioOutput = nullptr;
};

class ApiFalsa : public QObject {
    Q_OBJECT

public:
    struct Llamada {
        qint64 id = 0;
        double posicion = 0;
        double duracion = 0;
    };

    QList<Llamada> llamadas;
    int inicios = 0;
    int resoluciones = 0;

    Q_INVOKABLE void iniciarWatch(const QVariantMap &, const QVariantMap &, const QString &, double) {
        inicios++;
        QTimer::singleShot(0, this, [this]() { emit watchIniciado(7); });
    }
    Q_INVOKABLE void actualizarWatch(qint64 id, double posicion, double duracion) {
        llamadas.append({id, posicion, duracion});
    }
    Q_INVOKABLE void cargarSubtitulo(const QString &) {}
    Q_INVOKABLE void cargarSaltos(const QString &, const QString &, int, double) {}
    Q_INVOKABLE void reproducirEpisodio(const QString &, const QString &, const QString &,
                                        const QString &, bool) { resoluciones++; }

signals:
    void watchIniciado(qint64 id);
    void subtituloListo(const QString &url, const QVariantList &cues);
    void subtituloFallido(const QString &url, const QString &mensaje);
    void saltosListos(const QVariantList &intervalos);
};

class NavegacionFalsa : public QObject {
    Q_OBJECT

public:
    QPointer<QQuickItem> pagina;

public slots:
    void ocultar() {
        if (pagina) pagina->setVisible(false);
    }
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

bool escribirTonoWav(const QString &ruta) {
    const int hz = 44100;
    const int muestras = hz * 4;
    QByteArray datos;
    datos.reserve(44 + muestras * 2);
    auto u16 = [&datos](quint16 valor) {
        datos.append(char(valor & 0xff));
        datos.append(char((valor >> 8) & 0xff));
    };
    auto u32 = [&datos](quint32 valor) {
        for (int i = 0; i < 4; i++) datos.append(char((valor >> (8 * i)) & 0xff));
    };
    datos.append("RIFF", 4);
    u32(36 + static_cast<quint32>(muestras * 2));
    datos.append("WAVEfmt ", 8);
    u32(16);
    u16(1);
    u16(1);
    u32(hz);
    u32(hz * 2);
    u16(2);
    u16(16);
    datos.append("data", 4);
    u32(static_cast<quint32>(muestras * 2));
    for (int i = 0; i < muestras; i++) {
        const auto valor = static_cast<qint16>(
            12000.0 * std::sin(2.0 * 3.14159265358979323846 * 440.0 * i / hz));
        u16(static_cast<quint16>(valor));
    }
    QFile archivo(ruta);
    if (!archivo.open(QIODevice::WriteOnly | QIODevice::Truncate)) return false;
    return archivo.write(datos) == datos.size();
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
        if (valor.isValid() && valor.toString() == texto
                && objeto->property("visible").toBool()) {
            return true;
        }
    }
    return false;
}

void moverRaton(QQuickWindow &ventana, const QPointF &nuevo, const QPointF &anterior) {
    QHoverEvent evento(QEvent::HoverMove, nuevo, ventana.mapToGlobal(nuevo.toPoint()), anterior);
    QCoreApplication::sendEvent(&ventana, &evento);
    QCoreApplication::processEvents();
}

struct EntornoReproductor {
    QQmlEngine motor;
    ApiFalsa api;
    QScopedPointer<QQmlComponent> componente;
    QScopedPointer<QObject> raiz;
    QQuickWindow ventana;
    QQuickItem *item = nullptr;
    MediaPlayerFalso *reproductor = nullptr;
    AudioOutputFalso *audio = nullptr;

    bool iniciar(const QString &rutaQml, const QString &iconos) {
        motor.addImageProvider(QStringLiteral("icono"), new IconoProvider(iconos));
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);
        componente.reset(new QQmlComponent(&motor, QUrl::fromLocalFile(rutaQml)));
        if (componente->isError()) {
            qWarning() << componente->errorString();
            return false;
        }
        raiz.reset(componente->create());
        if (!raiz) return false;
        item = qobject_cast<QQuickItem *>(raiz.data());
        if (!item) return false;
        ventana.resize(960, 540);
        item->setParentItem(ventana.contentItem());
        item->setWidth(960);
        item->setHeight(540);
        ventana.show();
        if (!QTest::qWaitForWindowExposed(&ventana)) return false;
        item->forceActiveFocus();
        reproductor = raiz->findChild<MediaPlayerFalso *>();
        audio = raiz->findChild<AudioOutputFalso *>();
        return reproductor != nullptr && audio != nullptr;
    }

    void prepararSesion() {
        raiz->setProperty("watchId", 7.0);
        raiz->setProperty("sesionIniciada", true);
        raiz->setProperty("cargandoEpisodio", false);
        reproductor->setPosition(42500);
        item->forceActiveFocus();
        QCoreApplication::processEvents();
    }
};

}  // namespace

class ReproductorNativo : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QQuickStyle::setStyle(QStringLiteral("Basic"));
        qmlRegisterType<VideoOutputFalso>("MultimediaPrueba", 1, 0, "VideoOutput");
        qmlRegisterType<AudioOutputFalso>("MultimediaPrueba", 1, 0, "AudioOutput");
        qmlRegisterType<MediaPlayerFalso>("MultimediaPrueba", 1, 0, "MediaPlayer");

        QVERIFY(m_temporal.isValid());
        const QDir origen(QStringLiteral(RONA_RAIZ "/nativo/qml"));
        const QDir destino(m_temporal.path());
        QVERIFY(copiarArbol(origen.absolutePath(), m_temporal.path()));
        QVERIFY(destino.mkpath(QStringLiteral("paginas")));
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
        QVERIFY(destino.mkpath(QStringLiteral("componentes")));
        for (const QString &archivo : componentesOrigen.entryList(QDir::Files)) {
            QVERIFY(copiarArchivo(componentesOrigen.filePath(archivo),
                                  componentesDestino.filePath(archivo)));
        }

        QFile entrada(origen.filePath(QStringLiteral("paginas/Reproductor.qml")));
        QVERIFY(entrada.open(QIODevice::ReadOnly));
        QByteArray fuente = entrada.readAll();
        entrada.close();
        QVERIFY(fuente.contains("import QtMultimedia"));
        fuente.replace("import QtMultimedia", "import MultimediaPrueba 1.0");

        QFile salida(destino.filePath(QStringLiteral("paginas/Reproductor.qml")));
        QVERIFY(salida.open(QIODevice::WriteOnly | QIODevice::Truncate));
        QCOMPARE(salida.write(fuente), fuente.size());
        salida.close();
        m_rutaQml = destino.filePath(QStringLiteral("paginas/Reproductor.qml"));

        QVERIFY(m_temporalReal.isValid());
        QVERIFY(copiarArbol(QStringLiteral(RONA_RAIZ "/nativo/qml"), m_temporalReal.path()));
        m_rutaQmlReal = QDir(m_temporalReal.path()).filePath(QStringLiteral("paginas/Reproductor.qml"));
        m_tono = QDir(m_temporal.path()).filePath(QStringLiteral("tono.wav"));
        QVERIFY(escribirTonoWav(m_tono));
    }

    void volverGuardaLaPosicionRealUnaSolaVezYDespuesDetiene() {
        QQmlEngine motor;
        ApiFalsa api;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);

        QQmlComponent componente(&motor, QUrl::fromLocalFile(m_rutaQml));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        QVERIFY(raiz->setProperty("watchId", 7.0));
        QVERIFY(raiz->setProperty("sesionIniciada", true));
        QCOMPARE(raiz->property("visible").toBool(), true);

        NavegacionFalsa navegacion;
        navegacion.pagina = qobject_cast<QQuickItem *>(raiz.data());
        QVERIFY(navegacion.pagina);
        const auto conexion = QObject::connect(raiz.data(), SIGNAL(volver()), &navegacion,
                                               SLOT(ocultar()));
        QVERIFY(conexion);

        MediaPlayerFalso *reproductor = raiz->findChild<MediaPlayerFalso *>();
        QVERIFY2(reproductor, "no se encontró el MediaPlayer simulado");
        QCOMPARE(reproductor->position(), qint64(42500));

        QVERIFY(QMetaObject::invokeMethod(raiz.data(), "cerrarSesion"));
        QCoreApplication::processEvents();

        QCOMPARE(raiz->property("visible").toBool(), false);
        QCOMPARE(api.llamadas.size(), 1);
        QCOMPARE(api.llamadas.first().id, qint64(7));
        QCOMPARE(api.llamadas.first().posicion, 42.5);
        QCOMPARE(api.llamadas.first().duracion, 1440.0);
        QCOMPARE(reproductor->position(), qint64(0));
    }


    void salirAntesDeQueLlegueElWatchCierraLaSesionSinDejarlaHuerfana() {
        QQmlEngine motor;
        ApiFalsa api;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);

        QQmlComponent componente(&motor, QUrl::fromLocalFile(m_rutaQml));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        QVERIFY(raiz->setProperty("sesionIniciada", true));
        QCOMPARE(raiz->property("watchId").toDouble(), 0.0);

        NavegacionFalsa navegacion;
        navegacion.pagina = qobject_cast<QQuickItem *>(raiz.data());
        QVERIFY(navegacion.pagina);
        QVERIFY(QObject::connect(raiz.data(), SIGNAL(volver()), &navegacion, SLOT(ocultar())));

        MediaPlayerFalso *reproductor = raiz->findChild<MediaPlayerFalso *>();
        QVERIFY(reproductor);

        QVERIFY(QMetaObject::invokeMethod(raiz.data(), "cerrarSesion"));
        QCoreApplication::processEvents();
        QCOMPARE(raiz->property("visible").toBool(), false);
        QCOMPARE(reproductor->playbackState(), 0);
        QCOMPARE(api.llamadas.size(), 0);

        // La respuesta del POST /api/watch llega cuando ya se salió: tiene que
        // cerrarse con la última posición conocida, una sola vez.
        emit api.watchIniciado(9);
        QCoreApplication::processEvents();
        QCOMPARE(api.llamadas.size(), 1);
        QCOMPARE(api.llamadas.first().id, qint64(9));
        QCOMPARE(api.llamadas.first().posicion, 42.5);
        QCOMPARE(api.llamadas.first().duracion, 1440.0);

        // Una respuesta repetida del mismo id no vuelve a guardar la posición.
        emit api.watchIniciado(9);
        QCoreApplication::processEvents();
        QCOMPARE(api.llamadas.size(), 1);
    }

    void ocultarVentanaConMediaPlayerRealDetieneYGuardaUnaSolaVez() {
        QQmlEngine motor;
        ApiFalsa api;
        motor.addImageProvider(QStringLiteral("icono"),
            new IconoProvider(QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        motor.rootContext()->setContextProperty(QStringLiteral("api"), &api);

        QQmlComponent componente(&motor, QUrl::fromLocalFile(m_rutaQmlReal));
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> raiz(componente.create());
        QVERIFY(raiz);
        auto *item = qobject_cast<QQuickItem *>(raiz.data());
        QVERIFY(item);

        QQuickWindow ventana;
        ventana.resize(640, 360);
        item->setParentItem(ventana.contentItem());
        item->setWidth(640);
        item->setHeight(360);

        QVariantMap anime;
        anime.insert(QStringLiteral("providerId"), QStringLiteral("fake"));
        anime.insert(QStringLiteral("value"), QStringLiteral("serie"));
        QVariantMap episodio;
        episodio.insert(QStringLiteral("providerId"), QStringLiteral("fake"));
        episodio.insert(QStringLiteral("value"), QStringLiteral("serie#1"));
        QVERIFY(raiz->setProperty("animeRef", anime));
        QVERIFY(raiz->setProperty("episodeRef", episodio));
        QVERIFY(raiz->setProperty("inicioS", 0.0));
        QVERIFY(raiz->setProperty("titulo", QStringLiteral("Serie")));

        ventana.show();
        QVERIFY(QTest::qWaitForWindowExposed(&ventana));

        QVariantList fuentes;
        fuentes.append(QVariantMap{
            {QStringLiteral("url"), QUrl::fromLocalFile(m_tono).toString()},
            {QStringLiteral("kind"), QStringLiteral("file")},
            {QStringLiteral("quality"), QStringLiteral("")},
            {QStringLiteral("subtitles"), QVariantList{}}});
        QVERIFY(raiz->setProperty("fuentes", fuentes));

        QMediaPlayer *reproductor = raiz->findChild<QMediaPlayer *>();
        QVERIFY2(reproductor, "no se encontró el MediaPlayer real");
        QTRY_VERIFY_WITH_TIMEOUT(reproductor->playbackState() == QMediaPlayer::PlayingState, 5000);
        QTRY_VERIFY_WITH_TIMEOUT(reproductor->position() > 100, 5000);
        QTRY_COMPARE_WITH_TIMEOUT(raiz->property("watchId").toDouble(), 7.0, 3000);
        QCOMPARE(api.inicios, 1);
        QCOMPARE(api.llamadas.size(), 0);

        ventana.hide();
        QTRY_COMPARE_WITH_TIMEOUT(reproductor->playbackState(), QMediaPlayer::StoppedState, 2000);
        QCoreApplication::processEvents();

        QCOMPARE(raiz->property("watchId").toDouble(), 0.0);
        QCOMPARE(raiz->property("sesionIniciada").toBool(), false);
        QCOMPARE(api.llamadas.size(), 1);
        QCOMPARE(api.llamadas.first().id, qint64(7));
        QVERIFY2(api.llamadas.first().posicion > 0.0, "no se guardó la posición real");
        QVERIFY(api.llamadas.first().duracion > 1.0);

        // Volver a ocultar o enseñar la ventana no repite el guardado.
        ventana.show();
        QTest::qWait(120);
        ventana.hide();
        QCoreApplication::processEvents();
        QCOMPARE(reproductor->playbackState(), QMediaPlayer::StoppedState);
        QCOMPARE(api.llamadas.size(), 1);
    }

    void clicYTecladoAlternanPausaConIconoCentral() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();
        QSignalSpy volver(e.raiz.data(), SIGNAL(volver()));
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));

        // Clic sobre el vídeo: pausa (el clic simple espera 220 ms para no
        // confundirse con el doble clic de pantalla completa).
        QTest::mouseClick(&e.ventana, Qt::LeftButton, Qt::NoModifier, QPoint(480, 270));
        QTest::qWait(300);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PausedState));
        // En pausa se muestra el símbolo central, sin la palabra «Pausa», junto
        // al resto de la interfaz; no es un destello de 600 ms.
        QVERIFY(!e.raiz->property("iconoCentralVisible").toBool());
        QObject *indicadorPausa = hijo(e.raiz.data(), QStringLiteral("indicadorPausa"));
        QVERIFY(indicadorPausa != nullptr);
        QTRY_VERIFY_WITH_TIMEOUT(indicadorPausa->property("visible").toBool(), 400);
        QObject *iconoPausa = hijo(e.raiz.data(), QStringLiteral("iconoPausaPermanente"));
        QVERIFY(iconoPausa != nullptr);
        QCOMPARE(iconoPausa->property("nombre").toString(), QStringLiteral("pausa"));
        QCOMPARE(iconoPausa->property("tamano").toInt(), 64);
        QVERIFY2(!hayTextoVisible(e.raiz.data(), QStringLiteral("Pausa")),
                 "la palabra «Pausa» no debe mostrarse sobre el vídeo");
        QTest::qWait(900);
        QVERIFY2(indicadorPausa->property("visible").toBool(),
                 "el símbolo de pausa desapareció antes de los 3 s sin mover el ratón");

        // Pasados 3 s sin mover el ratón también desaparecen el símbolo y las
        // barras; el vídeo sigue en pausa.
        QTRY_VERIFY_WITH_TIMEOUT(!e.raiz->property("controlesVisibles").toBool(), 2300);
        QTRY_VERIFY_WITH_TIMEOUT(!indicadorPausa->property("visible").toBool(), 700);
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PausedState));

        // Mover el ratón sobre el vídeo devuelve la interfaz y el símbolo.
        moverRaton(e.ventana, QPointF(640, 360), QPointF(100, 100));
        QTRY_VERIFY_WITH_TIMEOUT(e.raiz->property("controlesVisibles").toBool(), 400);
        QTRY_VERIFY_WITH_TIMEOUT(indicadorPausa->property("visible").toBool(), 500);

        // Espacio reanuda: el indicador se desvanece y hay confirmación breve.
        QTest::keyClick(&e.ventana, Qt::Key_Space);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));
        QTRY_VERIFY_WITH_TIMEOUT(!indicadorPausa->property("visible").toBool(), 700);
        QCOMPARE(e.raiz->property("iconoCentral").toString(), QStringLiteral("play"));
        QVERIFY(e.raiz->property("iconoCentralVisible").toBool());
        QObject *iconoCentral = hijo(e.raiz.data(), QStringLiteral("iconoCentral"));
        QVERIFY(iconoCentral != nullptr);
        QCOMPARE(iconoCentral->property("tamano").toInt(), 64);
        QTest::qWait(750);
        QVERIFY(!e.raiz->property("iconoCentralVisible").toBool());

        // K pausa y vuelve a reproducir.
        QTest::keyClick(&e.ventana, Qt::Key_K);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PausedState));
        QTRY_VERIFY_WITH_TIMEOUT(indicadorPausa->property("visible").toBool(), 500);
        QTest::keyClick(&e.ventana, Qt::Key_K);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));
        QTRY_VERIFY_WITH_TIMEOUT(!indicadorPausa->property("visible").toBool(), 700);

        // Doble clic: pantalla completa sin alternar la reproducción.
        QTest::mouseDClick(&e.ventana, Qt::LeftButton, Qt::NoModifier, QPoint(480, 270));
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("pantallaCompleta").toBool());
        QTest::qWait(300);
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));
        QTest::keyClick(&e.ventana, Qt::Key_F);
        QCoreApplication::processEvents();
        QVERIFY(!e.raiz->property("pantallaCompleta").toBool());
        QCOMPARE(volver.count(), 0);
    }

    void unSoloBotonAbreLosAjustesDelEpisodio() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();
        QList<QObject *> todos;
        recorrer(e.raiz.data(), &todos);
        int accesos = 0;
        for (QObject *objeto : todos) {
            if (objeto->objectName() == QStringLiteral("botonAjustesEpisodio")) accesos++;
        }
        QCOMPARE(accesos, 1);
        QVERIFY(hijo(e.raiz.data(), QStringLiteral("botonFuente")) == nullptr);
        QVERIFY(hijo(e.raiz.data(), QStringLiteral("botonSubtitulos")) == nullptr);
        QObject *boton = hijo(e.raiz.data(), QStringLiteral("botonAjustesEpisodio"));
        QVERIFY(boton != nullptr && boton->property("visible").toBool());
        auto *botonItem = qobject_cast<QQuickItem *>(boton);
        QVERIFY(botonItem != nullptr);
        // Clic real sobre el botón: la capa que detecta movimiento no puede
        // robar pulsaciones a los controles.
        QTest::mouseClick(&e.ventana, Qt::LeftButton, Qt::NoModifier,
                          botonItem->mapToScene(QPointF(botonItem->width() / 2,
                                                        botonItem->height() / 2)).toPoint());
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("panelAbierto").toBool());
        QObject *panel = hijo(e.raiz.data(), QStringLiteral("panelAjustes"));
        QVERIFY(panel != nullptr && panel->property("visible").toBool());
        QVERIFY(hayTextoVisible(e.raiz.data(), QStringLiteral("Ajustes del episodio")));
        QVERIFY(hayTextoVisible(e.raiz.data(), QStringLiteral("Fuente")));
        QVERIFY(hayTextoVisible(e.raiz.data(), QStringLiteral("Subtítulos")));
        // Cerrar con un clic real en el botón del panel.
        QObject *cerrar = hijo(e.raiz.data(), QStringLiteral("botonCerrarPanel"));
        auto *cerrarItem = qobject_cast<QQuickItem *>(cerrar);
        QVERIFY(cerrarItem != nullptr);
        QTest::mouseClick(&e.ventana, Qt::LeftButton, Qt::NoModifier,
                          cerrarItem->mapToScene(QPointF(cerrarItem->width() / 2,
                                                         cerrarItem->height() / 2)).toPoint());
        QCoreApplication::processEvents();
        QVERIFY(!e.raiz->property("panelAbierto").toBool());
        QVERIFY(!panel->property("visible").toBool());
    }

    void tecladoSaltaYControlaVolumenYSilencio() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();

        QTest::keyClick(&e.ventana, Qt::Key_Right);
        QCOMPARE(e.reproductor->position(), qint64(52500));
        QTest::keyClick(&e.ventana, Qt::Key_Right, Qt::ShiftModifier);
        QCOMPARE(e.reproductor->position(), qint64(82500));
        QTest::keyClick(&e.ventana, Qt::Key_Left);
        QCOMPARE(e.reproductor->position(), qint64(72500));
        QTest::keyClick(&e.ventana, Qt::Key_Left, Qt::ShiftModifier);
        QCOMPARE(e.reproductor->position(), qint64(42500));
        e.reproductor->setPosition(5000);
        QTest::keyClick(&e.ventana, Qt::Key_Left);
        QCOMPARE(e.reproductor->position(), qint64(0));

        QVERIFY(qAbs(e.audio->volume() - 0.9) < 0.0001);
        QTest::keyClick(&e.ventana, Qt::Key_M);
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("silenciado").toBool());
        QCOMPARE(e.audio->volume(), 0.0);
        QTest::keyClick(&e.ventana, Qt::Key_M);
        QCoreApplication::processEvents();
        QVERIFY(!e.raiz->property("silenciado").toBool());
        QVERIFY(qAbs(e.audio->volume() - 0.9) < 0.0001);
        QTest::keyClick(&e.ventana, Qt::Key_Up);
        QCoreApplication::processEvents();
        QVERIFY(qAbs(e.audio->volume() - 0.95) < 0.0001);
        QTest::keyClick(&e.ventana, Qt::Key_Down);
        QTest::keyClick(&e.ventana, Qt::Key_Down);
        QCoreApplication::processEvents();
        QVERIFY(qAbs(e.audio->volume() - 0.85) < 0.0001);
    }

    void escapeRespetaPrioridadYAlSalirGuardaYDetiene() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();
        QSignalSpy volver(e.raiz.data(), SIGNAL(volver()));

        // 1) Panel abierto: Escape sólo cierra el panel.
        QVERIFY(e.raiz->setProperty("panelAbierto", true));
        QCoreApplication::processEvents();
        QTest::keyClick(&e.ventana, Qt::Key_Escape);
        QCoreApplication::processEvents();
        QVERIFY(!e.raiz->property("panelAbierto").toBool());
        QCOMPARE(volver.count(), 0);
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));

        // 2) Pantalla completa: Escape sale de pantalla completa pero sigue en el reproductor.
        QTest::keyClick(&e.ventana, Qt::Key_F);
        QCoreApplication::processEvents();
        const bool offscreenSoportaPantallaCompleta = e.raiz->property("pantallaCompleta").toBool();
        QVERIFY2(offscreenSoportaPantallaCompleta, "offscreen no soporta pantalla completa");
        if (offscreenSoportaPantallaCompleta) {
            QVERIFY(e.ventana.visibility() == QWindow::FullScreen);
            QTest::keyClick(&e.ventana, Qt::Key_Escape);
            QCoreApplication::processEvents();
            QVERIFY(!e.raiz->property("pantallaCompleta").toBool());
            QCOMPARE(volver.count(), 0);
            QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));

            // Con panel y pantalla completa a la vez: primero panel, luego pantalla completa.
            QTest::keyClick(&e.ventana, Qt::Key_F);
            QCoreApplication::processEvents();
            QVERIFY(e.raiz->setProperty("panelAbierto", true));
            QCoreApplication::processEvents();
            QTest::keyClick(&e.ventana, Qt::Key_Escape);
            QCoreApplication::processEvents();
            QVERIFY(!e.raiz->property("panelAbierto").toBool());
            QVERIFY(e.raiz->property("pantallaCompleta").toBool());
            QCOMPARE(volver.count(), 0);
            QTest::keyClick(&e.ventana, Qt::Key_Escape);
            QCoreApplication::processEvents();
            QVERIFY(!e.raiz->property("pantallaCompleta").toBool());
            QCOMPARE(volver.count(), 0);
        }

        // 3) Sin panel ni pantalla completa: Escape sale como «Volver»: guarda
        // la posición real una sola vez, deja el audio detenido y vuelve.
        QTest::keyClick(&e.ventana, Qt::Key_Escape);
        QCoreApplication::processEvents();
        QCOMPARE(volver.count(), 1);
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::StoppedState));
        QCOMPARE(e.raiz->property("watchId").toDouble(), 0.0);
        QCOMPARE(e.raiz->property("sesionIniciada").toBool(), false);
        QCOMPARE(e.api.llamadas.size(), 1);
        QCOMPARE(e.api.llamadas.first().id, qint64(7));
        QCOMPARE(e.api.llamadas.first().posicion, 42.5);
        QCOMPARE(e.api.llamadas.first().duracion, 1440.0);
    }

    void controlesSeOcultanSinMovimientoYVuelvenConTeclado() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();
        QTimer avance;
        avance.setInterval(100);
        QObject::connect(&avance, &QTimer::timeout, [&e]() {
            e.reproductor->setPosition(e.reproductor->position() + 100);
        });
        avance.start();
        QVERIFY(QMetaObject::invokeMethod(e.raiz.data(), "mostrarControlesTemporal"));
        QTest::qWait(1400);
        QVERIFY2(e.raiz->property("controlesVisibles").toBool(),
                 "los controles se ocultaron antes de los 3 s");

        QObject *barra = hijo(e.raiz.data(), QStringLiteral("barraControles"));
        QObject *superior = hijo(e.raiz.data(), QStringLiteral("barraSuperior"));
        QVERIFY(barra != nullptr && superior != nullptr);

        // A los 3 s se apaga la señal de visibilidad, pero las barras siguen
        // pintadas mientras dura el fundido, no desaparecen de golpe.
        QTRY_VERIFY_WITH_TIMEOUT(!e.raiz->property("controlesVisibles").toBool(), 2200);
        const QString diagnostico =
            QStringLiteral("visibles=%1 siempre=%2 cargando=%3 buffer=%4 atasco=%5 panel=%6 fin=%7 error=%8 estado=%9")
                .arg(e.raiz->property("controlesVisibles").toBool())
                .arg(e.raiz->property("controlesSiempre").toBool())
                .arg(e.raiz->property("cargandoEpisodio").toBool())
                .arg(e.raiz->property("enBuffer").toBool())
                .arg(e.raiz->property("atasco").toBool())
                .arg(e.raiz->property("panelAbierto").toBool())
                .arg(e.raiz->property("finDeEpisodio").toBool())
                .arg(e.raiz->property("errorRepro").toString())
                .arg(e.reproductor->playbackState());
        QVERIFY2(barra->property("visible").toBool(),
                 qPrintable(QStringLiteral("la barra inferior desapareció de golpe, sin fundido: ") + diagnostico));
        QVERIFY2(barra->property("opacity").toReal() < 1.0
                     || QTest::qWaitFor([barra]() {
                            return barra->property("opacity").toReal() < 1.0;
                        }, 250),
                 "la opacidad de la barra no comenzó a bajar");
        QTRY_VERIFY_WITH_TIMEOUT(!barra->property("visible").toBool(), 700);
        QVERIFY2(!superior->property("visible").toBool(),
                 "la barra superior sigue visible mientras reproduce sin mover el ratón");

        // Mover el ratón sobre el vídeo las vuelve a mostrar con fundido de entrada.
        moverRaton(e.ventana, QPointF(480, 270), QPointF(0, 0));
        QVERIFY(e.raiz->property("controlesVisibles").toBool());
        QTRY_VERIFY_WITH_TIMEOUT(barra->property("visible").toBool(), 500);
        QTRY_VERIFY_WITH_TIMEOUT(superior->property("visible").toBool(), 500);
        QTRY_VERIFY_WITH_TIMEOUT(barra->property("opacity").toReal() > 0.99, 700);
        QTRY_VERIFY_WITH_TIMEOUT(superior->property("opacity").toReal() > 0.99, 700);

        // Otra vez quieto 3 s: se ocultan igual aunque el cursor esté encima.
        QTest::qWait(3400);
        QVERIFY2(!e.raiz->property("controlesVisibles").toBool(),
                 "los controles no se volvieron a ocultar con el cursor quieto");
        QVERIFY(!barra->property("visible").toBool());
        QVERIFY(!superior->property("visible").toBool());

        // Una tecla (salto) los vuelve a mostrar.
        QTest::keyClick(&e.ventana, Qt::Key_Right);
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("controlesVisibles").toBool());
        QTRY_VERIFY_WITH_TIMEOUT(barra->property("visible").toBool(), 500);
        QTRY_VERIFY_WITH_TIMEOUT(barra->property("opacity").toReal() > 0.99, 700);

        // En pantalla completa también se ocultan; el ratón encima de la zona
        // de controles los rescata.
        QTest::keyClick(&e.ventana, Qt::Key_F);
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("pantallaCompleta").toBool());
        QTest::qWait(3400);
        QVERIFY2(!e.raiz->property("controlesVisibles").toBool(),
                 "en pantalla completa no se ocultaron los controles");
        QVERIFY(!barra->property("visible").toBool());
        QVERIFY(!superior->property("visible").toBool());
        moverRaton(e.ventana, QPointF(700, 500), QPointF(480, 270));
        QVERIFY(e.raiz->property("controlesVisibles").toBool());
        QTRY_VERIFY_WITH_TIMEOUT(barra->property("visible").toBool(), 500);
        QTRY_VERIFY_WITH_TIMEOUT(superior->property("visible").toBool(), 500);
        avance.stop();
    }

    void enPausaSeOcultanSimboloEInterfazConFundido() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();
        QObject *indicador = hijo(e.raiz.data(), QStringLiteral("indicadorPausa"));
        QObject *barra = hijo(e.raiz.data(), QStringLiteral("barraControles"));
        QObject *superior = hijo(e.raiz.data(), QStringLiteral("barraSuperior"));
        QVERIFY(indicador != nullptr && barra != nullptr && superior != nullptr);

        QTest::mouseClick(&e.ventana, Qt::LeftButton, Qt::NoModifier, QPoint(480, 270));
        QTest::qWait(300);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PausedState));
        QTRY_VERIFY_WITH_TIMEOUT(indicador->property("visible").toBool(), 500);
        QVERIFY(barra->property("visible").toBool());
        QVERIFY(superior->property("visible").toBool());
        QVERIFY2(!hayTextoVisible(e.raiz.data(), QStringLiteral("Pausa")),
                 "la palabra «Pausa» no debe mostrarse sobre el vídeo");

        // A los 2 s de pausa la interfaz sigue a la vista; a los 3 s empieza a
        // fundirse el conjunto (símbolo, barra inferior y barra superior).
        QTest::qWait(1700);
        QVERIFY(e.raiz->property("controlesVisibles").toBool());
        QVERIFY(indicador->property("visible").toBool());
        QTRY_VERIFY_WITH_TIMEOUT(!e.raiz->property("controlesVisibles").toBool(), 1600);
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PausedState));
        QVERIFY2(indicador->property("visible").toBool(),
                 "el símbolo de pausa desapareció de golpe, sin fundido");
        QTRY_VERIFY_WITH_TIMEOUT(!indicador->property("visible").toBool(), 700);
        QTRY_VERIFY_WITH_TIMEOUT(!barra->property("visible").toBool(), 700);
        QVERIFY(!superior->property("visible").toBool());

        // Con el ratón quieto no reaparece nada.
        QTest::qWait(600);
        QVERIFY(!e.raiz->property("controlesVisibles").toBool());
        QVERIFY(!indicador->property("visible").toBool());
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PausedState));

        // Mover el ratón sobre el vídeo muestra otra vez símbolo e interfaz.
        moverRaton(e.ventana, QPointF(640, 360), QPointF(120, 120));
        QTRY_VERIFY_WITH_TIMEOUT(e.raiz->property("controlesVisibles").toBool(), 400);
        QTRY_VERIFY_WITH_TIMEOUT(indicador->property("visible").toBool(), 500);
        QTRY_VERIFY_WITH_TIMEOUT(barra->property("visible").toBool(), 500);
        QTRY_VERIFY_WITH_TIMEOUT(superior->property("visible").toBool(), 500);
        QVERIFY(!hayTextoVisible(e.raiz.data(), QStringLiteral("Pausa")));

        // Y vuelven a ocultarse a los 3 s si el ratón no se mueve.
        QTRY_VERIFY_WITH_TIMEOUT(!e.raiz->property("controlesVisibles").toBool(), 3700);
        QTRY_VERIFY_WITH_TIMEOUT(!indicador->property("visible").toBool(), 700);
        QTRY_VERIFY_WITH_TIMEOUT(!barra->property("visible").toBool(), 700);
        QVERIFY(!superior->property("visible").toBool());

        // Un clic sobre el vídeo reanuda aunque la interfaz esté oculta.
        QTest::mouseClick(&e.ventana, Qt::LeftButton, Qt::NoModifier, QPoint(480, 270));
        QTest::qWait(300);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));
        QTRY_VERIFY_WITH_TIMEOUT(!indicador->property("visible").toBool(), 700);
    }

    void campoDeTextoConservaEspacio() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();

        QQmlComponent componente(&e.motor);
        componente.setData("import QtQuick\nTextInput { width: 120; height: 30 }", QUrl());
        QVERIFY2(!componente.isError(), qPrintable(componente.errorString()));
        QScopedPointer<QObject> campo(componente.create());
        auto *itemCampo = qobject_cast<QQuickItem *>(campo.data());
        QVERIFY(itemCampo != nullptr);
        itemCampo->setParentItem(e.ventana.contentItem());
        itemCampo->forceActiveFocus();
        QCoreApplication::processEvents();

        QTest::keyClick(&e.ventana, Qt::Key_Space);
        QCoreApplication::processEvents();
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::PlayingState));
    }

    void cargaBufferYAtascoSeVenYOfrecenSalida() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.reproductor->setPosition(0);
        e.raiz->setProperty("watchId", 7.0);
        e.raiz->setProperty("sesionIniciada", true);
        e.raiz->setProperty("titulo", QStringLiteral("Serie"));
        QVariantMap anime{{QStringLiteral("providerId"), QStringLiteral("fake")},
                          {QStringLiteral("value"), QStringLiteral("serie")}};
        QVariantMap episodio{{QStringLiteral("providerId"), QStringLiteral("fake")},
                             {QStringLiteral("value"), QStringLiteral("serie#1")}};
        e.raiz->setProperty("animeRef", anime);
        e.raiz->setProperty("episodeRef", episodio);
        QVariantList fuentes;
        fuentes.append(QVariantMap{{QStringLiteral("url"), QStringLiteral("file:///no-existe.mp4")},
                                   {QStringLiteral("kind"), QStringLiteral("file")},
                                   {QStringLiteral("quality"), QStringLiteral("")},
                                   {QStringLiteral("subtitles"), QVariantList{}}});
        e.raiz->setProperty("fuentes", fuentes);
        QCoreApplication::processEvents();

        QVERIFY(e.raiz->property("cargandoEpisodio").toBool());
        QObject *play = hijo(e.raiz.data(), QStringLiteral("botonPlayPausa"));
        QVERIFY(play != nullptr);
        QVERIFY(!play->property("enabled").toBool());
        QVERIFY(e.raiz->findChild<QObject *>(QStringLiteral("estadoCarga")) == nullptr
                || e.raiz->findChild<QObject *>(QStringLiteral("estadoCarga"))->property("visible").toBool());

        // La posición empieza a avanzar: desaparece «Cargando episodio…» y se
        // habilita Pausa.
        e.reproductor->setPosition(1200);
        QCoreApplication::processEvents();
        QVERIFY(!e.raiz->property("cargandoEpisodio").toBool());
        QVERIFY(play->property("enabled").toBool());

        // Posición quieta en PlayingState: >2 s búfer, >4 s atasco con salidas.
        QTRY_VERIFY_WITH_TIMEOUT(e.raiz->property("enBuffer").toBool(), 3600);
        QObject *textoBuffer = e.raiz->findChild<QObject *>(QStringLiteral("estadoBuffer"));
        QVERIFY(textoBuffer != nullptr && textoBuffer->property("visible").toBool());
        QTRY_VERIFY_WITH_TIMEOUT(e.raiz->property("atasco").toBool(), 3600);
        QVERIFY(!e.raiz->property("enBuffer").toBool());
        QObject *botonReintentar = hijo(e.raiz.data(), QStringLiteral("botonReintentarAtasco"));
        QObject *botonElegir = hijo(e.raiz.data(), QStringLiteral("botonElegirFuente"));
        QVERIFY(botonReintentar != nullptr && botonReintentar->property("visible").toBool());
        QVERIFY(botonElegir != nullptr && botonElegir->property("visible").toBool());
        QVERIFY(QMetaObject::invokeMethod(botonElegir, "pulsado"));
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("panelAbierto").toBool());
        QVERIFY(QMetaObject::invokeMethod(botonReintentar, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(e.api.resoluciones, 1);
    }

    void siguienteEpisodioApareceAlTerminar() {
        EntornoReproductor e;
        QVERIFY(e.iniciar(m_rutaQml, QDir(m_temporal.path()).filePath(QStringLiteral("iconos"))));
        e.prepararSesion();
        QVariantMap siguiente{{QStringLiteral("ref"), QVariantMap{{QStringLiteral("providerId"), QStringLiteral("fake")},
                                                                    {QStringLiteral("value"), QStringLiteral("serie#2")}}},
                              {QStringLiteral("title"), QStringLiteral("Episodio 2")},
                              {QStringLiteral("number"), 2}};
        e.raiz->setProperty("siguienteEpisodio", siguiente);
        QSignalSpy espiaSiguiente(e.raiz.data(), SIGNAL(siguiente(QVariant)));
        e.reproductor->setMediaStatus(MediaPlayerFalso::EndOfMedia);
        QCoreApplication::processEvents();
        QVERIFY(e.raiz->property("finDeEpisodio").toBool());
        QObject *boton = hijo(e.raiz.data(), QStringLiteral("botonSiguienteEpisodio"));
        QVERIFY(boton != nullptr && boton->property("visible").toBool());
        QVERIFY(QMetaObject::invokeMethod(boton, "pulsado"));
        QCoreApplication::processEvents();
        QCOMPARE(espiaSiguiente.count(), 1);
        QCOMPARE(e.reproductor->playbackState(), int(MediaPlayerFalso::StoppedState));
        QCOMPARE(espiaSiguiente.first().first().toMap().value(QStringLiteral("title")).toString(),
                 QStringLiteral("Episodio 2"));
    }

private:
    DirectorioTemporal m_temporal;
    DirectorioTemporal m_temporalReal;
    QString m_rutaQml;
    QString m_rutaQmlReal;
    QString m_tono;
};

QTEST_MAIN(ReproductorNativo)
#include "reproductor.moc"
