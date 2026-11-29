/**
 * Arranque de la interfaz de escritorio.
 *
 * El token de arranque no se lee aquí ni en ningún otro sitio de la interfaz: el
 * canje `/?boot=...` lo hace el server y devuelve una cookie `HttpOnly`. En
 * desarrollo, el proxy de Vite deja pasar esa petición al server.
 */

import { mountApp } from './mount'

mountApp()
