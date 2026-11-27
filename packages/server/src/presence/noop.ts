/**
 * La presencia de una cáscara que no tiene Discord.
 *
 * El móvil y la TV no hablan con el IPC de Discord. El contenedor necesita un
 * `PresenceService` para que las rutas y el reproductor no cambien, pero todas
 * las operaciones son un no-op. El escritorio inyecta el servicio real desde el
 * CLI.
 */

import type { PresenceService } from './service'

export function createNoopPresence(): PresenceService {
  return {
    update: () => {},
    clear: () => {},
    connected: () => false,
    close: async () => {},
  }
}
