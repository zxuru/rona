/**
 * Dónde viven los recursos que la aplicación necesita en marcha: los archivos
 * `.sql` de las migraciones.
 *
 * En el repositorio están en el árbol de fuentes y bastaba con contarlos desde
 * `import.meta.url`. Un ejecutable de `bun build --compile` rompe esa cuenta:
 * `import.meta.dir` de **cualquier** módulo es la raíz de su sistema de archivos
 * virtual, así que el runner de migraciones hacía `readdirSync(…)` sobre un
 * directorio sin `.sql`, no aplicaba ninguna y el arranque seguía como si hubiera
 * migrado. El síntoma era un `no such table: anime` mucho después, lejos de la
 * causa.
 *
 * Ese fallo no se ve: no falla, miente. Por eso la resolución es explícita y
 * está probada. El orden es el mismo para los recursos:
 *
 * 1. La variable de entorno, para pruebas y para un despliegue que mueva los
 *    recursos a mano. Se ignora si la ruta no existe: devolver una ruta
 *    inventada dejaría al servidor arrancando sin migraciones y sin decir por
 *    qué.
 * 2. El recurso incrustado, que `--asset` deja junto al ejecutable dentro del
 *    binario.
 * 3. El árbol de fuentes, que es el camino de `bun run start` y el de las
 *    pruebas.
 */

import { join } from 'node:path'

/** Mueve el directorio de archivos `.sql` de las migraciones. */
export const MIGRATIONS_DIR_ENV = 'RONA_MIGRATIONS_DIR'

/**
 * Nombre con el que `--asset` incrusta las migraciones.
 *
 * `--asset` no sabe renombrar: el recurso queda dentro del ejecutable con el
 * nombre del directorio de origen, y `catalog-store/src/migrations` se incrusta
 * como `migrations`. Este nombre es la mitad de un contrato con
 * `scripts/package.ts` —la otra mitad está allí— y por eso está aquí y no
 * escrito a mano en cada sitio.
 */
export const EMBEDDED_MIGRATIONS_DIR = 'migrations'

export interface ResourceInputs {
  readonly env: Readonly<Record<string, string | undefined>>
  /**
   * Raíz del sistema de archivos del ejecutable, o `undefined` si esto no corre
   * dentro de uno.
   *
   * Dentro de un binario compilado **todos** los módulos resuelven
   * `import.meta.dir` a esa raíz: el árbol de origen no sobrevive a la
   * compilación. Es también donde `--asset` deja lo que incrusta, así que una
   * sola ruta contesta las dos preguntas.
   */
  readonly embeddedRoot: string | undefined
  /** Directorio de este paquete en el árbol de fuentes (`packages/cli/src`). */
  readonly sourceDir: string
  readonly exists: (path: string) => boolean
}

export interface Resources {
  /** Archivos de migración, si se encontraron. Sin él manda el valor por defecto. */
  readonly migrationsDir: string | undefined
}

/**
 * El primer candidato que existe, en orden de precedencia.
 *
 * Los tres candidatos se calculan antes de comprobar nada a propósito: así el
 * orden se lee de una vez y no queda repartido entre ramas.
 */
function firstExisting(
  candidates: readonly (string | undefined)[],
  exists: (path: string) => boolean,
): string | undefined {
  for (const candidate of candidates) {
    if (candidate !== undefined && exists(candidate)) return candidate
  }

  return undefined
}

function fromEnv(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
): string | undefined {
  const value = env[name]

  return value === undefined || value === '' ? undefined : value
}

export function resolveResources(inputs: ResourceInputs): Resources {
  const { embeddedRoot, sourceDir, exists } = inputs

  return {
    migrationsDir: firstExisting(
      [
        fromEnv(inputs.env, MIGRATIONS_DIR_ENV),
        embeddedRoot === undefined ? undefined : join(embeddedRoot, EMBEDDED_MIGRATIONS_DIR),
        join(sourceDir, '..', '..', 'catalog-store', 'src', 'migrations'),
      ],
      exists,
    ),
  }
}
