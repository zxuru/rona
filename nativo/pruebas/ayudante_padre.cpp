// Proceso auxiliar para la prueba de PR_SET_PDEATHSIG: arranca el servidor hijo
// y espera a que un padre externo lo mate con SIGKILL.

#include <QCoreApplication>
#include <cstdio>

#include "servidor.h"

int main(int argc, char **argv) {
    QCoreApplication app(argc, argv);
    Servidor servidor;
    QObject::connect(&servidor, &Servidor::listo, []() {
        std::fputs("LISTO\n", stdout);
        std::fflush(stdout);
    });
    servidor.iniciar();
    return app.exec();
}
