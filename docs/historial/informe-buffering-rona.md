# Informe: buffering frecuente en el reproductor (rona)

## Causas identificadas

### 1. Configuración HLS sin límites de búfer ni ABR adaptativo
En `packages/web/src/features/player/usePlayer.ts`, `attachHls` crea `new Hls({...})` con `fragLoadPolicy`/`manifestLoadPolicy` generosos (TTFB 20s, load 120s) pero no define:
- `maxBufferLength` / `backBufferLength` (default ~30s forward, 30s back) → en redes lentas el búfer se vacía antes de que llegue el siguiente segmento.
- `capLevelToPlayerSize`, `startLevel` → hls.js puede elegir el nivel más alto disponible aunque el dispositivo/red no lo soporte, generando stalls.
- `abrEwmaDefaultEstimate` / `abrBandwidthFactor` → estimación inicial de ancho de banda por defecto (1.5 Mbps?) puede sobreestimar y elegir calidad alta al inicio.

### 2. Calidad fija por preferencia del usuario, sin degradación automática
`quality.ts` (`elegirFuente`) elige la fuente que coincide con la calidad preferida o la primera. Si el usuario fuerza 1080p en red lenta, no hay fallback automático. El servidor respeta `preferredQuality` y cachea esa fuente; no hay negociación por ancho de banda.

### 3. Renovación de fuente agresiva / ticket caducado
`player-errors.ts`: al recibir 401/403/410 se renueva la fuente hasta 2 veces; sin renovación disponible, `startLoad` reintenta. Cada renovación recarga el manifiesto y resetea el búfer → pausa visible. El proxy de stream tiene TTL corto de ticket (contenedor menciona 10s por defecto en ciertos casos) → segmentos pueden caducar mid-playback.

### 4. Sin prefetch/prewarm de segmentos
No hay preload de los próximos segmentos ni `startLoad` anticipado; el primer segmento se pide solo tras `MANIFEST_PARSED`.

### 5. UX: indicador de buffering binario
`buffering` se enciende con `waiting`/`stalled` y se apaga con `canplay`/`playing`. No hay porcentaje de progreso del búfer ni degradación de calidad sugerida; el usuario ve "Cargando en búfer…" sin contexto.

### 6. Red/proxy
El stream pasa por el proxy de tickets; si el upstream es lento, el TTFB de 20s puede no bastar y los reintentos (4-6) generan ráfagas de peticiones. No hay caché de segmentos en el cliente ni service worker.

## Soluciones propuestas

### A. Ajustar hls.js (cliente) — bajo riesgo, alto impacto
En `attachHls`, añadir a la config:
```ts
maxBufferLength: 60,
backBufferLength: 30,
capLevelToPlayerSize: true,
startLevel: -1, // auto
abrEwmaDefaultEstimate: 500000, // 500 kbps inicial conservador
abrBandwidthFactor: 0.95,
fragLoadingTimeOut: 20000,
manifestLoadingTimeOut: 20000,
```
Y escuchar `Hls.Events.LEVEL_SWITCHED` para loguear; en `waiting` repetido, bajar nivel con `hls.currentLevel = Math.max(0, hls.currentLevel - 1)`.

### B. Degradación automática de calidad (cliente)
Contar eventos `waiting` consecutivos; tras 2, solicitar calidad inferior vía `renovarFuente` con `preferredQuality` reducido (1080→720→480→360). Restaurar calidad original cuando la red se estabilice (sin `waiting` por >30s).

### C. Servidor: extender TTL de ticket y cachear
- Aumentar TTL del ticket de stream (container) a ≥ duración típica de episodio o renovar transparente antes de caducar.
- Añadir headers `Cache-Control` en segmentos para permitir caché del navegador/CDN.
- Soportar `Range` requests para permitir seek sin re-descargar.

### D. UX
- Mostrar porcentaje de búfer (`bufferedS / durationS`) en la barra y en el mensaje "Cargando en búfer… {pct}%".
- Botón "Bajar calidad" visible durante buffering prolongado (>5s).
- Detectar `navigator.onLine === false` y mostrar "Sin conexión" en lugar de spinner infinito.
- Pre-cargar el siguiente episodio (prefetch de manifiesto) cuando queden <30s.

### E. Red
- Usar `fetch` con `priority: 'high'` para el manifiesto y `low` para segmentos futuros.
- Considerar Service Worker para cachear segmentos ya vistos (re-ver episodios sin red).

### F. Medición
- Instrumentar `waiting`/`stalled`/`playing` para contar stalls por sesión y correlacionar con nivel de calidad y ancho de banda estimado. Exportar métrica al servidor (`/api/metrics`) para priorizar.

## Prioridad de implementación
1. A (config hls.js) — 1 PR, impacto inmediato.
2. B (degradación automática) — 1 PR.
3. C (TTL/cache servidor) — requiere cambios en container/proxy.
4. D (UX) — incremental.
5. E/F — largo plazo.
