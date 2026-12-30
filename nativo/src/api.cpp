#include "api.h"

#include "subtitulos.h"

#include <QCoreApplication>
#include <QElapsedTimer>
#include <QEventLoop>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QUrl>
#include <QUrlQuery>
#include <QThread>

Api::Api(QObject *parent) : QObject(parent) {}

void Api::configurar(const QString &baseUrl, const QString &cookie) {
    m_baseUrl = baseUrl;
    while (m_baseUrl.endsWith(QLatin1Char('/'))) m_baseUrl.chop(1);
    m_cookie = cookie;
}

QUrl Api::url(const QString &ruta) const {
    return QUrl(m_baseUrl + ruta);
}

QString Api::urlAbsoluta(const QString &ruta) const {
    if (ruta.startsWith(QLatin1Char('/'))) return m_baseUrl + ruta;
    return ruta;
}

QNetworkRequest Api::peticionUrl(const QUrl &destino, bool muta, int timeoutMs) const {
    QNetworkRequest req(destino);
    req.setRawHeader("Cookie", m_cookie.toUtf8());
    req.setRawHeader("Accept", "application/json");
    if (muta) req.setRawHeader("Origin", m_baseUrl.toUtf8());
    if (timeoutMs > 0) req.setTransferTimeout(timeoutMs);
    return req;
}

QNetworkRequest Api::peticion(const QString &ruta, bool muta, int timeoutMs) const {
    return peticionUrl(url(ruta), muta, timeoutMs);
}

QString Api::claveDeRef(const QVariantMap &ref) {
    return ref.value(QStringLiteral("providerId")).toString() + QChar(0x1f)
           + ref.value(QStringLiteral("value")).toString();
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

void Api::pedirLista(const QString &ruta, const QString &clave,
                     void (Api::*senal)(const QVariantList &)) {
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
}

void Api::pedirMapa(const QString &ruta, void (Api::*senalOk)(const QVariantMap &),
                    void (Api::*senalError)(const QString &), int statusEsperado) {
    QNetworkReply *reply = m_red.get(peticion(ruta));
    connect(reply, &QNetworkReply::finished, this,
            [this, reply, senalOk, senalError, statusEsperado]() {
                const QByteArray cuerpo = reply->readAll();
                const int status =
                    reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                reply->deleteLater();
                if (status != statusEsperado) {
                    (this->*senalError)(mensajeDeError(status, cuerpo));
                    return;
                }
                (this->*senalOk)(QJsonDocument::fromJson(cuerpo).object().toVariantMap());
            });
}

void Api::accionLista(const QString &metodo, const QString &ruta, const QJsonObject &cuerpo,
                      void (Api::*senalOk)(const QVariantMap &), qint64 id) {
    QNetworkRequest req = peticion(ruta, true, 10000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    const QByteArray datos = QJsonDocument(cuerpo).toJson(QJsonDocument::Compact);
    QNetworkReply *reply = metodo == QLatin1String("PATCH")
        ? m_red.sendCustomRequest(req, "PATCH", datos)
        : m_red.post(req, datos);
    connect(reply, &QNetworkReply::finished, this, [this, reply, senalOk, id]() {
        const QByteArray respuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        Q_UNUSED(id);
        if (status != 200 && status != 201 && status != 204) {
            const QString mensaje = mensajeDeError(status, respuesta);
            emit listaFallida(mensaje);
            emit error(mensaje);
            return;
        }
        if (senalOk != nullptr && status != 204) {
            (this->*senalOk)(QJsonDocument::fromJson(respuesta).object().toVariantMap());
        }
        emit listasCambiadas();
    });
}

void Api::cargarInicio() {
    pedirLista(QStringLiteral("/api/feed"), QStringLiteral("items"), &Api::feedListo);
    pedirLista(QStringLiteral("/api/trending"), QStringLiteral("items"), &Api::tendenciasListas);
    pedirLista(QStringLiteral("/api/watch/recent"), QStringLiteral("items"),
               &Api::continuarListo);
    pedirLista(QStringLiteral("/api/favorites"), QStringLiteral("favorites"),
               &Api::favoritosListos);
    pedirLista(QStringLiteral("/api/plan-to-watch"), QStringLiteral("items"),
               &Api::quieroVerListos);

    // Motor de recomendaciones: la fila «Recomendado para ti» y, con sus
    // etiquetas reales, la banda de géneros. Si falla, el resto de Inicio sigue.
    QNetworkReply *reply =
        m_red.get(peticion(QStringLiteral("/api/recommendations?limit=10")));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        if (status != 200) {
            emit recomendacionesFallidas(mensajeDeError(status, cuerpo));
            return;
        }
        const QJsonObject objeto = QJsonDocument::fromJson(cuerpo).object();
        emit recomendacionesListas(
            objeto.value(QStringLiteral("items")).toArray().toVariantList(),
            objeto.value(QStringLiteral("coldStart")).toBool());
    });
}

