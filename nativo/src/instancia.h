#pragma once

#include <QByteArray>
#include <QHash>
#include <QLocalServer>
#include <QObject>
#include <QString>
#include <QVariantMap>

class QLocalSocket;

/**
 * Instancia única por usuario y configuración mediante un socket local.
 *
 * En Linux la primera ventana escucha en
 * `$XDG_RUNTIME_DIR/rona-nativa-<uid>-<hash>.sock`; en Windows usa un named pipe
 * local con acceso sólo para el usuario. Las siguientes le envían una línea
 * JSON con el enlace (`query`, `provider`, `ref`) y terminan sin arrancar otro
 * servidor. `RONA_SOCKET` permite aislar pruebas o ejecuciones con otra
 * configuración (en Windows se deriva de él un nombre de pipe estable).
 */
class Instancia : public QObject {
    Q_OBJECT

public:
    explicit Instancia(QObject *parent = nullptr);
    ~Instancia() override;

    QString rutaSocket() const { return m_ruta; }
    /** Intenta hablar con una instancia viva. Cierto si le entregó el mensaje. */
    bool enviar(const QVariantMap &enlace, int timeoutMs = 500);
    /** Empieza a escuchar. Sólo debe llamarse después de que `enviar` falle. */
    bool escuchar(QString *error = nullptr);

signals:
    void enlaceRecibido(const QVariantMap &enlace);

private slots:
    void alNuevaConexion();

private:
    void alLeer(QLocalSocket *socket);
    void alDesconectar(QLocalSocket *socket);

    QLocalServer m_servidor;
    bool m_escuchando = false;
    QString m_ruta;
    QHash<QLocalSocket *, QByteArray> m_buffers;
};
