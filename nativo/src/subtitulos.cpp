#include "subtitulos.h"

#include <QRegularExpression>
#include <QStringList>
#include <QVariantMap>

#include <cmath>

namespace {

bool analizarTiempo(const QString &texto, double *segundos) {
    QString valor = texto.trimmed();
    if (valor.contains(QLatin1Char(' '))) valor = valor.section(QLatin1Char(' '), 0, 0);
    valor.replace(QLatin1Char(','), QLatin1Char('.'));

    const QStringList partes = valor.split(QLatin1Char(':'));
    if (partes.size() != 2 && partes.size() != 3) return false;

    bool okHoras = true;
    bool okMinutos = true;
    bool okSegundos = true;
    double horas = 0;
    double minutos = 0;
    double seg = 0;

    if (partes.size() == 3) {
        horas = partes.at(0).toDouble(&okHoras);
        minutos = partes.at(1).toDouble(&okMinutos);
        seg = partes.at(2).toDouble(&okSegundos);
    } else {
        minutos = partes.at(0).toDouble(&okMinutos);
        seg = partes.at(1).toDouble(&okSegundos);
    }

    if (!okHoras || !okMinutos || !okSegundos) return false;
    if (!std::isfinite(horas) || !std::isfinite(minutos) || !std::isfinite(seg)) return false;
    if (horas < 0 || minutos < 0 || minutos >= 60 || seg < 0 || seg >= 60) return false;

    *segundos = horas * 3600.0 + minutos * 60.0 + seg;
    return true;
}

QString limpiarTexto(QString linea) {
    static const QRegularExpression salto(QLatin1String("<br\\s*/?>"),
                                          QRegularExpression::CaseInsensitiveOption);
    static const QRegularExpression etiquetas(QLatin1String("<[^>]*>"));
    linea.replace(salto, QStringLiteral("\n"));
    linea.remove(etiquetas);
    linea.replace(QStringLiteral("&nbsp;"), QStringLiteral(" "));
    linea.replace(QStringLiteral("&lt;"), QStringLiteral("<"));
    linea.replace(QStringLiteral("&gt;"), QStringLiteral(">"));
    linea.replace(QStringLiteral("&amp;"), QStringLiteral("&"));
    return linea.trimmed();
}

}  // namespace

QVariantList analizarVtt(const QString &texto) {
    if (texto.trimmed().isEmpty()) return {};

    QString normalizado = texto;
    if (normalizado.startsWith(QChar(0xfeff))) normalizado.remove(0, 1);
    normalizado.replace(QStringLiteral("\r\n"), QStringLiteral("\n"));
    normalizado.replace(QLatin1Char('\r'), QLatin1Char('\n'));
    const QStringList lineas = normalizado.split(QLatin1Char('\n'));

    QVariantList cues;
    for (int i = 0; i < lineas.size(); ++i) {
        const QString &linea = lineas.at(i);
        const int flecha = linea.indexOf(QStringLiteral("-->"));
        if (flecha < 0) continue;

        double inicio = 0;
        double fin = 0;
        if (!analizarTiempo(linea.left(flecha), &inicio)) continue;
        if (!analizarTiempo(linea.mid(flecha + 3), &fin)) continue;
        if (!std::isfinite(inicio) || !std::isfinite(fin) || fin <= inicio) continue;

        QStringList textoCue;
        while (i + 1 < lineas.size()) {
            const QString &siguiente = lineas.at(i + 1);
            if (siguiente.trimmed().isEmpty() || siguiente.contains(QStringLiteral("-->"))) break;
            ++i;
            textoCue.append(limpiarTexto(siguiente));
        }

        const QString contenido = textoCue.join(QLatin1Char('\n')).trimmed();
        if (contenido.isEmpty()) continue;

        QVariantMap cue;
        cue.insert(QStringLiteral("inicio"), inicio);
        cue.insert(QStringLiteral("fin"), fin);
        cue.insert(QStringLiteral("texto"), contenido);
        cues.append(cue);
    }
    return cues;
}
