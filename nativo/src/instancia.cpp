#include "instancia.h"

#include <QCryptographicHash>
#include <QDir>
#include <QJsonDocument>
#include <QJsonObject>
#include <QList>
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
    const QString fuente = !forzada.isEmpty() ? forzada : directorioConfiguracion();

#ifdef Q_OS_WIN
    // En Windows QLocalServer usa un named pipe, no un archivo: el nombre no
    // puede llevar letras de unidad ni barras. Se deriva un identificador
    // estable del mismo valor (RONA_SOCKET o carpeta de configuración), así
    // RONA_SOCKET sigue aislando perfiles y pruebas sin tocar el disco.
    const QByteArray huella = QCryptographicHash::hash(
                                  nombreUsuario().toUtf8() + '\n' + fuente.toUtf8(),
                                  QCryptographicHash::Sha1)
                                  .toHex()
                                  .left(16);
    return QStringLiteral("rona-nativa-%1").arg(QString::fromLatin1(huella));
#else
    if (!forzada.isEmpty()) return forzada;

    QString runtime = QStandardPaths::writableLocation(QStandardPaths::RuntimeLocation);
    if (runtime.isEmpty()) runtime = QDir::tempPath();
    const QByteArray huella = QCryptographicHash::hash(directorioConfiguracion().toUtf8(),
                                                       QCryptographicHash::Sha1)
                                  .toHex()
                                  .left(8);
    return QDir(runtime).filePath(QStringLiteral("rona-nativa-%1-%2.sock")
                                      .arg(nombreUsuario(), QString::fromLatin1(huella)));
#endif
}

}  // namespace

Instancia::Instancia(QObject *parent) : QObject(parent), m_ruta(rutaSocketPorDefecto()) {}

Instancia::~Instancia() {
    // Los sockets hijos se destruyen aquí y no en deleteLater: si el bucle de
    // eventos sigue vivo (pruebas, cambio de instancia), una señal pendiente de
    // un socket a medio cerrar podría llegar a este objeto ya destruido.
    const QList<QLocalSocket *> abiertos = m_buffers.keys();
    m_buffers.clear();
    for (QLocalSocket *socket : abiertos) {
        if (socket == nullptr) continue;
        socket->disconnect(this);
        delete socket;
    }
    m_servidor.close();
    // Sólo borra el socket quien lo creó: una segunda instancia que reenvía el
    // enlace y termina no debe quitar el de la ventana viva.
    if (m_escuchando && !m_ruta.isEmpty()) QLocalServer::removeServer(m_ruta);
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
    socket.flush();
    // En Windows el named pipe suele aceptar la escritura en el acto y
    // bytesToWrite() queda en 0; esperar entonces a bytesWritten daría un
    // falso error. Sólo se espera si queda algo pendiente en el búfer.
    if (socket.bytesToWrite() > 0 && !socket.waitForBytesWritten(timeoutMs)) return false;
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
    socket->disconnect(this);
    socket->deleteLater();
}