void Api::cargarDescubrimiento() {
    auto pedir = [this](const QString &ruta, void (Api::*senal)(const QVariantList &)) {
        QNetworkReply *reply = m_red.get(peticion(ruta));
        connect(reply, &QNetworkReply::finished, this, [this, reply, senal]() {
            const QByteArray cuerpo = reply->readAll();
            const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            reply->deleteLater();
            if (status != 200) {
                emit descubrimientoFallido(mensajeDeError(status, cuerpo));
                return;
            }
            const QJsonArray items =
                QJsonDocument::fromJson(cuerpo).object().value(QStringLiteral("items")).toArray();
            (this->*senal)(items.toVariantList());
        });
    };
    pedir(QStringLiteral("/api/discover/top100"), &Api::descubrimientoTopListo);
    pedir(QStringLiteral("/api/discover/trending"), &Api::descubrimientoPopularListo);
    pedir(QStringLiteral("/api/discover/movies?limit=30"), &Api::descubrimientoPeliculasListo);
}

void Api::cargarHistorial(int pagina) {
    const int objetivo = qMax(1, pagina);
    const QString ruta = QStringLiteral("/api/watch/history?page=%1").arg(objetivo);
    QNetworkReply *reply = m_red.get(peticion(ruta));
    connect(reply, &QNetworkReply::finished, this, [this, reply, objetivo]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        if (status != 200) {
            emit historialCargaFallida(mensajeDeError(status, cuerpo));
            return;
        }
        const QJsonObject objeto = QJsonDocument::fromJson(cuerpo).object();
        emit historialCargado(objeto.value(QStringLiteral("items")).toArray().toVariantList(),
                              objeto.value(QStringLiteral("page")).toInt(objetivo),
                              objeto.value(QStringLiteral("hasMore")).toBool());
    });
}

void Api::cargarPerfil() {
    pedirMapa(QStringLiteral("/api/profile"), &Api::perfilListo, &Api::perfilFallido);
}

void Api::cargarListas(const QString &proveedor, const QString &referencia) {
    QUrl destino = url(QStringLiteral("/api/lists"));
    if (!proveedor.isEmpty() && !referencia.isEmpty()) {
        QUrlQuery consulta;
        consulta.addQueryItem(QStringLiteral("providerId"), proveedor);
        consulta.addQueryItem(QStringLiteral("ref"), referencia);
        destino.setQuery(consulta);
    }
    QNetworkReply *reply = m_red.get(peticionUrl(destino, false, 15000));
    connect(reply, &QNetworkReply::finished, this,
            [this, reply, proveedor, referencia]() {
                const QByteArray cuerpo = reply->readAll();
                const int status =
                    reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                reply->deleteLater();
                if (status != 200) {
                    emit listaFallida(mensajeDeError(status, cuerpo));
                    return;
                }
                const QJsonArray listas =
                    QJsonDocument::fromJson(cuerpo).object().value(QStringLiteral("lists")).toArray();
                emit listasCargadas(listas.toVariantList(), proveedor, referencia);
            });
}

void Api::cargarLista(qint64 id) {
    if (id <= 0) return;
    pedirMapa(QStringLiteral("/api/lists/%1").arg(id), &Api::listaDetalleListo,
              &Api::listaFallida);
}

void Api::crearLista(const QString &nombre) {
    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("name"), nombre.trimmed());
    accionLista(QStringLiteral("POST"), QStringLiteral("/api/lists"), cuerpo, &Api::listaCreada);
}

void Api::renombrarLista(qint64 id, const QString &nombre) {
    if (id <= 0) return;
    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("name"), nombre.trimmed());
    accionLista(QStringLiteral("PATCH"), QStringLiteral("/api/lists/%1").arg(id), cuerpo,
                &Api::listaRenombrada, id);
}

