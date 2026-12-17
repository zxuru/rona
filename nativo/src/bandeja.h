#pragma once

#include <QIcon>
#include <QObject>
#include <QPointer>
#include <QSystemTrayIcon>
#include <QVariantMap>

class QAction;
class QMenu;
class QWindow;

/**
 * Icono de bandeja nativo con `QSystemTrayIcon`.
 *
 * Si el escritorio no ofrece bandeja (niri/Wayland sin anfitrión StatusNotifier,
 * sesiones mínimas o `--sin-bandeja`), `disponible` es falso: no se crea icono,
 * la ventana se cierra de forma normal y eso termina la aplicación y su servidor.
 * Con bandeja, cerrar la ventana la oculta; «Salir» termina de verdad.
 */
class Bandeja : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool disponible READ disponible CONSTANT)
    Q_PROPERTY(bool avisoMostrado READ avisoMostrado NOTIFY avisoCambiado)

public:
    explicit Bandeja(bool deshabilitada = false, QObject *parent = nullptr);
    ~Bandeja() override;

    bool disponible() const { return m_disponible; }
    bool avisoMostrado() const { return m_avisoMostrado; }

    /** Asocia la ventana principal; a partir de aquí se muestra y oculta. */
    void vincular(QWindow *ventana);

    Q_INVOKABLE void mostrar();
    Q_INVOKABLE void ocultar();
    Q_INVOKABLE void alternar();
    Q_INVOKABLE void salir();
    Q_INVOKABLE void actualizarMenu();
    /** Aviso de «sigue en segundo plano»: se muestra una sola vez por ejecución. */
    Q_INVOKABLE void avisarOculto(const QString &texto);

signals:
    void salidaSolicitada();
    void visibilidadCambiada();
    void avisoCambiado();

private:
    bool m_disponible = false;
    bool m_avisoMostrado = false;
    QSystemTrayIcon *m_icono = nullptr;
    QMenu *m_menu = nullptr;
    QAction *m_accionAlternar = nullptr;
    QPointer<QWindow> m_ventana;
};
