#pragma once

#include <QNetworkAccessManager>
#include <QObject>
#include <QPointer>
#include <QProcess>
#include <QTimer>
#include <QUrl>

/**
 * Arranque del servidor local desde la aplicación nativa.
 *
 * El servidor sigue siendo el de `packages/cli` (Bun + SQLite). La cáscara
 * nativa lo lanza como proceso hijo, lee la línea `RONA_BOOT` que ya imprime
 * para el anfitrión Tauri y canjea el token de arranque por la cookie de sesión.
 * No hay WebView en ningún punto: el cliente HTTP es Qt Network.
 */
class Servidor : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString estado READ estado NOTIFY estadoCambiado)
    Q_PROPERTY(QString error READ error NOTIFY estadoCambiado)
    Q_PROPERTY(QString baseUrl READ baseUrl NOTIFY listo)
    Q_PROPERTY(QString cookie READ cookie NOTIFY listo)

public:
    explicit Servidor(QObject *parent = nullptr);
    ~Servidor() override;

    QString estado() const { return m_estado; }
    QString error() const { return m_error; }
    QString baseUrl() const { return m_baseUrl; }
    QString cookie() const { return m_cookie; }

    /** Si `urlExterna` no está vacía, se conecta a ese servidor ya arrancado. */
    Q_INVOKABLE void iniciar(const QString &urlExterna = QString());
    Q_INVOKABLE void detener();

signals:
    void listo();
    void estadoCambiado();

private slots:
    void alLeerSalida();
    void alLeerErrores();
    void alTerminar(int codigo, QProcess::ExitStatus estado);
    void alTiempoAgotado();

private:
    void cambiarEstado(const QString &nuevo, const QString &mensaje = QString());
    void canjearUrl(const QString &url);
    void fallar(const QString &mensaje);
    QString raizProyecto() const;
    QString servidorEmpaquetado() const;
#ifdef Q_OS_WIN
    void asignarJobObject();
    void liberarJobObject();
#endif

    QString m_estado = QStringLiteral("inactivo");
    QString m_error;
    QString m_baseUrl;
    QString m_cookie;
    QString m_salidaPendiente;
    QString m_errores;
    QProcess m_proceso;
    QNetworkAccessManager m_red;
    QPointer<QNetworkReply> m_respuestaCanje;
    QTimer m_tiempo;
    bool m_canjeIniciado = false;
    bool m_detenido = false;
#ifdef Q_OS_WIN
    void *m_trabajo = nullptr;  // HANDLE del Job Object; sin windows.h en la cabecera
#endif
};
