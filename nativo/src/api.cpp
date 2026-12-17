#include "api.h"

#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QUrl>
#include <QUrlQuery>

Api::Api(QObject *parent) : QObject(parent) {}

void Api::configurar(const QString &baseUrl, const QString &cookie) {
    m_baseUrl = baseUrl;
    while (m_baseUrl.endsWith(QLatin1Char('/'))) m_baseUrl.chop(1);
    m_cookie = cookie;
}

QUrl Api::url(const QString &ruta) const {
    return QUrl(m_baseUrl + ruta);
}

QNetworkRequest Api::peticion(const QString &ruta, bool muta, int timeoutMs) const {
    QNetworkRequest req(url(ruta));
    req.setRawHeader("Cookie", m_cookie.toUtf8());
    req.setRawHeader("Accept", "application/json");
    if (muta) req.setRawHeader("Origin", m_baseUrl.toUtf8());
    if (timeoutMs > 0) req.setTransferTimeout(timeoutMs);
    return req;
}

QString Api::mensajeDeError(int status, const QByteArray &cuerpo) const {
    if (status == 401) return QStringLiteral("La sesión con el servidor ha caducado. Reinicia la aplicación.");

    QString detalle;
    const QJsonDocument doc = QJsonDocument::fromJson(cuerpo);
    if (doc.isObject()) detalle = doc.object().value(QStringLiteral("error")).toString();
    if (!detalle.isEmpty()) return detalle;

    if (status == 0) return QStringLiteral("No se pudo conectar con el servidor local.");
    return QStringLiteral("El servidor respondió con error %1.").arg(status);
}

void Api::cargarInicio() {
    auto pedir = [this](const QString &ruta, const QString &clave, void (Api::*senal)(const QVariantList &)) {
        QNetworkReply *reply = m_red.get(peticion(ruta));
        connect(reply, &QNetworkReply::finished, this, [this, reply, clave, senal]() {
            const QByteArray cuerpo = reply->readAll();
            const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            reply->deleteLater();

            if (status != 200) {
                emit error(mensajeDeError(status, cuerpo));
                return;
            }

            const QJsonDocument doc = QJsonDocument::fromJson(cuerpo);
            QVariantList lista;
            const QJsonValue valor = doc.object().value(clave);
            if (valor.isArray()) lista = valor.toArray().toVariantList();
            (this->*senal)(lista);
        });
    };

    pedir(QStringLiteral("/api/feed"), QStringLiteral("items"), &Api::feedListo);
    pedir(QStringLiteral("/api/trending"), QStringLiteral("items"), &Api::tendenciasListas);
    pedir(QStringLiteral("/api/watch/recent"), QStringLiteral("items"), &Api::continuarListo);
    pedir(QStringLiteral("/api/favorites"), QStringLiteral("favorites"), &Api::favoritosListos);
}

void Api::buscar(const QString &texto) {
    if (m_busqueda) {
        m_busqueda->disconnect();
        m_busqueda->abort();
        m_busqueda->deleteLater();
        m_busqueda = nullptr;
    }

    m_bufferBusqueda.clear();

    QUrl destino = url(QStringLiteral("/api/search"));
    QUrlQuery consulta;
    consulta.addQueryItem(QStringLiteral("q"), texto);
    destino.setQuery(consulta);

    QNetworkRequest req(destino);
    req.setRawHeader("Cookie", m_cookie.toUtf8());
    req.setRawHeader("Accept", "text/event-stream");
    req.setTransferTimeout(0);

    QPointer<QNetworkReply> reply = m_red.get(req);
    m_busqueda = reply;

    connect(reply, &QNetworkReply::readyRead, this, [this, reply]() {
        if (!reply || m_busqueda != reply) return;
        m_bufferBusqueda += reply->readAll();
        procesarEventosBusqueda(false);
    });

    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        if (!reply) return;
        if (m_busqueda != reply) {
            reply->deleteLater();
            return;
        }

        m_bufferBusqueda += reply->readAll();
        procesarEventosBusqueda(true);

        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QByteArray cuerpo = reply->readAll();
        m_busqueda = nullptr;
        reply->deleteLater();

        if (status != 200 && status != 0) emit error(mensajeDeError(status, cuerpo));
        emit busquedaTerminada();
    });
}

void Api::procesarEventosBusqueda(bool final) {
    int corte = -1;
    while ((corte = m_bufferBusqueda.indexOf('\n')) != -1) {
        QByteArray linea = m_bufferBusqueda.left(corte);
        m_bufferBusqueda.remove(0, corte + 1);
        if (linea.endsWith('\r')) linea.chop(1);
        if (!linea.startsWith("data:")) continue;

        const QByteArray datos = linea.mid(5).trimmed();
        const QJsonDocument doc = QJsonDocument::fromJson(datos);
        if (!doc.isObject()) continue;

        const QJsonObject objeto = doc.object();
        if (objeto.value(QStringLiteral("type")).toString() != QLatin1String("results")) continue;

        const QString proveedor = objeto.value(QStringLiteral("providerId")).toString();
        const QJsonArray resultados = objeto.value(QStringLiteral("results")).toArray();
        QVariantList lote;
        lote.reserve(resultados.size());
        for (const QJsonValue &valor : resultados) {
            QVariantMap item = valor.toObject().toVariantMap();
            if (!item.contains(QStringLiteral("providerId")) && !proveedor.isEmpty()) {
                item.insert(QStringLiteral("providerId"), proveedor);
            }
            lote.append(item);
        }
        if (!lote.isEmpty()) emit busquedaResultados(lote);
    }
    Q_UNUSED(final);
}

