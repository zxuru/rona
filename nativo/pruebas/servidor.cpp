// Pruebas del ciclo de vida del servidor hijo con un `bun` simulado:
// reintento tras fallo, caída después de estar listo y muerte abrupta del padre.

#include <QCoreApplication>
#include <QDir>
#include <QElapsedTimer>
#include <QFile>
#include <QFileInfo>
#include <QHash>
#include <QHostAddress>
#include <QProcess>
#include <QProcessEnvironment>
#include <QScopedPointer>
#include <QSet>
#include <QSignalSpy>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTemporaryDir>
#include <QTest>

#ifdef Q_OS_LINUX
#include <cerrno>
#include <csignal>
#include <unistd.h>
#endif

#include "servidor.h"

namespace {

class CanjeFalso : public QObject {
    Q_OBJECT

public:
    explicit CanjeFalso(QObject *parent = nullptr) : QObject(parent) {
        connect(&m_servidor, &QTcpServer::newConnection, this, &CanjeFalso::aceptar);
    }

    bool iniciar() { return m_servidor.listen(QHostAddress::LocalHost, 0); }
    int peticiones() const { return m_peticiones; }
    void setFallos(int fallos) { m_fallos = fallos; }
    QString urlLogin() const {
        return QStringLiteral("http://127.0.0.1:%1/login?boot=prueba").arg(m_servidor.serverPort());
    }

private slots:
    void aceptar() {
        while (QTcpSocket *socket = m_servidor.nextPendingConnection()) {
            connect(socket, &QTcpSocket::readyRead, this, [this, socket]() {
                if (m_respondidas.contains(socket)) return;
                m_buffers[socket] += socket->readAll();
                if (m_buffers.value(socket).indexOf("\r\n\r\n") < 0) return;
                m_respondidas.insert(socket);
                m_peticiones++;

                if (m_fallos > 0) {
                    m_fallos--;
                    responder(socket, 401, QByteArrayLiteral("Unauthorized"), QByteArray(),
                              QByteArrayLiteral("{\"error\":\"token\"}"));
                } else {
                    responder(socket, 302, QByteArrayLiteral("Found"),
                              QByteArrayLiteral("Set-Cookie: nn_session=prueba; Path=/; HttpOnly\r\n"),
                              QByteArray());
                }
            });
            connect(socket, &QTcpSocket::disconnected, this, [this, socket]() {
                m_buffers.remove(socket);
                m_respondidas.remove(socket);
                socket->deleteLater();
            });
        }
    }

private:
    void responder(QTcpSocket *socket, int estado, const QByteArray &razon,
                   const QByteArray &cabecerasExtra, const QByteArray &cuerpo) {
        const QByteArray respuesta =
            "HTTP/1.1 " + QByteArray::number(estado) + " " + razon + "\r\n" + cabecerasExtra
            + "Content-Length: " + QByteArray::number(cuerpo.size())
            + "\r\nConnection: close\r\n\r\n" + cuerpo;
        socket->write(respuesta);
        socket->flush();
        socket->disconnectFromHost();
    }

    QTcpServer m_servidor;
    QHash<QTcpSocket *, QByteArray> m_buffers;
    QSet<QTcpSocket *> m_respondidas;
    int m_peticiones = 0;
    int m_fallos = 0;
};

class EntornoGuardado {
public:
    void fijar(const QByteArray &clave, const QByteArray &valor) {
        if (!m_previo.contains(clave)) m_previo.insert(clave, qgetenv(clave.constData()));
        qputenv(clave.constData(), valor);
    }
    ~EntornoGuardado() {
        for (auto it = m_previo.cbegin(); it != m_previo.cend(); ++it) {
            qputenv(it.key().constData(), it.value());
        }
    }

private:
    QHash<QByteArray, QByteArray> m_previo;
};

bool crearBunFalso(const QString &directorio) {
    const QString origen = QCoreApplication::applicationDirPath() + QStringLiteral("/bun-falso");
    if (!QFileInfo::exists(origen)) return false;
    const QString ruta = directorio + QStringLiteral("/bun");
    if (QFileInfo::exists(ruta)) QFile::remove(ruta);
    return QFile::link(origen, ruta) || QFile::copy(origen, ruta);
}

QList<qint64> leerPids(const QString &ruta) {
    QFile archivo(ruta);
    if (!archivo.open(QIODevice::ReadOnly)) return {};
    QList<qint64> pids;
    const QList<QByteArray> lineas = archivo.readAll().split('\n');
    for (const QByteArray &linea : lineas) {
        bool ok = false;
        const qint64 pid = linea.trimmed().toLongLong(&ok);
        if (ok && pid > 0) pids.append(pid);
    }
    return pids;
}

bool procesoVivo(qint64 pid) {
    if (pid <= 0) return false;
#ifdef Q_OS_LINUX
    if (::kill(static_cast<pid_t>(pid), 0) == 0) return true;
    return errno != ESRCH;
#else
    return false;
#endif
}

struct LimpiezaPid {
    qint64 pid = -1;
    ~LimpiezaPid() {
#ifdef Q_OS_LINUX
        if (pid > 0 && procesoVivo(pid)) ::kill(static_cast<pid_t>(pid), SIGKILL);
#endif
    }
};

bool esperarMarca(QProcess &proceso, QByteArray &acumulado, const QByteArray &marca, int ms) {
    QElapsedTimer tiempo;
    tiempo.start();
    while (!acumulado.contains(marca) && tiempo.elapsed() < ms) {
        acumulado += proceso.readAllStandardOutput();
        if (acumulado.contains(marca)) break;
        QTest::qWait(20);
    }
    return acumulado.contains(marca);
}

}  // namespace

