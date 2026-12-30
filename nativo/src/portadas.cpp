#include "portadas.h"

#include <QCryptographicHash>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QPointer>
#include <QUrl>

Portadas::Portadas(QObject *parent) : QQuickImageProvider(QQuickImageProvider::Image) {
    if (parent != nullptr) setParent(parent);
}

void Portadas::configurar(const QString &baseUrl, const QString &cookie) {
    QString base = baseUrl;
    while (base.endsWith(QLatin1Char('/'))) base.chop(1);

    if (base == m_baseUrl && cookie == m_cookie) return;

    m_baseUrl = base;
    m_cookie = cookie;
    ++m_generacion;
    {
        QMutexLocker bloqueo(&m_mutex);
        m_entradas.clear();
    }
    ++m_revision;
    emit revisionCambiada();
}

QString Portadas::idPara(const QString &proveedor, const QString &referencia) const {
    QByteArray datos = proveedor.toUtf8();
    datos.append('\0');
    datos.append(referencia.toUtf8());
    return QString::fromLatin1(
        QCryptographicHash::hash(datos, QCryptographicHash::Sha1).toHex());
}

QString Portadas::idParaRuta(const QString &ruta) const {
    QByteArray datos(1, '\0');
    datos.append(ruta.toUtf8());
    return QString::fromLatin1(
        QCryptographicHash::hash(datos, QCryptographicHash::Sha1).toHex());
}

void Portadas::solicitarRuta(const QString &ruta) {
    if (m_baseUrl.isEmpty() || !ruta.startsWith(QStringLiteral("/api/anilist/image/"))) return;

    const QString clave = idParaRuta(ruta);
    {
        QMutexLocker bloqueo(&m_mutex);
        auto it = m_entradas.find(clave);
        if (it != m_entradas.end() && it->estado != Estado::SinSolicitar) return;
        Entrada entrada;
        entrada.referencia = ruta;
        entrada.estado = Estado::Solicitada;
        m_entradas.insert(clave, entrada);
    }

    const int generacion = m_generacion;
    QNetworkRequest peticion(QUrl(m_baseUrl + ruta));
    peticion.setRawHeader("Cookie", m_cookie.toUtf8());
    peticion.setRawHeader("Accept", "image/*");
    peticion.setTransferTimeout(20000);

    QNetworkReply *respuesta = m_red.get(peticion);
    connect(respuesta, &QNetworkReply::finished, this,
            [this, respuesta, clave, generacion, ruta]() {
                const QByteArray cuerpo = respuesta->readAll();
                const int status =
                    respuesta->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                respuesta->deleteLater();
                if (generacion != m_generacion) return;

                QImage imagen;
                if (status == 200) imagen.loadFromData(cuerpo);
                if (!imagen.isNull()
                    && (imagen.width() > 640 || imagen.height() > 960)) {
                    imagen = imagen.scaled(640, 960, Qt::KeepAspectRatio,
                                           Qt::SmoothTransformation);
                }

                if (imagen.isNull()) {
                    QMutexLocker bloqueo(&m_mutex);
                    auto it = m_entradas.find(clave);
                    if (it != m_entradas.end()) it->estado = Estado::Fallida;
                    bloqueo.unlock();
                    emit portadaFallida(QString(), ruta);
                    return;
                }

                {
                    QMutexLocker bloqueo(&m_mutex);
                    auto it = m_entradas.find(clave);
                    if (it == m_entradas.end()) return;
                    it->imagen = imagen;
                    it->estado = Estado::Lista;
                }
                ++m_revision;
                emit portadaLista(QString(), ruta);
                emit revisionCambiada();
            });
}

bool Portadas::cargada(const QString &id) const {
    QMutexLocker bloqueo(&m_mutex);
    const auto it = m_entradas.constFind(id);
    return it != m_entradas.constEnd() && it->estado == Estado::Lista;
}

void Portadas::solicitar(const QString &proveedor, const QString &referencia) {
    if (m_baseUrl.isEmpty() || proveedor.isEmpty() || referencia.isEmpty()) return;

    const QString clave = idPara(proveedor, referencia);
    {
        QMutexLocker bloqueo(&m_mutex);
        auto it = m_entradas.find(clave);
        if (it != m_entradas.end() && it->estado != Estado::SinSolicitar) return;
        Entrada entrada;
        entrada.proveedor = proveedor;
        entrada.referencia = referencia;
        entrada.estado = Estado::Solicitada;
        m_entradas.insert(clave, entrada);
    }

    const int generacion = m_generacion;
    const QString ruta = QStringLiteral("/api/cover/")
                         + QString::fromUtf8(QUrl::toPercentEncoding(proveedor))
                         + QLatin1Char('/')
                         + QString::fromUtf8(QUrl::toPercentEncoding(referencia));
    QNetworkRequest peticion(QUrl(m_baseUrl + ruta));
    peticion.setRawHeader("Cookie", m_cookie.toUtf8());
    peticion.setRawHeader("Accept", "image/*");
    peticion.setTransferTimeout(20000);

    QNetworkReply *respuesta = m_red.get(peticion);
    connect(respuesta, &QNetworkReply::finished, this,
            [this, respuesta, clave, generacion, proveedor, referencia]() {
                const QByteArray cuerpo = respuesta->readAll();
                const int status =
                    respuesta->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                respuesta->deleteLater();
                if (generacion != m_generacion) return;

                QImage imagen;
                if (status == 200) imagen.loadFromData(cuerpo);
                if (!imagen.isNull() &&
                    (imagen.width() > 640 || imagen.height() > 960)) {
                    imagen = imagen.scaled(640, 960, Qt::KeepAspectRatio,
                                           Qt::SmoothTransformation);
                }

                if (imagen.isNull()) {
                    QMutexLocker bloqueo(&m_mutex);
                    auto it = m_entradas.find(clave);
                    if (it != m_entradas.end()) it->estado = Estado::Fallida;
                    bloqueo.unlock();
                    emit portadaFallida(proveedor, referencia);
                    return;
                }

                {
                    QMutexLocker bloqueo(&m_mutex);
                    auto it = m_entradas.find(clave);
                    if (it == m_entradas.end()) return;
                    it->imagen = imagen;
                    it->estado = Estado::Lista;
                }
                ++m_revision;
                emit portadaLista(proveedor, referencia);
                emit revisionCambiada();
            });
}

QImage Portadas::requestImage(const QString &id, QSize *size, const QSize &requestedSize) {
    // Por compatibilidad se acepta una consulta `?v=…` en la URL; la caché
    // indexa siempre sólo por el hash del id del proveedor.
    QString clave = id;
    const int interrogacion = clave.indexOf(QLatin1Char('?'));
    if (interrogacion >= 0) clave.truncate(interrogacion);

    QImage imagen;
    {
        QMutexLocker bloqueo(&m_mutex);
        const auto it = m_entradas.constFind(clave);
        if (it == m_entradas.constEnd() || it->estado != Estado::Lista) return QImage();
        imagen = it->imagen;
    }

    if (requestedSize.isValid() && !requestedSize.isEmpty()) {
        imagen = imagen.scaled(requestedSize, Qt::KeepAspectRatio, Qt::SmoothTransformation);
    }
    if (size != nullptr) *size = imagen.size();
    return imagen;
}