void Api::eliminarLista(qint64 id) {
    if (id <= 0) return;
    QNetworkRequest req = peticion(QStringLiteral("/api/lists/%1").arg(id), true, 10000);
    QNetworkReply *reply = m_red.deleteResource(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, id]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        if (status != 204) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit listaFallida(mensaje);
            emit error(mensaje);
            return;
        }
        emit listaEliminada(id);
        emit listasCambiadas();
    });
}

void Api::agregarALista(qint64 id, const QVariantMap &animeRef) {
    if (id <= 0) return;
    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("ref"), QJsonObject::fromVariantMap(animeRef));
    accionLista(QStringLiteral("POST"), QStringLiteral("/api/lists/%1/items").arg(id), cuerpo,
                nullptr, id);
}

void Api::quitarDeLista(qint64 id, const QString &proveedor, const QString &referencia) {
    if (id <= 0) return;
    QUrl destino = url(QStringLiteral("/api/lists/%1/items").arg(id));
    QUrlQuery consulta;
    consulta.addQueryItem(QStringLiteral("providerId"), proveedor);
    consulta.addQueryItem(QStringLiteral("ref"), referencia);
    destino.setQuery(consulta);
    QNetworkReply *reply = m_red.deleteResource(peticionUrl(destino, true, 10000));
    connect(reply, &QNetworkReply::finished, this, [this, reply, id]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        Q_UNUSED(id);
        if (status != 204) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit listaFallida(mensaje);
            emit error(mensaje);
            return;
        }
        emit listasCambiadas();
    });
}

void Api::cargarBiblioteca() {
    pedirLista(QStringLiteral("/api/favorites"), QStringLiteral("favorites"),
               &Api::favoritosListos);
    pedirLista(QStringLiteral("/api/plan-to-watch"), QStringLiteral("items"),
               &Api::quieroVerListos);
    pedirLista(QStringLiteral("/api/watched-titles"), QStringLiteral("items"),
               &Api::vistosListos);
}

void Api::enviarMarca(const QString &tipo, const QString &ruta, const QString &claveLista,
                      void (Api::*senalLista)(const QVariantList &), const QVariantMap &animeRef,
                      bool valor) {
    const QString clave = claveDeRef(animeRef);
    const QString proveedor = animeRef.value(QStringLiteral("providerId")).toString();
    const QString referencia = animeRef.value(QStringLiteral("value")).toString();
    if (proveedor.isEmpty() || referencia.isEmpty()) {
        const QString mensaje = QStringLiteral("La referencia del título está incompleta.");
        emit marcaFallida(tipo, clave, valor, mensaje);
        emit error(mensaje);
        return;
    }

    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("ref"), QJsonObject::fromVariantMap(animeRef));
    cuerpo.insert(QStringLiteral("value"), valor);

    QNetworkRequest req = peticion(QStringLiteral("/api/") + ruta, true, 10000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    QNetworkReply *reply =
        m_red.post(req, QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this,
            [this, reply, tipo, ruta, claveLista, senalLista, clave, valor]() {
                const QByteArray respuesta = reply->readAll();
                const int status =
                    reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                reply->deleteLater();

                if (status != 204) {
                    const QString mensaje = mensajeDeError(status, respuesta);
                    emit marcaFallida(tipo, clave, valor, mensaje);
                    emit error(mensaje);
                    return;
                }

                // El estado confirmado se relee de la lista del servidor: lo que
                // se pinta en la ficha y en Inicio sale de la misma fuente.
                emit marcaAplicada(tipo, clave, valor);
                pedirLista(QStringLiteral("/api/") + ruta, claveLista, senalLista);
            });
}

void Api::marcarFavorito(const QVariantMap &animeRef, bool valor) {
    enviarMarca(QStringLiteral("favorito"), QStringLiteral("favorites"),
                QStringLiteral("favorites"), &Api::favoritosListos, animeRef, valor);
}

void Api::marcarQuieroVer(const QVariantMap &animeRef, bool valor) {
    enviarMarca(QStringLiteral("quieroVer"), QStringLiteral("plan-to-watch"),
                QStringLiteral("items"), &Api::quieroVerListos, animeRef, valor);
}

