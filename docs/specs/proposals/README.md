# Propuestas de especificación

`docs/specs/SPEC-*.md` es el contrato de un módulo: cambiarlo es un evento de versión mayor y
requiere aprobación. Mientras un task toca un spec, ese spec queda **congelado** y sólo lo edita su
dueño.

Los demás proponen aquí un archivo `SPEC-<módulo>.<task>.md` con el cambio exacto, el motivo y la
alternativa descartada. El dueño integra la propuesta en el `SPEC-*`, anota la aprobación y borra el
archivo de propuesta en el mismo commit que la aplica.

Una propuesta aprobada por fases puede quedarse aquí mientras viva, con su tabla de fases hechas y
pendientes; no es el contrato hasta que se integra en los `SPEC-*`.

**Propuestas anteriores a esta rama.** Las propuestas escritas para la etapa web/Tauri están
archivadas en [`docs/historial/proposals/`](../../historial/proposals/). No son contrato vigente;
se conservan para consultar el historial de decisiones y medidas. Las que seguían pendientes de
integración desde `main` (por ejemplo, las del servidor o las de manga) no están aprobadas aquí:
si alguna se retoma, se propone de nuevo contra los contratos actuales.
