/**
 * English catalogue for the CLI.
 *
 * Adding a language is copying this file, translating it and registering it in
 * `i18n/index.ts`. No component and no error message changes.
 */

import type { Messages } from '@rona/core'

export const messages: Messages = {
  'cli.help.body': `rona — watch anime in a browser interface, started from the terminal

Usage:
  rona [query] [flags]

Flags:
  -p, --port <n>         fixed port. Defaults to 7717, or a free system port
      --no-open          do not open the browser; print the address
      --data-dir <path>  data folder
      --config-dir <path>
                         configuration folder
      --provider <id>    limit the search to one provider. Repeatable
      --lang <code>      language of the messages
  -v, --verbose          debug messages
  -h, --help             this help
      --version          version

Environment (for server mode):
  RONA_HOST          interface to listen on. Defaults to 127.0.0.1
  RONA_PORT          port. Defaults to 7717
  RONA_NO_OPEN=1     does not open the browser on start
  RONA_TOKEN         fixed token; required outside loopback
  RONA_PUBLIC_ORIGIN public origin (https://…); marks the cookie Secure
  RONA_LOCKED=1      no plugin registration or repository management`,

  'cli.version': 'rona {version}',

  'cli.env.invalidHost': 'RONA_HOST is not a valid host name: {value}.',
  'cli.env.invalidPort':
    'RONA_PORT is not a valid port: {value}. An integer between {min} and {max} is expected.',
  'cli.env.invalidOrigin': 'RONA_PUBLIC_ORIGIN is not a valid http(s) origin: {value}.',
  'cli.env.noTokenOnServer':
    'Serving on {where}, which is not loopback, and RONA_TOKEN is not set. Set a fixed token (for example: openssl rand -base64 32) or go back to RONA_HOST=127.0.0.1.',
  'cli.env.weakToken':
    'RONA_TOKEN is too short for a server: use at least {min} random characters.',
  'cli.env.loopbackOnServer':
    'RONA_ALLOW_LOOPBACK disables the SSRF protection and is not accepted with a non-loopback host. Remove that variable.',
  'cli.env.publicOriginHint':
    'Warning: without RONA_PUBLIC_ORIGIN the cookie is not marked Secure. If there is HTTPS in front, set the public origin (https://…).',

  'cli.usage.unknownFlag': 'Unknown flag: {flag}. Use --help to see the supported ones.',
  'cli.usage.missingValue': 'The flag {flag} needs a value.',
  'cli.usage.invalidPort': 'Invalid port: {value}. An integer between {min} and {max} is expected.',

  'cli.url': 'Server at {url}',
  'cli.server.login': 'Open {url} and paste the RONA_TOKEN token.',
  'cli.server.locked': 'Restricted mode: plugins cannot be added or enabled from the interface.',
  'cli.port.busy': 'Port {port} was busy; using {chosen}.',
  'cli.open.failed': 'Could not open the browser. Open this address by hand: {url}',
  'cli.server.failed': 'Could not start the server: {detail}',
  'cli.port.busyBlocked':
    'Port {port} is busy and the dev proxy points to it. Free it or change the proxy origin. Detail: {detail}',
  'cli.port.busyFixed':
    'Port {port} is busy and this start cannot use another one. Free it or change RONA_PORT. Detail: {detail}',
  'cli.migration.failed': 'Could not prepare the database: {message}',
  'cli.migration.failedPath': 'Could not prepare the database at {path}: {message}',
  'cli.migration.restored':
    'The update could not be applied ({message}). The previous copy was restored and the database stays at version {version}, with your data: the app starts with it.',
  'cli.dirs.failed': 'Could not prepare the application directories: {message}',
  'cli.prune.atStartup':
    'The database was over the expected size: {rows} rows of old data were cleaned.',
  'cli.settings.invalid': 'Could not read the settings: {message}',

  'cli.providers.active': 'Active providers: {list}',
  'cli.providers.none':
    'No providers. Add the recommended repository in Settings ({repo}) or copy a plugin to {dir}.',
  'cli.providers.rejected': 'Provider rejected: {message}',
  'cli.providers.warning': 'Compatibility warning: {message}',
  'cli.providers.directory': 'Could not read the plugins: {message}',

  'cli.migrate.applied': 'Migrations applied: {versions}. Schema version: {version}.',
  'cli.migrate.none': 'There are no pending migrations. Schema version: {version}.',
  'cli.migrate.failed': 'Could not prepare the database: {message}',
  'cli.migrate.backup': 'Backup of the previous database at {path}',

  'cli.prune.total': 'Cleanup finished: {total} rows.',
  'cli.prune.table': '  {table}: {rows}',
  'cli.prune.failed': 'Could not clean the database: {message}',
}