void Api::marcarVisto(const QVariantMap &animeRef, bool valor) {
    enviarMarca(QStringLiteral("visto"), QStringLiteral("watched-titles"),
                QStringLiteral("items"), &Api::vistosListos, animeRef, valor);
}

void Api::cargarEpisodiosVistos(const QString &proveedor, const QString &referencia) {
    const QString base = QStringLiteral("/api/anime/")
                         + QString::fromUtf8(QUrl::toPercentEncoding(proveedor)) + QLatin1Char('/')
                         + QString::fromUtf8(QUrl::toPercentEncoding(referencia))
                         + QStringLiteral("/watched");
    QNetworkReply *reply = m_red.get(peticion(base));
    connect(reply, &QNetworkReply::finished, this, [this, reply, proveedor, referencia]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        if (status != 200) {
            emit error(mensajeDeError(status, cuerpo));
            return;
        }
        QVariantMap ref;
        ref.insert(QStringLiteral("providerId"), proveedor);
        ref.insert(QStringLiteral("value"), referencia);
        const QJsonArray episodios =
            QJsonDocument::fromJson(cuerpo).object().value(QStringLiteral("episodes")).toArray();
        emit episodiosVistosListos(claveDeRef(ref), episodios.toVariantList());
    });
}

void Api::quitarDelHistorial(const QVariantMap &episodeRef) {
    const QString clave = claveDeRef(episodeRef);
    const QString proveedor = episodeRef.value(QStringLiteral("providerId")).toString();
    const QString referencia = episodeRef.value(QStringLiteral("value")).toString();
    if (proveedor.isEmpty() || referencia.isEmpty()) {
        const QString mensaje = QStringLiteral("La referencia del episodio está incompleta.");
        emit historialFallido(clave, mensaje);
        emit error(mensaje);
        return;
    }

    QUrl destino = url(QStringLiteral("/api/watch/episode"));
    QUrlQuery consulta;
    consulta.addQueryItem(QStringLiteral("provider"), proveedor);
    consulta.addQueryItem(QStringLiteral("episode"), referencia);
    destino.setQuery(consulta);

    QNetworkReply *reply = m_red.deleteResource(peticionUrl(destino, true, 10000));
    connect(reply, &QNetworkReply::finished, this, [this, reply, clave]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 204) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit historialFallido(clave, mensaje);
            emit error(mensaje);
            return;
        }
        emit historialQuitado(clave);
        pedirLista(QStringLiteral("/api/watch/recent"), QStringLiteral("items"),
                   &Api::continuarListo);
    });
}

void Api::cargarDescargas() {
    QNetworkReply *reply = m_red.get(peticion(QStringLiteral("/api/downloads")));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 200) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit descargasFallidas(mensaje);
            emit error(mensaje);
            return;
        }
        const QJsonArray items =
            QJsonDocument::fromJson(cuerpo).object().value(QStringLiteral("items")).toArray();
        emit descargasListas(items.toVariantList());
    });
}

void Api::cargarEspacioDescargas() {
    QNetworkReply *reply = m_red.get(peticion(QStringLiteral("/api/downloads/space")));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 200) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit descargasFallidas(mensaje);
            emit error(mensaje);
            return;
        }
        emit espacioDescargasListo(QJsonDocument::fromJson(cuerpo).object().toVariantMap());
    });
}

void Api::crearDescarga(const QVariantMap &animeRef, const QVariantMap &episodeRef,
                        const QString &modo) {
    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("providerId"),
                  animeRef.value(QStringLiteral("providerId")).toString());
    cuerpo.insert(QStringLiteral("animeRef"), QJsonObject::fromVariantMap(animeRef));
    cuerpo.insert(QStringLiteral("episodeRef"), QJsonObject::fromVariantMap(episodeRef));
    cuerpo.insert(QStringLiteral("mode"), modo.isEmpty() ? QStringLiteral("sub") : modo);

    QNetworkRequest req = peticion(QStringLiteral("/api/downloads"), true, 15000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    QNetworkReply *reply =
        m_red.post(req, QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray cuerpoRespuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 201) {
            const QString mensaje = mensajeDeError(status, cuerpoRespuesta);
            emit descargaFallida(mensaje);
            emit error(mensaje);
            return;
        }
        const qint64 id = static_cast<qint64>(
            QJsonDocument::fromJson(cuerpoRespuesta).object().value(QStringLiteral("id")).toDouble());
        if (id <= 0) {
            const QString mensaje = QStringLiteral("El servidor no devolvió el identificador de la descarga.");
            emit descargaFallida(mensaje);
            emit error(mensaje);
            return;
        }
        emit descargaCreada(id);
        emit descargasCambiadas();
    });
}

