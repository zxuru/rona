/**
 * English catalogue for the core messages.
 *
 * Core only owns the errors that the CLI and the first boot can emit; the
 * interface catalogue in `packages/web` is the big one.
 */

import type { Messages } from '../i18n'

export const messages: Messages = {
  'app.name': 'rona',
  'error.config.missingHome':
    'The user directory could not be determined: there is no HOME or USERPROFILE, and no path was given for {dirs}.',
}
