// `bun` simulado para las pruebas del ciclo de vida del servidor hijo.
// Imprime el arranque, atiende `shutdown` por stdin y no se cae por EOF.

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <string>
#include <thread>

#ifdef _WIN32
#include <process.h>
#define RONA_GETPID _getpid
#else
#include <unistd.h>
#define RONA_GETPID getpid
#endif

int main() {
    const char *log = std::getenv("RONA_FAKE_PID_LOG");
    if (log != nullptr) {
        std::FILE *archivo = std::fopen(log, "a");
        if (archivo != nullptr) {
            std::fprintf(archivo, "%lld\n", static_cast<long long>(RONA_GETPID()));
            std::fclose(archivo);
        }
    }

    const char *url = std::getenv("RONA_FAKE_BOOT_URL");
    std::printf("RONA_BOOT {\"url\":\"%s\"}\n", url != nullptr ? url : "");
    std::fflush(stdout);

    std::string linea;
    while (true) {
        if (std::getline(std::cin, linea)) {
            if (linea == "shutdown" || linea == "shutdown\r") return 0;
        } else {
            std::this_thread::sleep_for(std::chrono::milliseconds(200));
        }
    }
}
