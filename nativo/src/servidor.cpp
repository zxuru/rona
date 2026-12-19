#include "servidor.h"

#include <QCoreApplication>
#include <QDir>
#include <QFileInfo>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkRequest>
#include <QStandardPaths>
#include <QUrl>

#ifdef Q_OS_LINUX
#include <csignal>
#include <sys/prctl.h>
#include <unistd.h>
#endif

#ifdef Q_OS_WIN
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#endif

namespace {
constexpr int TIEMPO_ARRANQUE_MS = 45000;
constexpr auto PREFIJO_BOOT = "RONA_BOOT ";
}  // namespace

Servidor::Servidor(QObject *parent) : QObject(parent) {
    m_tiempo.setSingleShot(true);
    m_tiempo.setInterval(TIEMPO_ARRANQUE_MS);
    connect(&m_tiempo, &QTimer::timeout, this, &Servidor::alTiempoAgotado);
    connect(&m_proceso, &QProcess::readyReadStandardOutput, this, &Servidor::alLeerSalida);
    connect(&m_proceso, &QProcess::readyReadStandardError, this, &Servidor::alLeerErrores);
    connect(&m_proceso, &QProcess::finished, this, &Servidor::alTerminar);

#ifdef Q_OS_LINUX
    // Si la aplicación muere sin pasar por aboutToQuit (SIGKILL, fallo o SIGTERM),
    // el núcleo manda SIGTERM al hijo. En Windows queda pendiente el Job Object.
    const qint64 padre = QCoreApplication::applicationPid();
    m_proceso.setChildProcessModifier([padre]() {
        ::prctl(PR_SET_PDEATHSIG, SIGTERM);
        if (::getppid() != static_cast<pid_t>(padre)) ::_exit(1);
    });
#endif

#ifdef Q_OS_WIN
    // El servidor empaquetado es un .exe de consola: sin esta bandera Windows le
    // abriría una ventana negra al usuario. Los pipes siguen funcionando.
    m_proceso.setCreateProcessArgumentsModifier([](QProcess::CreateProcessArguments *argumentos) {
        argumentos->flags |= CREATE_NO_WINDOW;
    });
#endif
}

Servidor::~Servidor() {
    detener();
}

#ifdef Q_OS_WIN
void Servidor::asignarJobObject() {
    liberarJobObject();
    HANDLE trabajo = ::CreateJobObjectW(nullptr, nullptr);
    if (trabajo == nullptr) return;

    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limites {};
    limites.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    if (::SetInformationJobObject(trabajo, JobObjectExtendedLimitInformation, &limites,
                                  sizeof(limites))
        == 0) {
        ::CloseHandle(trabajo);
        return;
    }

    HANDLE proceso = ::OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, FALSE,
                                   static_cast<DWORD>(m_proceso.processId()));
    if (proceso == nullptr) {
        ::CloseHandle(trabajo);
        return;
    }
    if (::AssignProcessToJobObject(trabajo, proceso) == 0) {
        qWarning("No se pudo asociar el servidor al Job Object de RoNa (error %lu)",
                 static_cast<unsigned long>(::GetLastError()));
        ::CloseHandle(proceso);
        ::CloseHandle(trabajo);
        return;
    }
    ::CloseHandle(proceso);
    m_trabajo = trabajo;
}

void Servidor::liberarJobObject() {
    if (m_trabajo == nullptr) return;
    ::CloseHandle(static_cast<HANDLE>(m_trabajo));
    m_trabajo = nullptr;
}
#endif

void Servidor::cambiarEstado(const QString &nuevo, const QString &mensaje) {
    m_estado = nuevo;
    m_error = mensaje;
    emit estadoCambiado();
}

QString Servidor::raizProyecto() const {
    auto valida = [](const QString &ruta) {
        return !ruta.isEmpty() && QFileInfo::exists(ruta + QStringLiteral("/packages/cli/src/index.ts"));
    };

    const QString porEntorno = qEnvironmentVariable("RONA_RAIZ");
    if (valida(porEntorno)) return QDir::cleanPath(porEntorno);

#ifdef RONA_RAIZ
    const QString compilada = QString::fromUtf8(RONA_RAIZ);
    if (valida(compilada)) return QDir::cleanPath(compilada);
#endif

    QDir dir(QCoreApplication::applicationDirPath());
    for (int nivel = 0; nivel < 8; nivel++) {
        if (valida(dir.absolutePath())) return dir.absolutePath();
        if (!dir.cdUp()) break;
    }

    return {};
}