void Api::cargarFicha(const QString &proveedor, const QString &referencia) {
    const QString base = QStringLiteral("/api/anime/")
                         + QString::fromUtf8(QUrl::toPercentEncoding(proveedor)) + QLatin1Char('/')
                         + QString::fromUtf8(QUrl::toPercentEncoding(referencia));

    QNetworkReply *detalle = m_red.get(peticion(base));
    connect(detalle, &QNetworkReply::finished, this, [this, detalle]() {
        const QByteArray cuerpo = detalle->readAll();
        const int status = detalle->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        detalle->deleteLater();

        if (status != 200) {
            emit error(mensajeDeError(status, cuerpo));
            return;
        }
        emit fichaLista(QJsonDocument::fromJson(cuerpo).object().toVariantMap());
    });

    QNetworkReply *episodios = m_red.get(peticion(base + QStringLiteral("/episodes")));
    connect(episodios, &QNetworkReply::finished, this, [this, episodios]() {
        const QByteArray cuerpo = episodios->readAll();
        const int status = episodios->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        episodios->deleteLater();

        if (status != 200) {
            emit error(mensajeDeError(status, cuerpo));
            return;
        }
        const QJsonObject objeto = QJsonDocument::fromJson(cuerpo).object();
        emit episodiosListos(objeto.value(QStringLiteral("episodes")).toArray().toVariantList());
    });
}

void Api::reproducirEpisodio(const QString &proveedor, const QString &referencia, const QString &modo) {
    QJsonObject episodeRef;
    episodeRef.insert(QStringLiteral("providerId"), proveedor);
    episodeRef.insert(QStringLiteral("value"), referencia);

    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("episodeRef"), episodeRef);
    cuerpo.insert(QStringLiteral("mode"), modo);

    QNetworkRequest req = peticion(QStringLiteral("/api/stream/resolve"), true, 30000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));

    QNetworkReply *reply = m_red.post(req, QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray respuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 200) {
            emit error(mensajeDeError(status, respuesta));
            return;
        }

        const QJsonArray fuentes = QJsonDocument::fromJson(respuesta).object().value(QStringLiteral("sources")).toArray();
        if (fuentes.isEmpty()) {
            emit error(QStringLiteral("No hay fuentes disponibles para este episodio."));
            return;
        }

        QVariantMap fuente = fuentes.first().toObject().toVariantMap();
        QString enlace = fuente.value(QStringLiteral("url")).toString();
        if (enlace.startsWith(QLatin1Char('/'))) enlace.prepend(m_baseUrl);
        // FFmpeg exige extensión en los segmentos HLS; el proxy las añade sólo
        // cuando la playlist se pide con `nativo=1`.
        if (fuente.value(QStringLiteral("kind")).toString() == QLatin1String("hls")) {
            enlace += (enlace.contains(QLatin1Char('?')) ? QStringLiteral("&") : QStringLiteral("?"))
                      + QStringLiteral("nativo=1");
        }
        fuente.insert(QStringLiteral("url"), enlace);
        emit fuenteLista(fuente);
    });
}

void Api::cargarAjustes() {
    QNetworkReply *reply = m_red.get(peticion(QStringLiteral("/api/settings")));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 200) {
            emit error(mensajeDeError(status, cuerpo));
            return;
        }
        emit ajustesListos(QJsonDocument::fromJson(cuerpo).object().toVariantMap());
    });
}

void Api::iniciarWatch(const QVariantMap &animeRef, const QVariantMap &episodeRef, const QString &modo,
                       double startAtS) {
    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("animeRef"), QJsonObject::fromVariantMap(animeRef));
    cuerpo.insert(QStringLiteral("episodeRef"), QJsonObject::fromVariantMap(episodeRef));
    cuerpo.insert(QStringLiteral("mode"), modo);
    if (startAtS > 0) cuerpo.insert(QStringLiteral("startAtS"), startAtS);

    QNetworkRequest req = peticion(QStringLiteral("/api/watch"), true, 10000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));

    QNetworkReply *reply = m_red.post(req, QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray respuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 201) {
            emit error(mensajeDeError(status, respuesta));
            return;
        }
        const qint64 id = static_cast<qint64>(QJsonDocument::fromJson(respuesta).object().value(QStringLiteral("id")).toDouble());
        if (id > 0) emit watchIniciado(id);
    });
}

void Api::actualizarWatch(qint64 id, double posicionS, double duracionS) {
    if (id <= 0) return;

    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("positionS"), posicionS);
    cuerpo.insert(QStringLiteral("durationS"), duracionS);

    const QString ruta = QStringLiteral("/api/watch/%1").arg(id);
    QNetworkRequest req = peticion(ruta, true, 10000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));

    QNetworkReply *reply = m_red.sendCustomRequest(req, "PATCH", QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, reply, &QNetworkReply::deleteLater);
}
