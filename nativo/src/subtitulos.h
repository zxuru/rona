#pragma once

#include <QString>
#include <QVariantList>

/**
 * Convierte una pista WebVTT en una lista de señales para el reproductor nativo.
 *
 * Cada elemento trae `inicio` y `fin` en segundos y `texto` ya limpio de
 * etiquetas. El servidor entrega VTT tanto para las pistas VTT como para las
 * SRT convertidas; el cliente sólo acepta pistas del proxy y no interpreta ASS.
 */
QVariantList analizarVtt(const QString &texto);
