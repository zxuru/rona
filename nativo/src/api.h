#pragma once

#include <QByteArray>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QObject>
#include <QPointer>
#include <QVariantList>
#include <QVariantMap>

/**
 * Cliente HTTP nativo contra la API local de RoNa.
 *
 * Usa la misma cookie de sesión que usaría el navegador, y la cabecera `Origin`
 * en las peticiones que mutan para pasar el guard del servidor. Las respuestas se
 * entregan a QML como listas y mapas ya convertidos desde JSON.
 */
class Api : public QObject {
    Q_OBJECT

public:
    explicit Api(QObject *parent = nullptr);

    Q_INVOKABLE void configurar(const QString &baseUrl, const QString &cookie);

    Q_INVOKABLE void cargarInicio();
    Q_INVOKABLE void buscar(const QString &texto);
    Q_INVOKABLE void cargarFicha(const QString &proveedor, const QString &referencia);
    Q_INVOKABLE void reproducirEpisodio(const QString &proveedor, const QString &referencia,
                                        const QString &modo);
    Q_INVOKABLE void cargarAjustes();
    Q_INVOKABLE void iniciarWatch(const QVariantMap &animeRef, const QVariantMap &episodeRef,
                                  const QString &modo, double startAtS);
    Q_INVOKABLE void actualizarWatch(qint64 id, double posicionS, double duracionS);

signals:
    void feedListo(const QVariantList &items);
    void tendenciasListas(const QVariantList &items);
    void continuarListo(const QVariantList &items);
    void favoritosListos(const QVariantList &items);
    void busquedaResultados(const QVariantList &items);
    void busquedaTerminada();
    void fichaLista(const QVariantMap &ficha);
    void episodiosListos(const QVariantList &episodios);
    void fuenteLista(const QVariantMap &fuente);
    void ajustesListos(const QVariantMap &ajustes);
    void watchIniciado(qint64 id);
    void error(const QString &mensaje);

private:
    QNetworkRequest peticion(const QString &ruta, bool muta = false, int timeoutMs = 15000) const;
    QUrl url(const QString &ruta) const;
    QString mensajeDeError(int status, const QByteArray &cuerpo) const;
    void procesarEventosBusqueda(bool final);

    QNetworkAccessManager m_red;
    QString m_baseUrl;
    QString m_cookie;
    QPointer<QNetworkReply> m_busqueda;
    QByteArray m_bufferBusqueda;
};
