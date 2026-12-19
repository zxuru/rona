#pragma once

// Utilidades de proceso para las pruebas nativas. Linux las resuelve con
// /proc y señales; Windows, con Toolhelp y la API de procesos.

#include <QDir>
#include <QFile>
#include <QList>
#include <QProcess>
#include <QString>
#include <QTest>
#include <QUuid>
#include <QtGlobal>

#ifdef Q_OS_WIN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <tlhelp32.h>
#else
#include <cerrno>
#include <csignal>
#include <unistd.h>
#endif

namespace PruebasProceso {

inline bool vivo(qint64 pid) {
    if (pid <= 0) return false;
#ifdef Q_OS_WIN
    HANDLE proceso = ::OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE,
                                   static_cast<DWORD>(pid));
    if (proceso == nullptr) return ::GetLastError() == ERROR_ACCESS_DENIED;
    DWORD codigo = 0;
    const bool activo = ::GetExitCodeProcess(proceso, &codigo) != 0 && codigo == STILL_ACTIVE;
    ::CloseHandle(proceso);
    return activo;
#else
    if (::kill(static_cast<pid_t>(pid), 0) == 0) return true;
    return errno != ESRCH;
#endif
}

inline QList<qint64> hijosDe(qint64 pid) {
    QList<qint64> pids;
    if (pid <= 0) return pids;
#ifdef Q_OS_WIN
    HANDLE instantanea = ::CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (instantanea == INVALID_HANDLE_VALUE) return pids;
    PROCESSENTRY32W entrada {};
    entrada.dwSize = sizeof(entrada);
    if (::Process32FirstW(instantanea, &entrada) != 0) {
        do {
            if (entrada.th32ParentProcessID == static_cast<DWORD>(pid)
                && entrada.th32ProcessID != 0) {
                pids.append(static_cast<qint64>(entrada.th32ProcessID));
            }
        } while (::Process32NextW(instantanea, &entrada) != 0);
    }
    ::CloseHandle(instantanea);
#else
    QFile archivo(QStringLiteral("/proc/%1/task/%1/children").arg(pid));
    if (!archivo.open(QIODevice::ReadOnly)) return pids;
    const QList<QByteArray> partes = archivo.readAll().simplified().split(' ');
    for (const QByteArray &parte : partes) {
        bool ok = false;
        const qint64 valor = parte.toLongLong(&ok);
        if (ok && valor > 0) pids.append(valor);
    }
#endif
    return pids;
}

inline bool terminarForzado(qint64 pid) {
    if (pid <= 0) return false;
#ifdef Q_OS_WIN
    HANDLE proceso = ::OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE,
                                   static_cast<DWORD>(pid));
    if (proceso == nullptr) return false;
    const bool terminado = ::TerminateProcess(proceso, 137) != 0;
    if (terminado) ::WaitForSingleObject(proceso, 5000);
    ::CloseHandle(proceso);
    return terminado;
#else
    return ::kill(static_cast<pid_t>(pid), SIGKILL) == 0;
#endif
}

// En Windows, Smart App Control puede bloquear durante un instante un .exe recién
// enlazado mientras lo examina. Se reintenta el arranque; si el fallo es real
// (falta una DLL, ruta mala), se agotan los intentos y la prueba falla.
inline bool iniciarConReintento(QProcess &proceso, const QString &programa,
                                const QStringList &argumentos = {}) {
#ifdef Q_OS_WIN
    for (int intento = 0; intento < 6; ++intento) {
        proceso.start(programa, argumentos);
        if (proceso.waitForStarted(2500)) return true;
        if (intento < 5) QTest::qWait(1000);
    }
    return false;
#else
    proceso.start(programa, argumentos);
    return proceso.waitForStarted(5000);
#endif
}

inline QString sufijoEjecutable() {
#ifdef Q_OS_WIN
    return QStringLiteral(".exe");
#else
    return QString();
#endif
}

// Sustituto de QTemporaryDir para las pruebas. En Windows QTemporaryDir crea
// la carpeta con una ACL explícita y en entornos con el token restringido
// (sandbox, sesión de servicio) CreateDirectory devuelve acceso denegado. Aquí
// basta con QDir::mkpath, que hereda la ACL de la carpeta temporal del usuario.
class DirectorioTemporal {
public:
    explicit DirectorioTemporal(const QString &prefijo = QStringLiteral("rona-prueba")) {
        QString base = QDir::tempPath();
#ifdef Q_OS_WIN
        // En el sandbox de escritura de Windows los procesos hijos sólo pueden
        // crear carpetas dentro del workspace; se usa .tmp del repositorio.
        QString raiz = qEnvironmentVariable("RONA_RAIZ");
        if (raiz.isEmpty()) raiz = QDir::currentPath();
        const QString tmp = QDir::toNativeSeparators(QDir(raiz).filePath(QStringLiteral(".tmp")));
        ::CreateDirectoryW(reinterpret_cast<LPCWSTR>(tmp.utf16()), nullptr);
        base = QDir(tmp).filePath(QStringLiteral("rona-pruebas"));
        ::CreateDirectoryW(reinterpret_cast<LPCWSTR>(base.utf16()), nullptr);
#endif
        for (int intento = 0; intento < 128 && !m_valido; ++intento) {
            const QString nombre = prefijo + QLatin1Char('-')
                                   + QUuid::createUuid().toString(QUuid::WithoutBraces).left(12);
            const QString ruta = QDir(base).filePath(nombre);
#ifdef Q_OS_WIN
            const QString nativa = QDir::toNativeSeparators(ruta);
            if (::CreateDirectoryW(reinterpret_cast<LPCWSTR>(nativa.utf16()), nullptr) != 0) {
                m_ruta = ruta;
                m_valido = true;
            }
#else
            if (QDir().mkdir(ruta)) {
                m_ruta = ruta;
                m_valido = true;
            }
#endif
        }
        if (!m_valido) {
            m_error = QStringLiteral("No se pudo crear una carpeta temporal en ") + base;
#ifdef Q_OS_WIN
            m_error += QStringLiteral(" (error %1)").arg(::GetLastError());
#endif
        }
    }

    ~DirectorioTemporal() {
        if (m_valido && m_autolimpiar) QDir(m_ruta).removeRecursively();
    }

    DirectorioTemporal(const DirectorioTemporal &) = delete;
    DirectorioTemporal &operator=(const DirectorioTemporal &) = delete;

    bool isValid() const { return m_valido; }
    QString path() const { return m_valido ? m_ruta : QString(); }
    QString filePath(const QString &nombre) const { return QDir(m_ruta).filePath(nombre); }
    QString errorString() const { return m_error; }
    bool autoRemove() const { return m_autolimpiar; }
    void setAutoRemove(bool activar) { m_autolimpiar = activar; }
    bool remove() {
        if (!m_valido) return false;
        return QDir(m_ruta).removeRecursively();
    }

private:
    QString m_ruta;
    QString m_error;
    bool m_valido = false;
    bool m_autolimpiar = true;
};

}  // namespace PruebasProceso

using PruebasProceso::DirectorioTemporal;