QString Servidor::servidorEmpaquetado() const {
    auto valido = [](const QString &ruta) {
        const QFileInfo info(ruta);
        return !ruta.isEmpty() && info.isFile() && info.isExecutable();
    };

    const QString porEntorno = qEnvironmentVariable("RONA_SERVIDOR").trimmed();
    if (valido(porEntorno)) return QDir::cleanPath(porEntorno);

    const QString dir = QCoreApplication::applicationDirPath();
#ifdef Q_OS_WIN
    const QString nombre = QStringLiteral("rona-servidor.exe");
#else
    const QString nombre = QStringLiteral("rona-servidor");
#endif
    const QStringList candidatos = {
        dir + QLatin1Char('/') + nombre,
        dir + QStringLiteral("/../lib/rona/") + nombre,
        dir + QStringLiteral("/../libexec/rona/") + nombre,
    };
    for (const QString &candidato : candidatos) {
        if (valido(candidato)) return QDir::cleanPath(candidato);
    }
    return {};
}

void Servidor::iniciar(const QString &urlExterna) {
    if (m_estado == QLatin1String("listo") || m_estado == QLatin1String("iniciando")) return;

    detener();
    m_detenido = false;
    m_error.clear();
    m_canjeIniciado = false;
    m_salidaPendiente.clear();
    m_errores.clear();
    m_baseUrl.clear();
    m_cookie.clear();

    const QString porEntorno = qEnvironmentVariable("RONA_NATIVA_URL");
    const QString url = !urlExterna.isEmpty() ? urlExterna : porEntorno;

    cambiarEstado(QStringLiteral("iniciando"));

    if (!url.isEmpty()) {
        m_tiempo.start();
        canjearUrl(url);
        return;
    }

    const QString raiz = raizProyecto();
    if (raiz.isEmpty()) {
        fallar(QStringLiteral("No encuentro el servidor de RoNa. Define RONA_RAIZ o ejecuta desde el repositorio."));
        return;
    }

    // Servidor empaquetado junto al binario (AppImage/instalación): no necesita
    // Bun ni el árbol de fuentes.
    const QString empaquetado = servidorEmpaquetado();
    if (!empaquetado.isEmpty()) {
        m_proceso.setProgram(empaquetado);
        m_proceso.setArguments({QStringLiteral("--no-open")});
        m_proceso.setWorkingDirectory(QFileInfo(empaquetado).absolutePath());
    } else {
        QString bun = QStandardPaths::findExecutable(QStringLiteral("bun"));
#ifdef Q_OS_WIN
        if (bun.isEmpty()) bun = QStandardPaths::findExecutable(QStringLiteral("bun.exe"));
#endif
        if (bun.isEmpty()) {
            fallar(QStringLiteral("No encuentro `bun` en el PATH ni el servidor empaquetado. "
                                  "Instala Bun o usa el paquete de RoNa."));
            return;
        }

        m_proceso.setProgram(bun);
        m_proceso.setArguments({QStringLiteral("run"), raiz + QStringLiteral("/packages/cli/src/index.ts"),
                                QStringLiteral("--no-open")});
        m_proceso.setWorkingDirectory(raiz);
    }
    m_proceso.setProcessChannelMode(QProcess::SeparateChannels);

    m_tiempo.start();
    m_proceso.start();

    if (!m_proceso.waitForStarted(3000)) {
        fallar(QStringLiteral("No se pudo lanzar el servidor local: %1").arg(m_proceso.errorString()));
        return;
    }
#ifdef Q_OS_WIN
    // Si RoNa muere de golpe (Administrador de tareas, fallo, cierre de sesión),
    // cerrar el Job Object mata al servidor y a cualquier nieto que haya lanzado.
    asignarJobObject();
#endif
}

void Servidor::detener() {
    m_detenido = true;
    m_tiempo.stop();

    if (m_respuestaCanje) {
        QNetworkReply *respuesta = m_respuestaCanje;
        m_respuestaCanje = nullptr;
        respuesta->disconnect(this);
        respuesta->abort();
        respuesta->deleteLater();
    }

    if (m_proceso.state() == QProcess::NotRunning) {
#ifdef Q_OS_WIN
        liberarJobObject();
#endif
        return;
    }

    if (m_proceso.state() == QProcess::Running) {
        // El CLI escucha `shutdown` por la entrada estándar para cerrar ordenado,
        // también en Windows, donde no hay SIGTERM de verdad.
        m_proceso.write("shutdown\n");
        m_proceso.closeWriteChannel();
        if (m_proceso.waitForFinished(4000)) {
#ifdef Q_OS_WIN
            liberarJobObject();
#endif
            return;
        }
        m_proceso.terminate();
        if (m_proceso.waitForFinished(1500)) {
#ifdef Q_OS_WIN
            liberarJobObject();
#endif
            return;
        }
    }

    m_proceso.kill();
    m_proceso.waitForFinished(1500);
#ifdef Q_OS_WIN
    liberarJobObject();
#endif
}

