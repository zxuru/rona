/**
 * Las fronteras entre la aplicación y la cáscara.
 *
 * `packages/server` y `packages/catalog-store` no deben saber si corren sobre
 * Bun, sobre un comando nativo o dentro de otro cliente. Lo que necesitan del
 * exterior entra por estas interfaces; cada plataforma pone su implementación.
 *
 * Son puertos pequeños a propósito. Un puerto que intenta cubrir «todo el
 * sistema de archivos» o «toda la red» acaba siendo una copia de la API de Bun y
 * obliga a cada adaptador a fingir cosas que no tiene. Aquí sólo está lo que la
 * aplicación usa de verdad.
 */

/**
 * Los valores que SQLite acepta como parámetro.
 *
 * Es el mismo conjunto que el SQLite de Bun denomina `SQLQueryBindings`, escrito
 * aquí para que el contrato no dependa de Bun. Un adaptador que recibe `unknown`
 * y lo pasa a SQLite sin comprobarlo es una inyección esperando a ocurrir.
 */
export type SqlBinding = string | number | bigint | boolean | null | Uint8Array | ArrayBuffer

export interface SqlRunResult {
  readonly changes: number
  readonly lastInsertRowid: number | bigint
}

/**
 * Una sentencia preparada.
 *
 * Se separa de `SqlDatabase` porque preparar y ejecutar son dos momentos: las
 * consultas que se repiten se preparan una vez y se ejecutan con parámetros
 * distintos. El adaptador móvil puede cachear por SQL; el de escritorio ya lo
 * hace Bun.
 */
export interface SqlStatement<
  Row = unknown,
  Params extends readonly SqlBinding[] = readonly SqlBinding[],
> {
  get(...params: Params): Row | null
  all(...params: Params): Row[]
  run(...params: Params): SqlRunResult
}

/**
 * La conexión SQLite que ve el dominio.
 *
 * `transaction` devuelve una función, igual que el SQLite de Bun: así una escritura
 * compuesta se define una vez y se ejecuta cuando toca. El adaptador móvil la
 * implementa con un identificador de transacción en Rust; el de escritorio,
 * delegando en Bun.
 */
export interface SqlDatabase {
  /** La ruta abierta, o `:memory:`. La necesita la copia de seguridad. */
  readonly filename: string
  query<Row = unknown, Params extends readonly SqlBinding[] = readonly SqlBinding[]>(
    sql: string,
  ): SqlStatement<Row, Params>
  exec(sql: string): void
  transaction<T>(fn: () => T): () => T
  close(): void
}

/**
 * Una petición HTTP de la aplicación.
 *
 * Es el `fetch` estándar a propósito: devuelve un `Response` con cuerpo
 * streaming, que es lo que necesitan el proxy de bytes y las descargas. La
 * política —lista blanca, DNS fijado, redirecciones, topes— no vive aquí: vive
 * en el adaptador que implementa este puerto.
 */
export interface HttpClient {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
}

export interface FileStat {
  readonly size: number
  readonly isFile: boolean
  readonly isDirectory: boolean
  /** Milisegundos desde la época; `undefined` si el sistema no lo da. */
  readonly mtimeMs?: number | undefined
}

export interface DirEntry {
  readonly name: string
  readonly isFile: boolean
  readonly isDirectory: boolean
}

/**
 * Los archivos que la aplicación lee y escribe.
 *
 * Las rutas son opacas para el dominio: quien las construye es el adaptador de
 * plataforma. En escritorio son rutas absolutas; en móvil, rutas dentro del
 * contenedor de la app. El dominio no concatena rutas a mano.
 */
export interface FileStore {
  readText(path: string): Promise<string>
  writeText(path: string, text: string): Promise<void>
  readBytes(path: string): Promise<Uint8Array>
  writeBytes(path: string, bytes: Uint8Array): Promise<void>
  exists(path: string): Promise<boolean>
  stat(path: string): Promise<FileStat | undefined>
  readDir(path: string): Promise<readonly DirEntry[]>
  mkdir(path: string, options?: { readonly recursive?: boolean }): Promise<void>
  chmod(path: string, mode: number): Promise<void>
  remove(
    path: string,
    options?: { readonly recursive?: boolean; readonly force?: boolean },
  ): Promise<void>
  rename(from: string, to: string): Promise<void>
}
