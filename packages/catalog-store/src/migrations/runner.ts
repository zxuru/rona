/**
 * Runner de migraciones de escritorio.
 *
 * Lee los `.sql` del directorio del paquete y delega en `apply.ts`, que es la
 * mitad pura que también usan otros adaptadores. La lectura de archivos se queda
 * aquí: `packages/core` y el cliente no deben saber que existe un disco.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SqlDatabase } from '@rona/core'
import {
  runMigrations as applyMigrations,
  MIGRATION_NAME,
  type MigrationFile,
  type MigrationReport,
  validateMigrations,
} from './apply'

export {
  type MigrationFile,
  type MigrationReport,
  schemaVersion,
  sinComentarios,
  transactionControl,
} from './apply'

/**
 * Aplica las migraciones del directorio, o las que se inyecten.
 *
 * La firma conserva el valor por defecto de siempre: quien llama desde el
 * escritorio no tiene que saber que la mitad pura vive en `apply.ts`. El móvil
 * importa `apply.ts` y pasa su lista, sin leer un directorio.
 */
export function runMigrations(
  db: SqlDatabase,
  migrations: readonly MigrationFile[] = listMigrations(),
): MigrationReport {
  return applyMigrations(db, migrations)
}

/** El directorio del paquete, calculado al usarlo y no al importar el módulo. */
function defaultDir(): string {
  return join(import.meta.dir)
}

/** Los archivos de migración del directorio, en orden de versión. */
export function listMigrations(directory: string = defaultDir()): readonly MigrationFile[] {
  const encontradas: MigrationFile[] = []

  for (const name of readdirSync(directory).sort()) {
    const match = MIGRATION_NAME.exec(name)
    if (match === null) continue

    const version = Number(match[1])
    encontradas.push({
      version,
      name: match[2] ?? name,
      file: join(directory, name),
      sql: readFileSync(join(directory, name), 'utf8'),
    })
  }

  return validateMigrations(encontradas)
}