void Api::accionDescarga(const QString &metodo, const QString &ruta, qint64 id) {
    QNetworkRequest req = peticion(ruta, true, 15000);
    QNetworkReply *reply = nullptr;
    if (metodo == QLatin1String("DELETE")) {
        reply = m_red.deleteResource(req);
    } else {
        reply = m_red.post(req, QByteArray());
    }
    connect(reply, &QNetworkReply::finished, this, [this, reply, metodo, id]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 204) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit descargaFallida(mensaje);
            emit error(mensaje);
            return;
        }
        Q_UNUSED(metodo);
        Q_UNUSED(id);
        emit descargasCambiadas();
    });
}

void Api::pausarDescarga(qint64 id) {
    if (id <= 0) return;
    accionDescarga(QStringLiteral("POST"), QStringLiteral("/api/downloads/%1/pause").arg(id), id);
}

void Api::reanudarDescarga(qint64 id) {
    if (id <= 0) return;
    accionDescarga(QStringLiteral("POST"), QStringLiteral("/api/downloads/%1/resume").arg(id), id);
}

void Api::eliminarDescarga(qint64 id) {
    if (id <= 0) return;
    accionDescarga(QStringLiteral("DELETE"), QStringLiteral("/api/downloads/%1").arg(id), id);
}

void Api::cancelarBusqueda() {
    if (m_busqueda) {
        QNetworkReply *reply = m_busqueda;
        m_busqueda = nullptr;
        reply->disconnect();
        reply->abort();
        reply->deleteLater();
    }
    m_bufferBusqueda.clear();
    m_cuerpoBusqueda.clear();
}

void Api::buscar(const QString &texto) {
    cancelarBusqueda();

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
        const QByteArray datos = reply->readAll();
        m_cuerpoBusqueda += datos;
        if (reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt() == 200) {
            m_bufferBusqueda += datos;
            procesarEventosBusqueda(false);
        }
    });

    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        if (!reply) return;
        if (m_busqueda != reply) {
            reply->deleteLater();
            return;
        }

        const QByteArray resto = reply->readAll();
        m_cuerpoBusqueda += resto;
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (status == 200) {
            m_bufferBusqueda += resto;
            procesarEventosBusqueda(true);
        }

        const QByteArray cuerpo = m_cuerpoBusqueda;
        m_busqueda = nullptr;
        reply->deleteLater();

        if (status != 200) emit error(mensajeDeError(status, cuerpo));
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
    const int generacion = ++m_generacionFicha;
    const QString base = QStringLiteral("/api/anime/")
                         + QString::fromUtf8(QUrl::toPercentEncoding(proveedor)) + QLatin1Char('/')
                         + QString::fromUtf8(QUrl::toPercentEncoding(referencia));

    QNetworkReply *detalle = m_red.get(peticion(base));
    connect(detalle, &QNetworkReply::finished, this,
            [this, detalle, generacion, proveedor, referencia]() {
                const QByteArray cuerpo = detalle->readAll();
                const int status =
                    detalle->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                detalle->deleteLater();
                if (generacion != m_generacionFicha) return;

                if (status != 200) {
                    emit error(mensajeDeError(status, cuerpo));
                    return;
                }
                emit fichaLista(QJsonDocument::fromJson(cuerpo).object().toVariantMap());
                cargarRelacionados(proveedor, referencia);
            });

    pedirPaginaEpisodios(base, 1, generacion, {});
}

