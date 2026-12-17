// Sonda QML del reproductor: carga el Reproductor.qml real con un MediaPlayer
// simulado para comprobar el orden de guardado y parada al volver.

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QMetaObject>
#include <QObject>
#include <QPointer>
#include <QQmlComponent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QQuickItem>
#include <QQuickStyle>
#include <QTemporaryDir>
#include <QTest>
#include <QVariantList>
#include <QVariantMap>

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
    enum Estado { NoError = 0, PlayingState = 1, LoadedMedia = 7 };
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

    Q_INVOKABLE void iniciarWatch(const QVariantMap &, const QVariantMap &, const QString &, double) {}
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

private:
    QTemporaryDir m_temporal;
    QString m_rutaQml;
};

QTEST_MAIN(ReproductorNativo)
#include "reproductor.moc"
