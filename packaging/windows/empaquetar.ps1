# Empaqueta RoNa para Windows x64 como carpeta portable y ZIP:
#   - rona-nativa.exe (cliente Qt 6 Quick/Multimedia/Network/Widgets)
#   - rona-servidor.exe (servidor Bun compilado con las migraciones incrustadas)
#   - DLL de Qt, plugins de plataforma/multimedia/TLS/imagenes y modulos QML
#   - runtime de Visual C++ y d3dcompiler, sin WebView2 ni motores web
#
# Uso:
#   powershell -File packaging\windows\empaquetar.ps1
#   powershell -File packaging\windows\empaquetar.ps1 -QtDir C:\Qt\6.8.3\msvc2022_64
[CmdletBinding()]
param(
    [string]$QtDir = '',
    [string]$Salida = ''
)

$ErrorActionPreference = 'Stop'

# SHA-256 con .NET directamente. `Get-FileHash` vive en un modulo de PowerShell que en el runner
# de GitHub Actions (Windows PowerShell lanzado desde pwsh) no se carga y el empaquetado moria
# al final, despues de generar el ZIP. [System.Security.Cryptography.SHA256] no depende de modulos.
function Get-RonaSha256 {
    param([Parameter(Mandatory = $true)][string]$Ruta)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $flujo = [System.IO.File]::OpenRead($Ruta)
    try {
        $bytes = $sha.ComputeHash($flujo)
    } finally {
        $flujo.Dispose()
        $sha.Dispose()
    }
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
. (Join-Path $raiz 'nativo\scripts\windows.ps1')
if (-not $QtDir) { $QtDir = Find-RonaQt }
if (-not $Salida) { $Salida = Join-Path $raiz 'dist' }

$paquete = Get-Content -LiteralPath (Join-Path $raiz 'package.json') -Raw | ConvertFrom-Json
$version = [string]$paquete.version
if (-not $version) { throw 'No pude leer la version de package.json.' }

$obra = Join-Path $raiz '.tmp\empaquetado-windows'
$appDir = Join-Path $obra "rona-$version-windows-x64"
if (Test-Path -LiteralPath $obra) { Remove-Item -LiteralPath $obra -Recurse -Force }
New-Item -ItemType Directory -Path $appDir -Force | Out-Null

Write-Host '==> Compilando cliente Qt'
$cliente = Invoke-RonaNativo -Qt $QtDir
Copy-Item -LiteralPath $cliente.Exe -Destination (Join-Path $appDir 'rona-nativa.exe') -Force

Write-Host '==> Compilando servidor Bun autocontenido (con migraciones incrustadas)'
$servidor = Join-Path $appDir 'rona-servidor.exe'
Push-Location $raiz
try {
    & bun build --compile packages/cli/src/index.ts --outfile $servidor --asset packages/catalog-store/src/migrations
    if ($LASTEXITCODE -ne 0) { throw "Fallo la compilacion del servidor ($LASTEXITCODE)." }
} finally {
    Pop-Location
}
if (-not (Test-Path -LiteralPath $servidor)) { throw "No se genero $servidor." }

Write-Host '==> Reuniendo Qt, plugins, QML y runtime'
if (-not $env:VCINSTALLDIR) {
    # windeployqt necesita VCINSTALLDIR para copiar el runtime de Visual C++;
    # sin ella avisa y deja el paquete dependiendo del sistema.
    $vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path -LiteralPath $vswhere) {
        $vs = & $vswhere -latest -products * -version '[17.0,18.0)' `
            -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
        if (-not $vs) {
            $vs = & $vswhere -latest -products * `
                -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
        }
        if ($vs) { $env:VCINSTALLDIR = (Join-Path $vs 'VC') + '\' }
    }
}
$windeploy = Join-Path $QtDir 'bin\windeployqt.exe'
if (-not (Test-Path -LiteralPath $windeploy)) { throw "Falta windeployqt.exe en $QtDir\bin." }
& $windeploy --release `
    --qmldir (Join-Path $raiz 'nativo\qml') `
    --dir $appDir `
    --no-translations `
    --no-opengl-sw `
    --no-compiler-runtime `
    (Join-Path $appDir 'rona-nativa.exe')