void Api::pedirPaginaEpisodios(const QString &base, int pagina, int generacion,
                               QVariantList acumulado) {
    const QString ruta = base + QStringLiteral("/episodes")
                         + (pagina > 1 ? QStringLiteral("?page=%1").arg(pagina) : QString());
    QNetworkReply *reply = m_red.get(peticion(ruta));
    connect(reply, &QNetworkReply::finished, this,
            [this, reply, base, pagina, generacion, acumulado]() mutable {
                const QByteArray cuerpo = reply->readAll();
                const int status =
                    reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                reply->deleteLater();
                if (generacion != m_generacionFicha) return;

                if (status != 200) {
                    emit error(mensajeDeError(status, cuerpo));
                    return;
                }

                const QJsonObject objeto = QJsonDocument::fromJson(cuerpo).object();
                const QJsonArray episodios =
                    objeto.value(QStringLiteral("episodes")).toArray();
                for (const QJsonValue &episodio : episodios) {
                    acumulado.append(episodio.toVariant());
                }
                const bool hayMas = objeto.value(QStringLiteral("hasMore")).toBool();
                if (hayMas && !episodios.isEmpty()) {
                    pedirPaginaEpisodios(base, pagina + 1, generacion, acumulado);
                    return;
                }
                emit episodiosListos(acumulado);
            });
}

void Api::reproducirEpisodio(const QString &proveedor, const QString &referencia,
                             const QString &modo, const QString &calidadPreferida,
                             bool refrescar) {
    QJsonObject episodeRef;
    episodeRef.insert(QStringLiteral("providerId"), proveedor);
    episodeRef.insert(QStringLiteral("value"), referencia);

    QJsonObject cuerpo;
    cuerpo.insert(QStringLiteral("episodeRef"), episodeRef);
    cuerpo.insert(QStringLiteral("mode"), modo);
    if (!calidadPreferida.isEmpty()) {
        cuerpo.insert(QStringLiteral("preferredQuality"), calidadPreferida);
    }
    if (refrescar) cuerpo.insert(QStringLiteral("refresh"), true);

    const int generacion = ++m_generacionResolucion;
    QNetworkRequest req = peticion(QStringLiteral("/api/stream/resolve"), true, 30000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));

    QNetworkReply *reply = m_red.post(req, QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    m_resolucion = reply;
    connect(reply, &QNetworkReply::finished, this, [this, reply, generacion]() {
        const QByteArray respuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        if (m_resolucion == reply) m_resolucion = nullptr;
        if (generacion != m_generacionResolucion) return;

        if (status != 200) {
            emit error(mensajeDeError(status, respuesta));
            return;
        }

        const QJsonArray fuentes =
            QJsonDocument::fromJson(respuesta).object().value(QStringLiteral("sources")).toArray();
        QVariantList salida;
        salida.reserve(fuentes.size());
        for (const QJsonValue &valorFuente : fuentes) {
            QVariantMap fuente = valorFuente.toObject().toVariantMap();
            QString enlace = fuente.value(QStringLiteral("url")).toString();
            if (enlace.isEmpty()) continue;
            enlace = urlAbsoluta(enlace);
            if (!enlace.startsWith(m_baseUrl + QStringLiteral("/stream/"))) continue;

            // FFmpeg exige extensión en los segmentos HLS; el proxy las añade
            // sólo cuando la playlist se pide con `nativo=1`.
            if (fuente.value(QStringLiteral("kind")).toString() == QLatin1String("hls")) {
                if (!enlace.contains(QStringLiteral("nativo=1"))) {
                    enlace += (enlace.contains(QLatin1Char('?')) ? QStringLiteral("&")
                                                                 : QStringLiteral("?"))
                              + QStringLiteral("nativo=1");
                }
            }
            fuente.insert(QStringLiteral("url"), enlace);

            QVariantList subtitulos;
            const QVariantList pistas = fuente.value(QStringLiteral("subtitles")).toList();
            for (const QVariant &valorPista : pistas) {
                QVariantMap pista = valorPista.toMap();
                const QString formato = pista.value(QStringLiteral("format")).toString();
                const QString urlPista = pista.value(QStringLiteral("url")).toString();
                // Qt reproduce el vídeo y nosotros pintamos VTT/SRT convertidos por
                // el proxy; una pista ASS no se puede dibujar aquí y no se ofrece.
                if (formato != QLatin1String("vtt") && formato != QLatin1String("srt")) continue;
                if (!urlPista.startsWith(QStringLiteral("/api/subtitles/"))) continue;
                pista.insert(QStringLiteral("url"), urlAbsoluta(urlPista));
                subtitulos.append(pista);
            }
            fuente.insert(QStringLiteral("subtitles"), subtitulos);
            salida.append(fuente);
        }

        if (salida.isEmpty()) {
            emit error(QStringLiteral("No hay fuentes disponibles para este episodio."));
            return;
        }
        emit fuentesListas(salida);
    });
}

