// Sonda QML del reproductor: carga el Reproductor.qml real con un MediaPlayer
// simulado para comprobar el orden de guardado y parada al volver.

#include <QDir>
#include <QDirIterator>
#include <QFile>
#include <QFileInfo>
#include <QFileInfo>
#include <QGuiApplication>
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
#include <QTemporaryDir>
#include <QTest>
#include <QTimer>
#include <QUrl>
#include <QVariantList>
#include <QVariantMap>
#include <cmath>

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
        LoadedMedia = 7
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
        if (m_playbackState == 0) return;
        m_playbackState = 0;
        emit playbackStateChanged();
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
                                        const QString &, bool) {}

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

private:
    QTemporaryDir m_temporal;
    QTemporaryDir m_temporalReal;
    QString m_rutaQml;
    QString m_rutaQmlReal;
    QString m_tono;
};

QTEST_MAIN(ReproductorNativo)
#include "reproductor.moc"