if ($LASTEXITCODE -ne 0) { throw "Fallo windeployqt ($LASTEXITCODE)." }

# En lugar de dejar un vc_redist.x64.exe que el usuario tendria que instalar,
# se copian las DLL del runtime VC++ junto al ejecutable (app-local).
if ($env:VCINSTALLDIR) {
    $vsRaiz = Split-Path ($env:VCINSTALLDIR.TrimEnd('\')) -Parent
    $redist = Join-Path $vsRaiz 'VC\Redist\MSVC'
    if (Test-Path -LiteralPath $redist) {
        $crt = Get-ChildItem -LiteralPath $redist -Recurse -Directory -Filter 'Microsoft.VC*.CRT' |
            Where-Object { $_.FullName -match '\\x64\\' } |
            Sort-Object FullName -Descending |
            Select-Object -First 1
        if ($crt) {
            Copy-Item -Path (Join-Path $crt.FullName '*.dll') -Destination $appDir -Force
        }
    }
}
if (-not (Test-Path -LiteralPath (Join-Path $appDir 'vcruntime140.dll'))) {
    throw 'No encontre el runtime VC++ x64 (vcruntime140.dll). Instala el componente C++ de Visual Studio.'
}
$redistInstalador = Join-Path $appDir 'vc_redist.x64.exe'
if (Test-Path -LiteralPath $redistInstalador) { Remove-Item -LiteralPath $redistInstalador -Force }

$leeme = @"
RoNa $version para Windows x64 (portable, sin WebView)

1. Descomprime esta carpeta completa.
2. Ejecuta rona-nativa.exe. No hace falta abrir rona-servidor.exe: la app lo
   arranca y lo cierra sola.
3. Si Windows SmartScreen avisa, el ejecutable no esta firmado. Puedes
   comprobarlo con el SHA-256 que acompana al ZIP.

Datos: la configuracion, la base de datos y la cache se guardan en las
carpetas de usuario de Windows (no dentro de este paquete).

Incluye Qt 6.8.3 (LGPLv3), FFmpeg a traves de Qt Multimedia y el servidor Bun.
No incluye WebView2, WebEngine, Tauri ni actualizador automatico.
"@
[System.IO.File]::WriteAllText((Join-Path $appDir 'LEEME.txt'), $leeme, (New-Object System.Text.UTF8Encoding($false)))

Write-Host '==> Comprobando que no se cuela ningun motor web'
$prohibidos = Get-ChildItem -LiteralPath $appDir -Recurse -File | Where-Object {
    $_.Name -match '(?i)(webview2|webengine|webkit|tauri|Qt6Web|opengl32sw)'
}
if ($prohibidos) {
    $nombres = ($prohibidos | ForEach-Object { $_.FullName }) -join "`n"
    throw "El paquete contiene archivos prohibidos:`n$nombres"
}

$tamano = (Get-ChildItem -LiteralPath $appDir -Recurse -File | Measure-Object -Property Length -Sum).Sum
$archivos = (Get-ChildItem -LiteralPath $appDir -Recurse -File | Measure-Object).Count
Write-Host ("==> Carpeta: {0} archivos, {1:N1} MB" -f $archivos, ($tamano / 1MB))

New-Item -ItemType Directory -Path $Salida -Force | Out-Null
$zip = Join-Path $Salida "rona-$version-windows-x64.zip"
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
Write-Host '==> Generando ZIP'
Compress-Archive -LiteralPath $appDir -DestinationPath $zip -CompressionLevel Optimal
if (-not (Test-Path -LiteralPath $zip)) { throw "No se genero $zip." }

$hash = Get-RonaSha256 -Ruta $zip
$linea = "$hash  rona-$version-windows-x64.zip"
[System.IO.File]::WriteAllText((Join-Path $Salida 'SHA256SUMS-windows.txt'), $linea + "`n", (New-Object System.Text.UTF8Encoding($false)))

$zipMb = (Get-Item -LiteralPath $zip).Length / 1MB
Write-Host ("Listo: {0} ({1:N1} MB)" -f $zip, $zipMb)
Write-Host "SHA-256: $hash"
Write-Host "Carpeta de trabajo: $appDir"
