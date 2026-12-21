#pragma once

#include <QQuickImageProvider>
#include <QString>

/**
 * Proveedor `image://icono/<nombre>?color=%23rrggbb`.
 *
 * Lee el SVG monocromo propio (qrc `:/qml/iconos` en la app o un directorio en
 * las pruebas), sustituye el blanco del trazo por el color pedido y lo
 * rasteriza con QSvgRenderer. Así el mismo SVG se tiñe con Tema.texto,
 * Tema.textoDim o Tema.acento y se pinta también con el backend software.
 */
class IconoProvider : public QQuickImageProvider {
public:
    explicit IconoProvider(QString directorio = QString());

    QImage requestImage(const QString &id, QSize *size, const QSize &requestedSize) override;

private:
    QString m_directorio;
};