void Servidor::alLeerSalida() {
    m_salidaPendiente += QString::fromUtf8(m_proceso.readAllStandardOutput());

    int corte = -1;
    while ((corte = m_salidaPendiente.indexOf(QLatin1Char('\n'))) != -1) {
        QString linea = m_salidaPendiente.left(corte);
        m_salidaPendiente.remove(0, corte + 1);
        if (linea.endsWith(QLatin1Char('\r'))) linea.chop(1);

        if (!linea.startsWith(QLatin1String(PREFIJO_BOOT))) continue;
        if (m_canjeIniciado) continue;

        const QByteArray json = linea.mid(static_cast<int>(qstrlen(PREFIJO_BOOT))).toUtf8();
        const QJsonDocument documento = QJsonDocument::fromJson(json);
        const QString url = documento.object().value(QStringLiteral("url")).toString();
        if (url.isEmpty()) continue;

        m_canjeIniciado = true;
        canjearUrl(url);
    }
}

void Servidor::alLeerErrores() {
    m_errores += QString::fromUtf8(m_proceso.readAllStandardError());
    if (m_errores.size() > 4000) m_errores = m_errores.right(2000);
}

void Servidor::alTerminar(int codigo, QProcess::ExitStatus estado) {
    if (m_detenido) return;

    const QString detalle = m_errores.trimmed().split(QLatin1Char('\n')).last().trimmed();
    if (m_estado == QLatin1String("listo")) {
        fallar(detalle.isEmpty()
                   ? QStringLiteral("El servidor local se cerró inesperadamente (código %1).")
                         .arg(codigo)
                   : QStringLiteral("El servidor local se cerró inesperadamente: %1").arg(detalle));
        return;
    }

    fallar(detalle.isEmpty()
               ? QStringLiteral("El servidor se cerró antes de arrancar (código %1).").arg(codigo)
               : QStringLiteral("El servidor se cerró antes de arrancar: %1").arg(detalle));
    Q_UNUSED(estado);
}

void Servidor::alTiempoAgotado() {
    if (m_estado == QLatin1String("listo") || m_detenido) return;
    fallar(QStringLiteral("El servidor tardó demasiado en arrancar."));
}

void Servidor::fallar(const QString &mensaje) {
    if (m_estado == QLatin1String("error")) return;
    m_tiempo.stop();
    detener();
    cambiarEstado(QStringLiteral("error"), mensaje);
}

void Servidor::canjearUrl(const QString &url) {
    const QUrl destino(url);
    if (!destino.isValid() || destino.host().isEmpty()) {
        fallar(QStringLiteral("La dirección del servidor no es válida."));
        return;
    }

    QNetworkRequest peticion(destino);
    // Sin seguir la redirección: la cookie de sesión llega en el 302 del canje.
    peticion.setAttribute(QNetworkRequest::RedirectPolicyAttribute,
                          QNetworkRequest::ManualRedirectPolicy);
    peticion.setTransferTimeout(10000);

    QNetworkReply *peticionCanje = m_red.get(peticion);
    m_respuestaCanje = peticionCanje;

    connect(peticionCanje, &QNetworkReply::finished, this, [this, peticionCanje, destino]() {
        if (peticionCanje != m_respuestaCanje) {
            peticionCanje->deleteLater();
            return;
        }
        m_respuestaCanje = nullptr;

        QNetworkReply *respuesta = peticionCanje;
        const int status = respuesta->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        const QList<QNetworkReply::RawHeaderPair> cabeceras = respuesta->rawHeaderPairs();
        respuesta->deleteLater();

        if (m_detenido) return;

        QString cookie;
        for (const auto &par : cabeceras) {
            if (par.first.compare("set-cookie", Qt::CaseInsensitive) != 0) continue;
            const QString valor = QString::fromLatin1(par.second);
            const QString primera = valor.section(QLatin1Char(';'), 0, 0).trimmed();
            if (primera.startsWith(QStringLiteral("nn_session="))) {
                cookie = primera;
                break;
            }
        }

        if (cookie.isEmpty()) {
            if (status == 401) {
                fallar(QStringLiteral("El enlace de arranque ya no es válido. Reinicia la aplicación."));
            } else {
                fallar(QStringLiteral("El servidor no devolvió una sesión (HTTP %1).").arg(status));
            }
            return;
        }

        m_baseUrl = destino.scheme() + QStringLiteral("://") + destino.authority();
        m_cookie = cookie;
        m_tiempo.stop();
        cambiarEstado(QStringLiteral("listo"));
        emit listo();
    });
}