void Api::cancelarReproduccion() {
    ++m_generacionResolucion;
    if (m_resolucion) {
        QNetworkReply *reply = m_resolucion;
        m_resolucion = nullptr;
        reply->disconnect(this);
        reply->abort();
        reply->deleteLater();
    }
}

void Api::cargarSubtitulo(const QString &url) {
    const QString destino = urlAbsoluta(url);
    const QString prefijo = m_baseUrl + QStringLiteral("/api/subtitles/");
    if (m_baseUrl.isEmpty() || !destino.startsWith(prefijo) || destino.size() == prefijo.size()) {
        emit subtituloFallido(url, QStringLiteral("la pista no pertenece al proxy de RoNa"));
        return;
    }

    if (m_subtitulos.contains(url)) {
        emit subtituloListo(url, m_subtitulos.value(url));
        return;
    }

    QNetworkRequest req(destino);
    req.setRawHeader("Cookie", m_cookie.toUtf8());
    req.setRawHeader("Accept", "text/vtt, text/plain;q=0.9, */*;q=0.1");
    req.setTransferTimeout(15000);

    QNetworkReply *reply = m_red.get(req);
    connect(reply, &QNetworkReply::finished, this, [this, reply, url]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 200) {
            emit subtituloFallido(url, mensajeDeError(status, cuerpo));
            return;
        }

        const QVariantList cues = analizarVtt(QString::fromUtf8(cuerpo));
        m_subtitulos.insert(url, cues);
        emit subtituloListo(url, cues);
    });
}

void Api::cargarSaltos(const QString &proveedor, const QString &referencia, int episodio,
                       double duracionS) {
    const int generacion = ++m_generacionSaltos;
    if (proveedor.isEmpty() || referencia.isEmpty() || episodio < 0 || duracionS <= 0) {
        emit saltosListos({});
        return;
    }

    const QString rutaEnriquecimiento =
        QStringLiteral("/api/anime/") + QString::fromUtf8(QUrl::toPercentEncoding(proveedor))
        + QLatin1Char('/') + QString::fromUtf8(QUrl::toPercentEncoding(referencia))
        + QStringLiteral("/enrichment");

    QNetworkReply *enriquecimiento = m_red.get(peticion(rutaEnriquecimiento, false, 10000));
    connect(enriquecimiento, &QNetworkReply::finished, this,
            [this, enriquecimiento, generacion, episodio, duracionS]() {
                const QByteArray cuerpo = enriquecimiento->readAll();
                const int status =
                    enriquecimiento->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                enriquecimiento->deleteLater();
                if (generacion != m_generacionSaltos) return;
                if (status != 200) {
                    emit saltosListos({});
                    return;
                }

                const QJsonValue valorEnriquecimiento =
                    QJsonDocument::fromJson(cuerpo).object().value(QStringLiteral("enrichment"));
                if (!valorEnriquecimiento.isObject()) {
                    emit saltosListos({});
                    return;
                }
                const int anilistId =
                    valorEnriquecimiento.toObject().value(QStringLiteral("anilistId")).toInt();
                const qint64 largo = qRound64(duracionS);
                if (anilistId <= 0 || largo <= 0) {
                    emit saltosListos({});
                    return;
                }

                const QString rutaSaltos = QStringLiteral("/api/skip-times/%1/%2?length=%3")
                                               .arg(anilistId)
                                               .arg(episodio)
                                               .arg(largo);
                QNetworkReply *saltos = m_red.get(peticion(rutaSaltos, false, 10000));
                connect(saltos, &QNetworkReply::finished, this,
                        [this, saltos, generacion]() {
                            const QByteArray respuestaSaltos = saltos->readAll();
                            const int estadoSaltos =
                                saltos->attribute(QNetworkRequest::HttpStatusCodeAttribute)
                                    .toInt();
                            saltos->deleteLater();
                            if (generacion != m_generacionSaltos) return;
                            if (estadoSaltos != 200) {
                                emit saltosListos({});
                                return;
                            }

                            QVariantList intervalos;
                            const QJsonArray array =
                                QJsonDocument::fromJson(respuestaSaltos).array();
                            for (const QJsonValue &valor : array) {
                                if (!valor.isObject()) continue;
                                const QJsonObject objeto = valor.toObject();
                                QVariantMap intervalo;
                                intervalo.insert(QStringLiteral("type"),
                                                 objeto.value(QStringLiteral("type")).toString());
                                intervalo.insert(QStringLiteral("start"),
                                                 objeto.value(QStringLiteral("start")).toDouble());
                                intervalo.insert(QStringLiteral("end"),
                                                 objeto.value(QStringLiteral("end")).toDouble());
                                intervalos.append(intervalo);
                            }
                            emit saltosListos(intervalos);
                        });
            });
}

