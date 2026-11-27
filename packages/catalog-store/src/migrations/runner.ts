/**
 * Runner de migraciones de escritorio.
 *
 * Lee los `.sql` del directorio del paquete y delega en `apply.ts`, que es la
 * mitad pura que también usa el móvil. La lectura de archivos se queda aquí:
 * `packages/core` y el WebView no deben saber que existe un disco.
 */

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { type SqlDatabase, StoreError } from '@rona/core'
import {
  runMigrations as applyMigrations,
  MIGRATION_NAME,
  type MigrationFile,
  type MigrationReport,
  schemaVersion,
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

const DEFAULT_DIR = join(import.meta.dir)

/** Los archivos de migración del directorio, en orden de versión. */
export function listMigrations(directory: string = DEFAULT_DIR): readonly MigrationFile[] {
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

  encontradas.sort((a, b) => a.version - b.version)

  const repetidas = encontradas.filter(
    (migration, index) => index > 0 && encontradas[index - 1]?.version === migration.version,
  )
  if (repetidas.length > 0) {
    throw new StoreError({
      message: `hay dos migraciones con la misma versión: ${repetidas.map((m) => m.file).join(', ')}`,
      scope: 'catalog-store',
      op: 'listMigrations',
    })
  }

  const huecos = encontradas.filter((migration, index) => migration.version !== index + 1)
  if (huecos.length > 0) {
    const primera = huecos[0]
    throw new StoreError({
      message: `las migraciones tienen que ser 1, 2, 3… sin huecos; la primera que no cuadra es ${primera?.file ?? '(desconocida)'}`,
      scope: 'catalog-store',
      op: 'listMigrations',
    })
  }

  return encontradas
}
