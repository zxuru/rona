/**
 * Superficie pública de `@rona/catalog-store`.
 *
 * Este paquete es el único dueño del estado persistente y el único que abre
 * SQLite. Expone la base y las migraciones, los repositorios —que son piezas
 * internas, aquí exportadas para poder probarlas— y la fachada `CatalogStore`,
 * que es lo que usa el resto de la aplicación.
 *
 * **La fachada es el único punto por el que se escribe.** Todas sus escrituras
 * pasan por la cola: sin eso, la revalidación de fondo y una escritura de la
 * ruta podrían solaparse, y SQLite admite muchas lecturas pero una sola
 * escritura. Encolarlas aquí, y no en cada repositorio, hace que la regla tenga
 * un solo dueño: quien quiera escribir, pasa por la fachada.
 */

export { type CacheResource, cacheHit, isStale, TTL_SECONDS } from './cache-policy'
export { findCoverUrl } from './cover-ref'
export { BUSY_TIMEOUT_MS, openDb, type StoreConnection } from './db'
export {
  BACKUP_DIR_NAME,
  BACKUP_RETENTION,
  type BackupFile,
  type BackupOptions,
  type BackupResult,
  backupDatabase,
  backupDirOf,
  listBackups,
  restoreBackup,
  stampOf,
  type VerifiedDatabase,
  verifyDatabase,
} from './migrations/backup'
export {
  type MigrateDatabaseOptions,
  type MigrateDatabaseOutcome,
  type MigrateFailure,
  type MigrateSuccess,
  migrateDatabase,
} from './migrations/migrate'
export {
  DESTRUCTIVE_MARKER,
  declaresDestructive,
  destructiveStatements,
  type MigrationIssue,
  type MigrationIssueKind,
  migrationIssues,
  migrationsIssues,
} from './migrations/policy'
export {
  listMigrations,
  type MigrationFile,
  type MigrationReport,
  runMigrations,
  schemaVersion,
  sinComentarios,
  transactionControl,
} from './migrations/runner'
export {
  PRUNE_AFTER_DAYS,
  PRUNE_SIZE_THRESHOLD_BYTES,
  PRUNED_TABLES,
  pruneOrphans,
  STREAM_GRACE_DAYS,
  shouldPrune,
} from './prune'
export { type AdultRepository, type AdultStore, createAdultRepository } from './repositories/adult'
export {
  type AniListRepository,
  createAniListRepository,
} from './repositories/anilist'
export { type AnimeRepository, type AnimeStore, createAnimeRepository } from './repositories/anime'
export {
  createDownloadRepository,
  type DownloadKind,
  type DownloadPatch,
  type DownloadRecord,
  type DownloadStatus,
  type DownloadStore,
  type DownloadSubtitleRecord,
  downloadKindSchema,
  downloadStatusSchema,
  type NewDownload,
  type NewDownloadSubtitle,
} from './repositories/download'
export {
  createEpisodePageRepository,
  type EpisodePageRepository,
  type StoredEpisodePage,
} from './repositories/episode-page'
export {
  createEpisodesRepository,
  type EpisodesStore,
} from './repositories/episodes'
export { createFavoritesRepository, type FavoritesStore } from './repositories/favorites'
export {
  createUserListsRepository,
  ListItemAnimeNotFoundError,
  type ListName,
  ListNameConflictError,
  ListNotFoundError,
  normalizeListName,
  type UserListDetails,
  type UserListSummary,
  type UserListsStore,
} from './repositories/lists'
export {
  createPlanToWatchRepository,
  type PlanToWatchStore,
  type PlanToWatchTitle,
} from './repositories/plan-to-watch'
export {
  byYearProximity,
  createRelatedRepository,
  RELATED_SCAN_LIMIT,
  type RelatedScope,
  type RelatedStore,
} from './repositories/related'
export {
  createSearchRepository,
  type SearchStore,
} from './repositories/search'
export {
  createSearchHistoryRepository,
  type SearchHistoryStore,
} from './repositories/search-history'
export { createSettingsRepository, type SettingsStore } from './repositories/settings'
export { createSkipTimesRepository, type SkipTimesRepository } from './repositories/skip-times'
export {
  chooseSource,
  createStreamRepository,
  type StreamStore,
} from './repositories/stream'
export { createWatchRepository, type WatchStore } from './repositories/watch'
export {
  createWatchedEpisodesRepository,
  type WatchedEpisodesStore,
} from './repositories/watched-episodes'
export {
  createWatchedTitlesRepository,
  type WatchedTitle,
  type WatchedTitlesStore,
} from './repositories/watched-titles'
export {
  clearRevalidateError,
  createRevalidator,
  listRevalidateErrors,
  markRevalidateError,
  type RevalidateError,
  type RevalidateResource,
  type RevalidateTask,
  type Revalidator,
  type RevalidatorOptions,
  refKey,
} from './revalidate'
export { type CatalogStore, type CatalogStoreOptions, createCatalogStore } from './store'
export { createWriteQueue, type WriteQueue } from './write-queue'