void Api::cargarRelacionados(const QString &proveedor, const QString &referencia) {
    const QString ruta = QStringLiteral("/api/anime/")
                         + QString::fromUtf8(QUrl::toPercentEncoding(proveedor)) + QLatin1Char('/')
                         + QString::fromUtf8(QUrl::toPercentEncoding(referencia))
                         + QStringLiteral("/related");
    QNetworkReply *reply = m_red.get(peticion(ruta));
    connect(reply, &QNetworkReply::finished, this, [this, reply, proveedor, referencia]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();
        if (status != 200) {
            // Los relacionados son opcionales: si el servidor no los da, la
            // ficha sigue sin esa fila y sin un aviso de error encima.
            emit relacionadosListos(proveedor, referencia, {});
            return;
        }
        const QJsonArray items =
            QJsonDocument::fromJson(cuerpo).object().value(QStringLiteral("items")).toArray();
        emit relacionadosListos(proveedor, referencia, items.toVariantList());
    });
}

void Api::cargarAjustes() {
    QNetworkReply *reply = m_red.get(peticion(QStringLiteral("/api/settings")));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray cuerpo = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 200) {
            const QString mensaje = mensajeDeError(status, cuerpo);
            emit ajustesFallidos(mensaje);
            emit error(mensaje);
            return;
        }
        emit ajustesListos(QJsonDocument::fromJson(cuerpo).object().toVariantMap());
    });
}

void Api::actualizarAjustes(const QVariantMap &cambios) {
    if (cambios.isEmpty()) {
        const QString mensaje = QStringLiteral("No hay ningún ajuste que guardar.");
        emit ajustesFallidos(mensaje);
        emit error(mensaje);
        return;
    }

    // El servidor rechaza cualquier campo que no esté en su contrato: aquí no se
    // filtra ni se inventa nada, sólo se manda el parche tal cual.
    const QJsonObject cuerpo = QJsonObject::fromVariantMap(cambios);
    QNetworkRequest req = peticion(QStringLiteral("/api/settings"), true, 10000);
    req.setHeader(QNetworkRequest::ContentTypeHeader, QStringLiteral("application/json"));
    QNetworkReply *reply =
        m_red.sendCustomRequest(req, "PATCH", QJsonDocument(cuerpo).toJson(QJsonDocument::Compact));
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray respuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        if (status != 204) {
            const QString mensaje = mensajeDeError(status, respuesta);
            emit ajustesFallidos(mensaje);
            emit error(mensaje);
            return;
        }
        emit ajustesActualizados();
        // El estado que pinta la pantalla es siempre el que acaba de confirmar
        // el servidor, no una copia optimista del cliente.
        cargarAjustes();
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
    m_watchPendientes++;
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        const QByteArray respuesta = reply->readAll();
        const int status = reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        reply->deleteLater();

        m_watchPendientes = qMax(0, m_watchPendientes - 1);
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
    m_watchPendientes++;
    connect(reply, &QNetworkReply::finished, this, [this, reply]() {
        reply->deleteLater();
        m_watchPendientes = qMax(0, m_watchPendientes - 1);
    });
}

bool Api::esperarWatchPendiente(int timeoutMs) {
    if (m_watchPendientes <= 0) return true;
    QElapsedTimer reloj;
    reloj.start();
    while (m_watchPendientes > 0 && reloj.elapsed() < timeoutMs) {
        QCoreApplication::processEvents(QEventLoop::ExcludeUserInputEvents, 20);
        if (m_watchPendientes > 0) QThread::msleep(5);
    }
    return m_watchPendientes <= 0;
}
