#include "bandeja.h"

#include <QAction>
#include <QCoreApplication>
#include <QMenu>
#include <QSystemTrayIcon>
#include <QWindow>

Bandeja::Bandeja(bool deshabilitada, QObject *parent) : QObject(parent) {
    m_disponible = !deshabilitada && QSystemTrayIcon::isSystemTrayAvailable();
    if (!m_disponible) return;

    m_menu = new QMenu();
    m_accionAlternar = m_menu->addAction(QStringLiteral("Ocultar ventana"));
    connect(m_accionAlternar, &QAction::triggered, this, &Bandeja::alternar);
    m_menu->addSeparator();
    QAction *salirAccion = m_menu->addAction(QStringLiteral("Salir"));
    connect(salirAccion, &QAction::triggered, this, &Bandeja::salir);

    m_icono = new QSystemTrayIcon(QIcon(QStringLiteral(":/packaging/icons/icon-32.png")), this);
    m_icono->setToolTip(QStringLiteral("RoNa"));
    m_icono->setContextMenu(m_menu);
    connect(m_icono, &QSystemTrayIcon::activated, this,
            [this](QSystemTrayIcon::ActivationReason motivo) {
                if (motivo == QSystemTrayIcon::Trigger || motivo == QSystemTrayIcon::DoubleClick) {
                    mostrar();
                }
            });
    connect(m_icono, &QSystemTrayIcon::messageClicked, this, &Bandeja::mostrar);
    m_icono->show();
}

Bandeja::~Bandeja() {
    if (m_icono != nullptr) {
        m_icono->hide();
        m_icono->setContextMenu(nullptr);
    }
    delete m_menu;
    m_menu = nullptr;
}

void Bandeja::vincular(QWindow *ventana) {
    if (m_ventana == ventana) return;
    if (m_ventana != nullptr) disconnect(m_ventana, nullptr, this, nullptr);
    m_ventana = ventana;
    if (m_ventana != nullptr) {
        connect(m_ventana, &QWindow::visibleChanged, this, [this]() {
            actualizarMenu();
            emit visibilidadCambiada();
        });
    }
    actualizarMenu();
}

void Bandeja::mostrar() {
    if (m_ventana != nullptr) {
        if (m_ventana->windowState() == Qt::WindowMinimized) {
            m_ventana->setWindowState(Qt::WindowNoState);
        }
        m_ventana->show();
        m_ventana->raise();
        m_ventana->requestActivate();
    }
    actualizarMenu();
}

void Bandeja::ocultar() {
    if (m_ventana != nullptr) m_ventana->hide();
    actualizarMenu();
}

void Bandeja::alternar() {
    if (m_ventana != nullptr && m_ventana->isVisible()
        && m_ventana->windowState() != Qt::WindowMinimized) {
        ocultar();
    } else {
        mostrar();
    }
}

void Bandeja::salir() {
    // Se pide el cierre del bucle de eventos: `aboutToQuit` detiene el servidor
    // hijo. No se usa close() porque con bandeja la X oculta la ventana.
    emit salidaSolicitada();
    QCoreApplication::quit();
}

void Bandeja::avisarOculto(const QString &texto) {
    if (!m_disponible || m_avisoMostrado || texto.isEmpty()) return;
    m_avisoMostrado = true;
    emit avisoCambiado();
    if (m_icono != nullptr && QSystemTrayIcon::supportsMessages()) {
        m_icono->showMessage(QStringLiteral("RoNa"), texto, QSystemTrayIcon::Information, 5000);
    }
}

void Bandeja::actualizarMenu() {
    if (!m_disponible || m_accionAlternar == nullptr) return;
    const bool visible = m_ventana != nullptr && m_ventana->isVisible()
                         && m_ventana->windowState() != Qt::WindowMinimized;
    m_accionAlternar->setText(visible ? QStringLiteral("Ocultar ventana")
                                      : QStringLiteral("Mostrar ventana"));
}
