/**
 * Rutas con prefijo protegido.
 *
 * Todo lo que cuelga de aquí pasa por los guards y lo responde la API. El
 * prefijo se registra en la composición de la aplicación; ya no hay estáticos
 * que deban abstenerse de estas rutas porque el servidor sólo sirve la API.
 */

/** Todo lo que cuelga de aquí pasa por los guards y lo responde la API. */
export const PROTECTED_PREFIXES: readonly string[] = ['/api/', '/stream/']

export function isProtectedPath(path: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix))
}
