#include "iconos.h"

#include <QColor>
#include <QFile>
#include <QImage>
#include <QPainter>
#include <QSvgRenderer>
#include <QUrl>
#include <QUrlQuery>

namespace {

QString parametro(const QString &consulta, const QString &clave) {
    const QUrlQuery q(consulta);
    QString valor = q.queryItemValue(clave, QUrl::FullyDecoded);
    if (valor.contains(QLatin1Char('%'))) {
        valor = QUrl::fromPercentEncoding(valor.toUtf8());
    }
    return valor;
}

}  // namespace

IconoProvider::IconoProvider(QString directorio)
    : QQuickImageProvider(QQuickImageProvider::Image), m_directorio(std::move(directorio)) {}

QImage IconoProvider::requestImage(const QString &id, QSize *size, const QSize &requestedSize) {
    QString nombre = id;
    QString consulta;
    const int interrogante = id.indexOf(QLatin1Char('?'));
    if (interrogante >= 0) {
        nombre = id.left(interrogante);
        consulta = id.mid(interrogante + 1);
    }
    // Sólo nombres simples: nada de rutas arbitrarias en la URL de la imagen.
    if (nombre.isEmpty() || nombre.contains(QLatin1Char('/')) || nombre.contains(QLatin1Char('.'))
        || nombre.contains(QLatin1Char('\\'))) {
        return {};
    }

    QColor color = QColor(parametro(consulta, QStringLiteral("color")));
    if (!color.isValid()) color = QColor(QStringLiteral("#f5f0e6"));

    const QString ruta = m_directorio.isEmpty()
        ? QStringLiteral(":/qml/iconos/%1.svg").arg(nombre)
        : m_directorio + QStringLiteral("/%1.svg").arg(nombre);
    QFile archivo(ruta);
    if (!archivo.open(QIODevice::ReadOnly)) return {};

    QByteArray svg = archivo.readAll();
    svg.replace("#ffffff", color.name(QColor::HexRgb).toLatin1());

    const int lado = requestedSize.isValid() && requestedSize.width() > 0
        ? qMax(requestedSize.width(), requestedSize.height()) : 48;
    QImage imagen(lado, lado, QImage::Format_ARGB32_Premultiplied);
    imagen.fill(Qt::transparent);
    QSvgRenderer renderer(svg);
    if (!renderer.isValid()) return {};
    QPainter pintor(&imagen);
    pintor.setRenderHint(QPainter::Antialiasing, true);
    renderer.render(&pintor, QRectF(0, 0, lado, lado));
    pintor.end();
    if (size != nullptr) *size = imagen.size();
    return imagen;
}
