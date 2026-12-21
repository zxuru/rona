#pragma once

#include <QString>
#include <QStringList>

/**
 * Argumentos propios de `rona-nativa`.
 *
 * Además de `--url` (el enlace de arranque que imprime el servidor) acepta
 * `--query <texto>` para abrir Buscar con una consulta y enlaces locales
 * `rona://buscar?q=…` / `rona://ficha?proveedor=…&ref=…`, que usan las rutas
 * reales de búsqueda y ficha. Cualquier otra bandera se deja para Qt.
 */
struct Argumentos {
    QString url;
    QString consulta;
    QString proveedor;
    QString referencia;
    bool sinBandeja = false;
    bool pedirAyuda = false;

    bool hayEnlace() const {
        return !consulta.isEmpty() || (!proveedor.isEmpty() && !referencia.isEmpty());
    }
};

Argumentos leerArgumentos(const QStringList &argumentos, bool sinBandejaPorEntorno = false);
QString ayudaArgumentos();
