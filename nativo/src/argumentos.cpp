#include "argumentos.h"

#include <QUrl>
#include <QUrlQuery>

namespace {

bool urlHttpValida(const QString &texto) {
    const QUrl url(texto.trimmed());
    return url.isValid() && (url.scheme() == QLatin1String("http")
                             || url.scheme() == QLatin1String("https"))
           && !url.host().isEmpty();
}

void aplicarEnlaceLocal(const QString &texto, Argumentos &salida) {
    const QUrl url(texto.trimmed());
    if (!url.isValid() || url.scheme() != QLatin1String("rona")) return;

    const QUrlQuery consultaUrl(url);
    // Se acepta `rona://buscar?q=…` y también `rona:buscar?q=…` (QUrl deja el
    // host vacío en la segunda forma y la acción en `path`).
    QString accion = url.host().toLower();
    if (accion.isEmpty()) accion = url.path().toLower();
    if (accion.startsWith(QLatin1Char('/'))) accion.remove(0, 1);

    if (accion == QLatin1String("buscar")) {
        const QString q = consultaUrl.queryItemValue(QStringLiteral("q"), QUrl::FullyDecoded).trimmed();
        if (!q.isEmpty()) salida.consulta = q;
        return;
    }
    if (accion == QLatin1String("ficha") || accion == QLatin1String("ver")) {
        const QString proveedor =
            consultaUrl.queryItemValue(QStringLiteral("proveedor"), QUrl::FullyDecoded).trimmed();
        const QString ref =
            consultaUrl.queryItemValue(QStringLiteral("ref"), QUrl::FullyDecoded).trimmed();
        if (!proveedor.isEmpty() && !ref.isEmpty()) {
            salida.proveedor = proveedor;
            salida.referencia = ref;
        }
    }
}

}  // namespace

Argumentos leerArgumentos(const QStringList &argumentos, bool sinBandejaPorEntorno) {
    Argumentos salida;
    salida.sinBandeja = sinBandejaPorEntorno;

    for (int i = 1; i < argumentos.size(); i++) {
        const QString arg = argumentos.at(i);

        auto valorSiguiente = [&](const QString &bandera, QString *destino) -> bool {
            if (arg == bandera) {
                if (i + 1 >= argumentos.size()) return true;
                *destino = argumentos.at(++i);
                return true;
            }
            const QString prefijo = bandera + QLatin1Char('=');
            if (arg.startsWith(prefijo)) {
                *destino = arg.mid(prefijo.size());
                return true;
            }
            return false;
        };

        QString valor;
        if (valorSiguiente(QStringLiteral("--query"), &valor)) {
            const QString limpio = valor.trimmed();
            if (!limpio.isEmpty()) salida.consulta = limpio;
            continue;
        }
        if (valorSiguiente(QStringLiteral("--url"), &valor)) {
            const QString limpio = valor.trimmed();
            if (urlHttpValida(limpio)) salida.url = limpio;
            continue;
        }
        if (arg == QLatin1String("--sin-bandeja")) {
            salida.sinBandeja = true;
            continue;
        }
        if (arg == QLatin1String("--ayuda") || arg == QLatin1String("--help")
            || arg == QLatin1String("-h")) {
            salida.pedirAyuda = true;
            continue;
        }
        if (arg.startsWith(QLatin1String("rona:"))) aplicarEnlaceLocal(arg, salida);
    }

    return salida;
}

QString ayudaArgumentos() {
    return QStringLiteral(
        "Uso: rona-nativa [opciones]\n"
        "\n"
        "  --query <texto>              Abre Buscar con la consulta.\n"
        "  --url <http(s)://…>          Conecta a un servidor ya arrancado con un enlace de arranque.\n"
        "  --sin-bandeja                No crea el icono de bandeja aunque el escritorio lo soporte.\n"
        "  rona://buscar?q=<texto>      Enlace local: abre Buscar con la consulta.\n"
        "  rona://ficha?proveedor=<id>&ref=<valor>  Enlace local: abre la ficha.\n"
        "\n"
        "Si ya hay una instancia abierta, el enlace se le envía y este proceso termina.\n");
}
