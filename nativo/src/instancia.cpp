#include "instancia.h"

#include <QCryptographicHash>
#include <QDir>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLocalSocket>
#include <QStandardPaths>

#ifdef Q_OS_LINUX
#include <unistd.h>
#endif

namespace {

constexpr int kMaximoMensaje = 64 * 1024;

QString nombreUsuario() {
#ifdef Q_OS_LINUX
    return QString::number(static_cast<qulonglong>(::getuid()));
#else
    return qEnvironmentVariable("USERNAME", qEnvironmentVariable("USER", QStringLiteral("usuario")));
#endif
}

QString directorioConfiguracion() {
    const QString porEntorno = qEnvironmentVariable("RONA_CONFIG_DIR").trimmed();
    if (!porEntorno.isEmpty()) return QDir::cleanPath(porEntorno);
    const QString base = QStandardPaths::writableLocation(QStandardPaths::GenericConfigLocation);
    return QDir::cleanPath(base + QStringLiteral("/rona"));
}

QString rutaSocketPorDefecto() {
    const QString forzada = qEnvironmentVariable("RONA_SOCKET").trimmed();
    if (!forzada.isEmpty()) return forzada;

    QString runtime = QStandardPaths::writableLocation(QStandardPaths::RuntimeLocation);
    if (runtime.isEmpty()) runtime = QDir::tempPath();
    const QByteArray huella = QCryptographicHash::hash(directorioConfiguracion().toUtf8(),
                                                       QCryptographicHash::Sha1)
                                  .toHex()
                                  .left(8);
    return QDir(runtime).filePath(QStringLiteral("rona-nativa-%1-%2.sock")
                                      .arg(nombreUsuario(), QString::fromLatin1(huella)));
}

}  // namespace

Instancia::Instancia(QObject *parent) : QObject(parent), m_ruta(rutaSocketPorDefecto()) {}

Instancia::~Instancia() {
    m_servidor.close();
    // Sólo borra el socket quien lo creó: una segunda instancia que reenvía el
    // enlace y termina no debe quitar el de la ventana viva.
    if (m_escuchando && !m_ruta.isEmpty()) QLocalServer::removeServer(m_ruta);
    for (auto it = m_buffers.begin(); it != m_buffers.end(); ++it) {
        if (it.key() != nullptr) it.key()->deleteLater();
    }
}

bool Instancia::enviar(const QVariantMap &enlace, int timeoutMs) {
    QLocalSocket socket;
    socket.connectToServer(m_ruta);
    if (!socket.waitForConnected(timeoutMs)) return false;

    QJsonObject objeto = QJsonObject::fromVariantMap(enlace);
    if (objeto.isEmpty()) objeto.insert(QStringLiteral("show"), true);
    QByteArray linea = QJsonDocument(objeto).toJson(QJsonDocument::Compact);
    linea.append('\n');

    if (socket.write(linea) != linea.size()) return false;
    if (!socket.waitForBytesWritten(timeoutMs)) return false;
    socket.flush();
    socket.disconnectFromServer();
    if (socket.state() != QLocalSocket::UnconnectedState) socket.waitForDisconnected(timeoutMs);
    return true;
}

bool Instancia::escuchar(QString *error) {
    if (m_servidor.isListening()) return true;
    // Sólo se llama tras comprobar que no hay nadie al otro lado: el archivo que
    // quede es de un cierre abrupto y se puede retirar.
    QLocalServer::removeServer(m_ruta);
    m_servidor.setSocketOptions(QLocalServer::UserAccessOption);
    connect(&m_servidor, &QLocalServer::newConnection, this, &Instancia::alNuevaConexion);
    if (m_servidor.listen(m_ruta)) {
        m_escuchando = true;
        return true;
    }
    if (error != nullptr) error->append(m_servidor.errorString());
    return false;
}

void Instancia::alNuevaConexion() {
    while (QLocalSocket *socket = m_servidor.nextPendingConnection()) {
        m_buffers.insert(socket, QByteArray());
        connect(socket, &QLocalSocket::readyRead, this, [this, socket]() { alLeer(socket); });
        connect(socket, &QLocalSocket::disconnected, this, [this, socket]() { alDesconectar(socket); });
        if (socket->bytesAvailable() > 0) alLeer(socket);
    }
}

void Instancia::alLeer(QLocalSocket *socket) {
    if (socket == nullptr || !m_buffers.contains(socket)) return;
    QByteArray &buffer = m_buffers[socket];
    buffer += socket->readAll();
    if (buffer.size() > kMaximoMensaje) {
        socket->disconnectFromServer();
        return;
    }

    int corte = -1;
    while ((corte = buffer.indexOf('\n')) != -1) {
        const QByteArray linea = buffer.left(corte).trimmed();
        buffer.remove(0, corte + 1);
        if (linea.isEmpty()) continue;
        const QJsonDocument documento = QJsonDocument::fromJson(linea);
        if (!documento.isObject()) continue;
        const QVariantMap enlace = documento.object().toVariantMap();
        if (!enlace.isEmpty()) emit enlaceRecibido(enlace);
    }
}

void Instancia::alDesconectar(QLocalSocket *socket) {
    if (socket == nullptr) return;
    m_buffers.remove(socket);
    socket->deleteLater();
}
