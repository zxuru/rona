#pragma once

#include <QByteArray>
#include <QHash>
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
    Q_INVOKABLE void cancelarBusqueda();
    Q_INVOKABLE void cargarFicha(const QString &proveedor, const QString &referencia);
    Q_INVOKABLE void reproducirEpisodio(const QString &proveedor, const QString &referencia,
                                        const QString &modo,
                                        const QString &calidadPreferida = QString(),
                                        bool refrescar = false);
    Q_INVOKABLE void cargarSubtitulo(const QString &url);
    Q_INVOKABLE void cargarSaltos(const QString &proveedor, const QString &referencia,
                                  int episodio, double duracionS);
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
    void fuentesListas(const QVariantList &fuentes);
    void subtituloListo(const QString &url, const QVariantList &cues);
    void subtituloFallido(const QString &url, const QString &mensaje);
    void saltosListos(const QVariantList &intervalos);
    void ajustesListos(const QVariantMap &ajustes);
    void watchIniciado(qint64 id);
    void error(const QString &mensaje);

private:
    QNetworkRequest peticion(const QString &ruta, bool muta = false, int timeoutMs = 15000) const;
    QUrl url(const QString &ruta) const;
    QString urlAbsoluta(const QString &ruta) const;
    QString mensajeDeError(int status, const QByteArray &cuerpo) const;
    void procesarEventosBusqueda(bool final);
    void pedirPaginaEpisodios(const QString &base, int pagina, int generacion,
                              QVariantList acumulado);

    QNetworkAccessManager m_red;
    QString m_baseUrl;
    QString m_cookie;
    QPointer<QNetworkReply> m_busqueda;
    QByteArray m_bufferBusqueda;
    QByteArray m_cuerpoBusqueda;
    QHash<QString, QVariantList> m_subtitulos;
    int m_generacionResolucion = 0;
    int m_generacionSaltos = 0;
    int m_generacionFicha = 0;
};