class ServidorNativo : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QVERIFY(m_temporal.isValid());
        QVERIFY(QDir(m_temporal.path()).mkpath(QStringLiteral("bin")));
        QVERIFY(crearBunFalso(m_temporal.filePath(QStringLiteral("bin"))));
        m_pathOriginal = QString::fromUtf8(qgetenv("PATH"));
    }

    void reintentoDetieneElHijoVivoYArrancaDeNuevo() {
        CanjeFalso canje;
        QVERIFY(canje.iniciar());
        canje.setFallos(1);
        const QString logPids = m_temporal.filePath(QStringLiteral("reintento.pids"));
        QFile::remove(logPids);

        EntornoGuardado entorno;
        entorno.fijar("PATH", m_temporal.filePath(QStringLiteral("bin")).toUtf8() + ":"
                                 + m_pathOriginal.toUtf8());
        entorno.fijar("RONA_RAIZ", QByteArrayLiteral(RONA_RAIZ));
        entorno.fijar("RONA_NATIVA_URL", QByteArray());
        entorno.fijar("RONA_FAKE_PID_LOG", logPids.toUtf8());
        entorno.fijar("RONA_FAKE_BOOT_URL", canje.urlLogin().toUtf8());

        Servidor servidor;
        QSignalSpy listo(&servidor, &Servidor::listo);
        servidor.iniciar();
        QTRY_COMPARE_WITH_TIMEOUT(servidor.estado(), QStringLiteral("error"), 10000);
        QVERIFY(!servidor.error().isEmpty());
        QTRY_VERIFY_WITH_TIMEOUT(leerPids(logPids).size() == 1, 5000);
        const qint64 primerPid = leerPids(logPids).first();
        QTRY_VERIFY_WITH_TIMEOUT(!procesoVivo(primerPid), 5000);

        servidor.iniciar();
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0, 10000);
        QCOMPARE(servidor.estado(), QStringLiteral("listo"));
        QCOMPARE(canje.peticiones(), 2);
        const QList<qint64> pids = leerPids(logPids);
        QCOMPARE(pids.size(), 2);
        QVERIFY(pids.at(1) != primerPid);
        QVERIFY(procesoVivo(pids.at(1)));

        servidor.detener();
        QTRY_VERIFY_WITH_TIMEOUT(!procesoVivo(pids.at(1)), 5000);
    }

    void caidaDespuesDeListoPasaAError() {
        CanjeFalso canje;
        QVERIFY(canje.iniciar());
        const QString logPids = m_temporal.filePath(QStringLiteral("caida.pids"));
        QFile::remove(logPids);

        EntornoGuardado entorno;
        entorno.fijar("PATH", m_temporal.filePath(QStringLiteral("bin")).toUtf8() + ":"
                                 + m_pathOriginal.toUtf8());
        entorno.fijar("RONA_RAIZ", QByteArrayLiteral(RONA_RAIZ));
        entorno.fijar("RONA_NATIVA_URL", QByteArray());
        entorno.fijar("RONA_FAKE_PID_LOG", logPids.toUtf8());
        entorno.fijar("RONA_FAKE_BOOT_URL", canje.urlLogin().toUtf8());

        Servidor servidor;
        QSignalSpy listo(&servidor, &Servidor::listo);
        servidor.iniciar();
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0, 10000);
        QCOMPARE(servidor.estado(), QStringLiteral("listo"));

        QTRY_VERIFY_WITH_TIMEOUT(leerPids(logPids).size() == 1, 5000);
        const qint64 pid = leerPids(logPids).first();
        QVERIFY(procesoVivo(pid));
#ifdef Q_OS_LINUX
        QCOMPARE(::kill(static_cast<pid_t>(pid), SIGKILL), 0);
