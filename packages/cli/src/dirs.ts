/**
 * La preparación de directorios de escritorio.
 *
 * El núcleo sabe qué directorios hacen falta y cómo trasladar los del nombre
 * anterior, pero no abre archivos ni cambia permisos: eso entra por un
 * `FileStore`. Aquí se le pasa el de Bun y la plataforma real, que es la que
 * decide si `chmod` es una garantía o sólo el bit de sólo lectura de Windows.
 */

import { type ConfigPaths, ensureDirsWith, migrateLegacyDirsWith } from '@rona/core'
import { bunFileStore } from './files'

export function ensureDirs(config: ConfigPaths): Promise<readonly string[]> {
  return ensureDirsWith(bunFileStore, config, process.platform)
}

export function migrateLegacyDirs(config: ConfigPaths): Promise<void> {
  return migrateLegacyDirsWith(bunFileStore, config)
}
