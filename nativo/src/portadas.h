#pragma once

#include <QHash>
#include <QImage>
#include <QMutex>
#include <QNetworkAccessManager>
#include <QObject>
#include <QQuickImageProvider>
#include <QString>

/**
 * Caché nativa de portadas para QML.
 *
 * `Image` no permite añadir la cookie de sesión, así que las portadas se piden
 * aquí a `/api/cover/:proveedor/:ref` y se sirven a la interfaz como
 * `image://portada/<id>`. El proveedor no sale a la red al pintar: devuelve la
 * copia en memoria si ya llegó y una imagen nula mientras tanto; la tarjeta
 * muestra su marcador de iniciales hasta que `revisionCambiada` la recarga.
 */
class Portadas : public QQuickImageProvider {
    Q_OBJECT
    Q_PROPERTY(int revision READ revision NOTIFY revisionCambiada)

public:
    explicit Portadas(QObject *parent = nullptr);

    Q_INVOKABLE void configurar(const QString &baseUrl, const QString &cookie);
    Q_INVOKABLE QString idPara(const QString &proveedor, const QString &referencia) const;
    Q_INVOKABLE void solicitar(const QString &proveedor, const QString &referencia);
    // Imágenes locales de AniList (`/api/anilist/image/...`): también necesitan
    // la cookie de sesión, así que pasan por la misma caché nativa.
    Q_INVOKABLE QString idParaRuta(const QString &ruta) const;
    Q_INVOKABLE void solicitarRuta(const QString &ruta);
    Q_INVOKABLE bool cargada(const QString &id) const;

    int revision() const { return m_revision; }
    QImage requestImage(const QString &id, QSize *size, const QSize &requestedSize) override;

signals:
    void revisionCambiada();
    void portadaLista(const QString &proveedor, const QString &referencia);
    void portadaFallida(const QString &proveedor, const QString &referencia);

private:
    enum class Estado { SinSolicitar, Solicitada, Lista, Fallida };

    struct Entrada {
        QString proveedor;
        QString referencia;
        QImage imagen;
        Estado estado = Estado::SinSolicitar;
    };

    QNetworkAccessManager m_red;
    QString m_baseUrl;
    QString m_cookie;
    int m_revision = 0;
    int m_generacion = 0;
    mutable QMutex m_mutex;
    QHash<QString, Entrada> m_entradas;
};
