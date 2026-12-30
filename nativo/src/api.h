#pragma once

#include <QByteArray>
#include <QHash>
#include <QJsonObject>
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
    Q_INVOKABLE void cargarDescubrimiento();
    Q_INVOKABLE void cargarHistorial(int pagina = 1);
    Q_INVOKABLE void cargarPerfil();
    Q_INVOKABLE void cargarListas(const QString &proveedor = QString(),
                                  const QString &referencia = QString());
    Q_INVOKABLE void cargarLista(qint64 id);
    Q_INVOKABLE void crearLista(const QString &nombre);
    Q_INVOKABLE void renombrarLista(qint64 id, const QString &nombre);
    Q_INVOKABLE void eliminarLista(qint64 id);
    Q_INVOKABLE void agregarALista(qint64 id, const QVariantMap &animeRef);
    Q_INVOKABLE void quitarDeLista(qint64 id, const QString &proveedor,
                                   const QString &referencia);
    Q_INVOKABLE void buscar(const QString &texto);
    Q_INVOKABLE void cancelarBusqueda();
    Q_INVOKABLE void cargarFicha(const QString &proveedor, const QString &referencia);
    Q_INVOKABLE void cargarRelacionados(const QString &proveedor, const QString &referencia);
    Q_INVOKABLE void reproducirEpisodio(const QString &proveedor, const QString &referencia,
                                        const QString &modo,
                                        const QString &calidadPreferida = QString(),
                                        bool refrescar = false);
    /** Descarta una resolución de fuentes en curso (al salir de la ficha o de la ventana). */
    Q_INVOKABLE void cancelarReproduccion();
    Q_INVOKABLE void cargarSubtitulo(const QString &url);
    Q_INVOKABLE void cargarSaltos(const QString &proveedor, const QString &referencia,
                                  int episodio, double duracionS);
    Q_INVOKABLE void cargarAjustes();
    Q_INVOKABLE void iniciarWatch(const QVariantMap &animeRef, const QVariantMap &episodeRef,
                                  const QString &modo, double startAtS);
    Q_INVOKABLE void actualizarWatch(qint64 id, double posicionS, double duracionS);

    // Biblioteca del usuario: favoritos, «Quiero ver», vistos y episodios vistos.
    Q_INVOKABLE void cargarBiblioteca();
    Q_INVOKABLE void marcarFavorito(const QVariantMap &animeRef, bool valor);
    Q_INVOKABLE void marcarQuieroVer(const QVariantMap &animeRef, bool valor);
    Q_INVOKABLE void marcarVisto(const QVariantMap &animeRef, bool valor);
    Q_INVOKABLE void quitarDelHistorial(const QVariantMap &episodeRef);
    Q_INVOKABLE void cargarEpisodiosVistos(const QString &proveedor, const QString &referencia);

    // Descargas: lista, espacio, alta y acciones sobre una descarga existente.
    Q_INVOKABLE void cargarDescargas();
    Q_INVOKABLE void cargarEspacioDescargas();
    Q_INVOKABLE void crearDescarga(const QVariantMap &animeRef, const QVariantMap &episodeRef,
                                   const QString &modo);
    Q_INVOKABLE void pausarDescarga(qint64 id);
    Q_INVOKABLE void reanudarDescarga(qint64 id);
    Q_INVOKABLE void eliminarDescarga(qint64 id);

    // Ajustes: `PATCH /api/settings` parcial; tras un 204 se relee la respuesta real.
    Q_INVOKABLE void actualizarAjustes(const QVariantMap &cambios);

    /** Clave estable de una referencia (proveedor + valor) para las marcas y el historial. */
    static QString claveDeRef(const QVariantMap &ref);

    /**
     * Procesa eventos hasta que terminen las altas y avances de visionado en
     * curso (o se agote el plazo). Se usa al cerrar la aplicación para que la
     * última posición llegue al servidor antes de detenerlo.
     */
    bool esperarWatchPendiente(int timeoutMs = 1000);