#endif
        QTRY_COMPARE_WITH_TIMEOUT(servidor.estado(), QStringLiteral("error"), 5000);
        QVERIFY(!servidor.error().isEmpty());
    }

    void muerteAbruptaDelPadreDetieneElHijo() {
        CanjeFalso canje;
        QVERIFY(canje.iniciar());
        const QString logPids = m_temporal.filePath(QStringLiteral("padre.pids"));
        QFile::remove(logPids);

        EntornoGuardado entorno;
        entorno.fijar("PATH", m_temporal.filePath(QStringLiteral("bin")).toUtf8() + ":"
                                 + m_pathOriginal.toUtf8());
        entorno.fijar("RONA_RAIZ", QByteArrayLiteral(RONA_RAIZ));
        entorno.fijar("RONA_NATIVA_URL", QByteArray());
        entorno.fijar("RONA_FAKE_PID_LOG", logPids.toUtf8());
        entorno.fijar("RONA_FAKE_BOOT_URL", canje.urlLogin().toUtf8());

        const QString ayudante =
            QCoreApplication::applicationDirPath() + QStringLiteral("/ayudante-padre");
        QVERIFY2(QFileInfo::exists(ayudante), qPrintable(ayudante));
        QProcess padre;
        QProcessEnvironment ambiente = QProcessEnvironment::systemEnvironment();
        padre.setProcessEnvironment(ambiente);
        padre.setWorkingDirectory(QStringLiteral(RONA_RAIZ));
        padre.start(ayudante);
        QVERIFY(padre.waitForStarted(5000));

        QByteArray salida;
        QVERIFY2(esperarMarca(padre, salida, QByteArrayLiteral("LISTO\n"), 10000),
                 qPrintable(QString::fromUtf8(salida) + padre.readAllStandardError()));
        QTRY_VERIFY_WITH_TIMEOUT(leerPids(logPids).size() == 1, 5000);
        const qint64 pidHijo = leerPids(logPids).first();
        LimpiezaPid limpieza;
        limpieza.pid = pidHijo;
        QVERIFY(procesoVivo(pidHijo));

        padre.kill();
        QVERIFY(padre.waitForFinished(5000));
        QTRY_VERIFY_WITH_TIMEOUT(!procesoVivo(pidHijo), 5000);
        limpieza.pid = -1;
    }

    void servidorEmpaquetadoSeLanzaSinBun() {
        CanjeFalso canje;
        QVERIFY(canje.iniciar());
        const QString logPids = m_temporal.filePath(QStringLiteral("empaquetado.pids"));
        QFile::remove(logPids);

        // Un directorio sin `bun`: si el cliente intentara usar Bun, fallaría.
        QVERIFY(QDir(m_temporal.path()).mkpath(QStringLiteral("vacio")));
        const QString empaquetado = m_temporal.filePath(QStringLiteral("bin/rona-servidor"));
        QFile::remove(empaquetado);
        QVERIFY(QFile::copy(QCoreApplication::applicationDirPath()
                                + QStringLiteral("/bun-falso"),
                            empaquetado));
        QVERIFY(QFile::setPermissions(
            empaquetado, QFileDevice::ReadOwner | QFileDevice::WriteOwner
                             | QFileDevice::ExeOwner | QFileDevice::ExeGroup
                             | QFileDevice::ExeOther | QFileDevice::ReadGroup
                             | QFileDevice::ReadOther));

        EntornoGuardado entorno;
        entorno.fijar("PATH", m_temporal.filePath(QStringLiteral("vacio")).toUtf8());
        entorno.fijar("RONA_RAIZ", QByteArrayLiteral(RONA_RAIZ));
        entorno.fijar("RONA_NATIVA_URL", QByteArray());
        entorno.fijar("RONA_SERVIDOR", empaquetado.toUtf8());
        entorno.fijar("RONA_FAKE_PID_LOG", logPids.toUtf8());
        entorno.fijar("RONA_FAKE_BOOT_URL", canje.urlLogin().toUtf8());

        Servidor servidor;
        QSignalSpy listo(&servidor, &Servidor::listo);
        servidor.iniciar();
        QTRY_VERIFY_WITH_TIMEOUT(listo.count() > 0, 10000);
        QCOMPARE(servidor.estado(), QStringLiteral("listo"));
        QVERIFY(!servidor.baseUrl().isEmpty());
        QTRY_VERIFY_WITH_TIMEOUT(leerPids(logPids).size() == 1, 5000);
        const qint64 pid = leerPids(logPids).first();
        QVERIFY(procesoVivo(pid));
        servidor.detener();
        QTRY_VERIFY_WITH_TIMEOUT(!procesoVivo(pid), 5000);
    }

private:
    QTemporaryDir m_temporal;
    QString m_pathOriginal;
};

QTEST_GUILESS_MAIN(ServidorNativo)
#include "servidor.moc"
