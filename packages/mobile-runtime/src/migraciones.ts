/**
 * Las migraciones del móvil, dentro del bundle.
 *
 * Vite convierte cada `.sql` en texto al construir. No hay `readdir` ni ruta de
 * disco: el WebView no tiene un sistema de archivos que ofrecerle al runner de
 * escritorio. La validación es la misma que en escritorio —`validateMigrations`—
 * para que un archivo que falte se note al arrancar y no a mitad de una consulta.
 */

import {
  MIGRATION_NAME,
  type MigrationFile,
  validateMigrations,
} from '@rona/catalog-store/migrations/apply'

const ARCHIVOS = import.meta.glob('../../catalog-store/src/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

/** Las migraciones del paquete, en orden de versión. */
export function migracionesDelBundle(): readonly MigrationFile[] {
  const encontradas: MigrationFile[] = []

  for (const [ruta, sql] of Object.entries(ARCHIVOS)) {
    const nombre = ruta.split('/').at(-1) ?? ruta
    const coincidencia = MIGRATION_NAME.exec(nombre)
    if (coincidencia === null) continue

    encontradas.push({
      version: Number(coincidencia[1]),
      name: coincidencia[2] ?? nombre,
      file: nombre,
      sql,
    })
  }

  return validateMigrations(encontradas)
}
