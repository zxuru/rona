# Prepara un entorno temporal con proveedores de prueba y ejecuta todas las
# pruebas nativas en Windows, igual que ejecutar.sh hace en Linux.
[CmdletBinding()]
param(
    [string]$BuildDir = '',
    [string]$QtDir = ''
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '..\scripts\windows.ps1')

if (-not $QtDir) { $QtDir = Find-RonaQt }
if (-not $BuildDir) { $BuildDir = Join-Path (Resolve-Path (Join-Path $PSScriptRoot '..')).Path 'build' }
$BuildDir = [System.IO.Path]::GetFullPath($BuildDir)
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$base = Join-Path $raiz '.tmp\nativo-prueba'

if (Test-Path -LiteralPath $base) { Remove-Item -LiteralPath $base -Recurse -Force }
foreach ($sub in @('config\providers', 'data', 'cache')) {
    New-Item -ItemType Directory -Path (Join-Path $base $sub) -Force | Out-Null
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
$fixture = @'
import { createFixtureProvider } from '@rona/providers-fixture'
export default createFixtureProvider({})
'@
$prueba = @'
const upstream = process.env.RONA_PRUEBA_UPSTREAM

export default {
  id: 'prueba',
  name: 'Proveedor de integraci\u00f3n',
  apiVersion: '1',
  capabilities: { search: true, sub: true, dub: false, trending: false, feed: false },
  async search() {
    return [{
      ref: { providerId: 'prueba', value: 'titulo-prueba' },
      title: 'T\u00edtulo de prueba',
      coverUrl: `${upstream}/portada.png`,
      year: 2024,
      kind: 'tv',
      format: 'series',
    }]
  },
  async getAnime(ref) {
    return {
      ref,
      title: 'T\u00edtulo de prueba',
      coverUrl: `${upstream}/portada.png`,
      year: 2024,
      kind: 'tv',
      format: 'series',
      synopsis: 'Ficha del proveedor de integraci\u00f3n.',
      status: 'finished',
      episodeCount: 1,
      genres: ['Drama'],
      studios: ['Estudio Prueba'],
    }
  },
  async getEpisodes(ref) {
    return [{
      ref: { providerId: 'prueba', value: 'titulo-prueba#1' },
      animeRef: ref,
      number: 1,
      title: 'Episodio 1',
      durationS: 1440,
      mode: 'sub',
    }]
  },
  async resolveStream() {
    return [
      {
        url: `${upstream}/roto/master.m3u8`,
        kind: 'hls',
        quality: '1080p',
        subtitles: [
          { lang: 'es', label: 'Espa\u00f1ol (VTT)', url: `${upstream}/subs/es.vtt`, format: 'vtt', default: true },
          { lang: 'es', label: 'Espa\u00f1ol (ASS)', url: `${upstream}/subs/es.ass`, format: 'ass' },
        ],
      },
      {
        url: `${upstream}/video/master.m3u8`,
        kind: 'hls',
        quality: '720p',
        subtitles: [
          { lang: 'es', label: 'Espa\u00f1ol (SRT)', url: `${upstream}/subs/es.srt`, format: 'srt' },
        ],
      },
      {
        url: `${upstream}/video.mp4`,
        kind: 'file',
        quality: '480p',
        subtitles: [],
      },
    ]
  },
}
'@
[System.IO.File]::WriteAllText((Join-Path $base 'config\providers\fixture.ts'), $fixture, $utf8)
[System.IO.File]::WriteAllText((Join-Path $base 'config\providers\prueba.ts'), $prueba, $utf8)

$env:RONA_RAIZ = $raiz
$env:RONA_CONFIG_DIR = Join-Path $base 'config'
$env:RONA_DATA_DIR = Join-Path $base 'data'
$env:RONA_CACHE_DIR = Join-Path $base 'cache'
$env:RONA_ALLOW_LOOPBACK = '1'
$env:RONA_ANILIST_OFFLINE = '1'
$env:RONA_ANISKIP_OFFLINE = '1'
$env:RONA_NATIVA_URL = $null
$env:RONA_SERVIDOR = $null
$env:RONA_LOCKED = $null
$env:QT_QPA_PLATFORM = 'offscreen'
$env:QT_FORCE_STDERR_LOGGING = '1'
$env:PATH = (Join-Path $QtDir 'bin') + ';' + $env:PATH

$pruebas = @(
    'prueba-integracion',
    'prueba-reproductor',
    'prueba-inicio',
    'prueba-buscar',
    'prueba-pantallas',
    'prueba-escritorio',
    'prueba-api',
    'prueba-consumo',
    'prueba-servidor'
)

foreach ($nombre in $pruebas) {
    $exe = Join-Path $BuildDir ($nombre + '.exe')
    if (-not (Test-Path -LiteralPath $exe)) { throw "Falta $exe; compila primero con construir.ps1." }
    Write-Host "==> $nombre"
    $codigo = 0
    $lanzado = $false
    $salida = Join-Path $base ("salida-" + $nombre + ".log")
    $errores = Join-Path $base ("errores-" + $nombre + ".log")
    # Smart App Control puede bloquear un instante un .exe recien enlazado; se
    # reintenta solo si Windows impide lanzarlo. Un fallo de la prueba no se repite.
    for ($intento = 0; $intento -lt 8 -and -not $lanzado; $intento++) {
        try {
            $proceso = Start-Process -FilePath $exe -NoNewWindow -Wait -PassThru `
                -RedirectStandardOutput $salida -RedirectStandardError $errores
            $codigo = $proceso.ExitCode
            $lanzado = $true
        } catch {
            if ($intento -eq 7) { throw }
            Start-Sleep -Milliseconds 1500
        }
    }
    if (Test-Path -LiteralPath $salida) { Get-Content -LiteralPath $salida }
    if (Test-Path -LiteralPath $errores) { Get-Content -LiteralPath $errores }
    if ($codigo -ne 0) {
        throw "$nombre termino con codigo $codigo"
    }
}

Write-Host "==> Todas las pruebas nativas pasaron en Windows."