signals:
    void feedListo(const QVariantList &items);
    void descubrimientoTopListo(const QVariantList &items);
    void descubrimientoPopularListo(const QVariantList &items);
    void descubrimientoPeliculasListo(const QVariantList &items);
    void descubrimientoFallido(const QString &mensaje);
    void historialCargado(const QVariantList &items, int pagina, bool hayMas);
    void historialCargaFallida(const QString &mensaje);
    void perfilListo(const QVariantMap &perfil);
    void perfilFallido(const QString &mensaje);
    void listasCargadas(const QVariantList &listas, const QString &proveedor,
                        const QString &referencia);
    void listaDetalleListo(const QVariantMap &lista);
    void listaCreada(const QVariantMap &lista);
    void listaRenombrada(const QVariantMap &lista);
    void listaEliminada(qint64 id);
    void listasCambiadas();
    void listaFallida(const QString &mensaje);
    void recomendacionesListas(const QVariantList &items, bool coldStart);
    void recomendacionesFallidas(const QString &mensaje);
    void tendenciasListas(const QVariantList &items);
    void continuarListo(const QVariantList &items);
    void favoritosListos(const QVariantList &items);
    void quieroVerListos(const QVariantList &items);
    void vistosListos(const QVariantList &items);
    void marcaAplicada(const QString &tipo, const QString &clave, bool valor);
    void marcaFallida(const QString &tipo, const QString &clave, bool valor,
                      const QString &mensaje);
    void historialQuitado(const QString &clave);
    void historialFallido(const QString &clave, const QString &mensaje);
    void episodiosVistosListos(const QString &clave, const QVariantList &episodios);
    void busquedaResultados(const QVariantList &items);
    void busquedaTerminada();
    void fichaLista(const QVariantMap &ficha);
    void relacionadosListos(const QString &proveedor, const QString &referencia,
                            const QVariantList &items);
    void episodiosListos(const QVariantList &episodios);
    void fuentesListas(const QVariantList &fuentes);
    void subtituloListo(const QString &url, const QVariantList &cues);
    void subtituloFallido(const QString &url, const QString &mensaje);
    void saltosListos(const QVariantList &intervalos);
    void ajustesListos(const QVariantMap &ajustes);
    void ajustesActualizados();
    void ajustesFallidos(const QString &mensaje);
    void descargasListas(const QVariantList &items);
    void espacioDescargasListo(const QVariantMap &espacio);
    void descargaCreada(qint64 id);
    void descargaFallida(const QString &mensaje);
    void descargasCambiadas();
    void descargasFallidas(const QString &mensaje);
    void watchIniciado(qint64 id);
    void error(const QString &mensaje);

private:
    QNetworkRequest peticion(const QString &ruta, bool muta = false, int timeoutMs = 15000) const;
    QNetworkRequest peticionUrl(const QUrl &destino, bool muta, int timeoutMs) const;
    QUrl url(const QString &ruta) const;
    QString urlAbsoluta(const QString &ruta) const;
    QString mensajeDeError(int status, const QByteArray &cuerpo) const;
    void procesarEventosBusqueda(bool final);
    void pedirPaginaEpisodios(const QString &base, int pagina, int generacion,
                              QVariantList acumulado);
    void pedirLista(const QString &ruta, const QString &clave,
                    void (Api::*senal)(const QVariantList &));
    void pedirMapa(const QString &ruta, void (Api::*senalOk)(const QVariantMap &),
                   void (Api::*senalError)(const QString &), int statusEsperado = 200);
    void accionLista(const QString &metodo, const QString &ruta, const QJsonObject &cuerpo,
                     void (Api::*senalOk)(const QVariantMap &), qint64 id = 0);
    void enviarMarca(const QString &tipo, const QString &ruta, const QString &claveLista,
                     void (Api::*senalLista)(const QVariantList &), const QVariantMap &animeRef,
                     bool valor);
    void accionDescarga(const QString &metodo, const QString &ruta, qint64 id);

    QNetworkAccessManager m_red;
    QString m_baseUrl;
    QString m_cookie;
    QPointer<QNetworkReply> m_busqueda;
    QPointer<QNetworkReply> m_resolucion;
    QByteArray m_bufferBusqueda;
    QByteArray m_cuerpoBusqueda;
    QHash<QString, QVariantList> m_subtitulos;
    int m_generacionResolucion = 0;
    int m_generacionSaltos = 0;
    int m_generacionFicha = 0;
    int m_watchPendientes = 0;
};
