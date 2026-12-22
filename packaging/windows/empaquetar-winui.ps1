# Empaqueta RoNa para Windows x64 con el cliente WinUI 3 como carpeta portable, ZIP y
# autoextraible .exe de un solo archivo:
#   - Rona.exe con .NET 10 y Windows App SDK 2.7 autocontenidos (no hace falta instalar
#     el SDK, el runtime de .NET ni el Windows App Runtime en el equipo destino)
#   - rona-servidor.exe (servidor Bun compilado con las migraciones incrustadas)
#   - Assets/AppIcon.ico y AppIcon.png oficiales de RoNa
#   - rona-<version>-winui-windows-x64-autoextraible.exe: lleva el ZIP dentro, se extrae
#     en %LOCALAPPDATA%\Programs\RoNa\<version> y abre Rona.exe (doble clic y listo)
#
# Uso:
#   powershell -File packaging\windows\empaquetar-winui.ps1
#   powershell -File packaging\windows\empaquetar-winui.ps1 -Salida C:\carpeta
[CmdletBinding()]
param(
    [string]$Salida = '',
    [switch]$SinReadyToRun
)

$ErrorActionPreference = 'Stop'

# SHA-256 con .NET directamente: Get-FileHash depende de un modulo que en el
# runner de GitHub Actions (Windows PowerShell lanzado desde pwsh) no siempre carga.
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
if (-not $Salida) { $Salida = Join-Path $raiz 'dist' }

$paquete = Get-Content -LiteralPath (Join-Path $raiz 'package.json') -Raw | ConvertFrom-Json
$version = [string]$paquete.version
if (-not $version) { throw 'No pude leer la version de package.json.' }

$dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
if ($null -eq $dotnet) { throw 'No encuentro dotnet. Instala el SDK de .NET 10.' }
$bun = Get-Command bun -ErrorAction SilentlyContinue
if ($null -eq $bun) { throw 'No encuentro bun en el PATH. Instala Bun.' }

$obra = Join-Path $raiz ".tmp\empaquetado-winui-$version"
$appDir = Join-Path $obra "rona-$version-winui-windows-x64"
if (Test-Path -LiteralPath $obra) { Remove-Item -LiteralPath $obra -Recurse -Force }
New-Item -ItemType Directory -Path $appDir -Force | Out-Null

Write-Host '==> Publicando el cliente WinUI 3 autocontenido (win-x64)'
$r2r = if ($SinReadyToRun) { 'false' } else { 'true' }
# La version publicada manda: el .exe y la pantalla de Ajustes deben decir la
# version del ZIP (y no la que quedo escrita en el .csproj). La comprobacion de
# actualizaciones compara esta version con la del tag de GitHub.
$coincidenciaVersion = [regex]::Match($version, '^\d+(\.\d+){0,3}')
if (-not $coincidenciaVersion.Success) { throw "Version no valida: $version" }
$partesVersionAssembly = @($coincidenciaVersion.Value -split '\.')
while ($partesVersionAssembly.Count -lt 4) { $partesVersionAssembly += '0' }
$versionAssembly = ($partesVersionAssembly | Select-Object -First 4) -join '.'
$argumentos = @(
    'publish', (Join-Path $raiz 'nativo-win\RonaWin.csproj'),
    '-c', 'Release',
    '-p:Platform=x64',
    '-r', 'win-x64',
    '--self-contained', 'true',
    '-p:WindowsAppSDKSelfContained=true',
    "-p:Version=$version",
    "-p:FileVersion=$versionAssembly",
    "-p:InformationalVersion=$version",
    "-p:PublishReadyToRun=$r2r",
    '-o', $appDir,
    '--nologo'
)
& $dotnet.Source @argumentos
if ($LASTEXITCODE -ne 0) { throw "Fallo dotnet publish ($LASTEXITCODE)." }
if (-not (Test-Path -LiteralPath (Join-Path $appDir 'Rona.exe'))) { throw 'No se genero Rona.exe.' }

Write-Host '==> Compilando el servidor Bun autocontenido (con migraciones incrustadas)'
$servidor = Join-Path $appDir 'rona-servidor.exe'
Push-Location $raiz
try {
    & $bun.Source build --compile packages/cli/src/index.ts --outfile $servidor --asset packages/catalog-store/src/migrations
    if ($LASTEXITCODE -ne 0) { throw "Fallo la compilacion del servidor ($LASTEXITCODE)." }
} finally {
    Pop-Location
}
if (-not (Test-Path -LiteralPath $servidor)) { throw "No se genero $servidor." }

# Runtime VC++ app-local: Windows App SDK y .NET lo usan y no viene en el publish.
if (-not $env:VCINSTALLDIR) {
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

# Restos de compilacion que no deben viajar en el ZIP.
foreach ($patron in @('*.pdb', '*.log')) {
    Get-ChildItem -LiteralPath $appDir -Recurse -File -Filter $patron -ErrorAction SilentlyContinue |
        Remove-Item -Force -ErrorAction SilentlyContinue
}

Write-Host '==> Comprobando el contenido del paquete'
$obligatorios = @(
    'Rona.exe',
    'rona-servidor.exe',
    'Assets\AppIcon.ico',
    'Assets\AppIcon.png',
    'Rona.pri',
    'coreclr.dll',
    'Microsoft.WindowsAppRuntime.dll',
    'Microsoft.ui.xaml.dll',
    'vcruntime140.dll',
    'msvcp140.dll'
)
foreach ($rel in $obligatorios) {
    if (-not (Test-Path -LiteralPath (Join-Path $appDir $rel))) {
        throw "Falta $rel en el paquete WinUI."
    }
}

$icoFuente = Join-Path $raiz 'nativo-win\Assets\AppIcon.ico'
$icoPaquete = Join-Path $appDir 'Assets\AppIcon.ico'
$hashFuente = Get-RonaSha256 -Ruta $icoFuente
$hashPaquete = Get-RonaSha256 -Ruta $icoPaquete
if ($hashFuente -ne $hashPaquete) {
    throw "El icono del paquete ($hashPaquete) no coincide con nativo-win\Assets\AppIcon.ico ($hashFuente)."
}
$pngFuente = Join-Path $raiz 'nativo-win\Assets\AppIcon.png'
$hashPngFuente = Get-RonaSha256 -Ruta $pngFuente
$hashPngPaquete = Get-RonaSha256 -Ruta (Join-Path $appDir 'Assets\AppIcon.png')
if ($hashPngFuente -ne $hashPngPaquete) {
    throw "El icono PNG del paquete ($hashPngPaquete) no coincide con nativo-win\Assets\AppIcon.png ($hashPngFuente)."
}

Add-Type -AssemblyName System.Drawing
$iconoExe = [System.Drawing.Icon]::ExtractAssociatedIcon((Join-Path $appDir 'Rona.exe'))
if ($null -eq $iconoExe) { throw 'Rona.exe no lleva icono incrustado.' }
$iconoExe.Dispose()

$leeme = @"
RoNa $version para Windows x64 (cliente WinUI 3, portable)

1. Descomprime esta carpeta completa.
2. Ejecuta Rona.exe. No hace falta abrir rona-servidor.exe: la app lo
   arranca y lo cierra sola.
3. No necesitas instalar .NET, el SDK de .NET, Bun ni el Windows App Runtime:
   todo lo que usa la app viaja dentro de esta carpeta.
4. Si Windows SmartScreen avisa, el ejecutable no esta firmado. Puedes
   comprobarlo con el SHA-256 que acompana al ZIP.
5. Si descargaste el .exe autoextraible, no hace falta descomprimir este ZIP:
   al abrirlo se extrae solo en %LOCALAPPDATA%\Programs\RoNa\$version y abre
   Rona.exe. En los siguientes arranques lo reutiliza y abre la app directamente.

Datos: la configuracion, la base de datos, las descargas y la cache se guardan
en las carpetas de usuario de Windows (no dentro de este paquete).

El icono oficial de RoNa (Assets\AppIcon.ico y AppIcon.png) viaja junto al
ejecutable y la ventana lo carga al arrancar.

Incluye .NET 10, Windows App SDK 2.7, el servidor Bun y las migraciones.
No es el cliente Qt (rona-nativa.exe) ni usa WebView2 para la interfaz.
"@
[System.IO.File]::WriteAllText((Join-Path $appDir 'LEEME.txt'), $leeme, (New-Object System.Text.UTF8Encoding($false)))

$tamano = (Get-ChildItem -LiteralPath $appDir -Recurse -File | Measure-Object -Property Length -Sum).Sum
$archivos = (Get-ChildItem -LiteralPath $appDir -Recurse -File | Measure-Object).Count
Write-Host ("==> Carpeta: {0} archivos, {1:N1} MB" -f $archivos, ($tamano / 1MB))

New-Item -ItemType Directory -Path $Salida -Force | Out-Null
$nombreZip = "rona-$version-winui-windows-x64.zip"
$zip = Join-Path $Salida $nombreZip
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
Write-Host '==> Generando ZIP'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($appDir, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $true)
if (-not (Test-Path -LiteralPath $zip)) { throw "No se genero $zip." }

$hash = Get-RonaSha256 -Ruta $zip

Write-Host '==> Generando el autoextraible .exe (ZIP incrustado)'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) {
    throw 'No encuentro csc.exe de .NET Framework 4.x para compilar el autoextraible.'
}
$fw = Split-Path $csc -Parent
foreach ($assembly in @('mscorlib.dll', 'System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.IO.Compression.dll')) {
    if (-not (Test-Path -LiteralPath (Join-Path $fw $assembly))) {
        throw "Falta $assembly en $fw para compilar el autoextraible."
    }
}
$fuenteStub = Join-Path $raiz 'packaging\windows\autoextraible\RonaAutoextraible.cs'
if (-not (Test-Path -LiteralPath $fuenteStub)) { throw "No encuentro $fuenteStub." }
$fuenteLanzador = Join-Path $raiz 'packaging\windows\autoextraible\RonaIniciar.cs'
if (-not (Test-Path -LiteralPath $fuenteLanzador)) { throw "No encuentro $fuenteLanzador." }

$coincidencia = [regex]::Match($version, '^\d+(\.\d+){0,3}')
if (-not $coincidencia.Success) { throw "Version no valida para el autoextraible: $version" }
$partesVersion = @($coincidencia.Value -split '\.')
while ($partesVersion.Count -lt 4) { $partesVersion += '0' }
$versionAssembly = $partesVersion -join '.'
$fuenteVersion = Join-Path $obra 'RonaAutoextraible.Version.cs'
$codigoVersion = @"
[assembly: System.Reflection.AssemblyCompany("RoNa")]
[assembly: System.Reflection.AssemblyVersion("$versionAssembly")]
[assembly: System.Reflection.AssemblyFileVersion("$versionAssembly")]
[assembly: System.Reflection.AssemblyInformationalVersion("$version")]
namespace RonaAutoextraible { internal static class RonaGenerado { public const string Version = "$version"; } }
"@
[System.IO.File]::WriteAllText($fuenteVersion, $codigoVersion, (New-Object System.Text.UTF8Encoding($false)))

# Lanzador estable: los accesos directos apuntan a el, no a una version concreta, para que
# sigan funcionando cuando la limpieza borre la carpeta de la version anterior.
$lanzadorExe = Join-Path $obra 'Iniciar RoNa.exe'
$argumentosLanzador = @(
    '/nologo', '/noconfig', '/target:winexe', '/platform:x64', '/optimize+',
    "/win32icon:$icoFuente",
    "/r:$(Join-Path $fw 'mscorlib.dll')",
    "/r:$(Join-Path $fw 'System.dll')",
    "/r:$(Join-Path $fw 'System.Windows.Forms.dll')",
    "/out:$lanzadorExe",
    $fuenteLanzador,
    $fuenteVersion
)
& $csc @argumentosLanzador
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $lanzadorExe)) {
    throw "No se pudo generar el lanzador de RoNa ($LASTEXITCODE)."
}

$nombreExe = "rona-$version-winui-windows-x64-autoextraible.exe"
$autoextraible = Join-Path $Salida $nombreExe
if (Test-Path -LiteralPath $autoextraible) { Remove-Item -LiteralPath $autoextraible -Force }
$argumentosCsc = @(
    '/nologo', '/noconfig', '/target:winexe', '/platform:x64', '/optimize+',
    "/win32icon:$icoFuente",
    "/resource:$zip,RonaPayload.zip",
    "/resource:$lanzadorExe,IniciarRoNa.exe",
    "/resource:$pngFuente,RonaIcono.png",
    "/r:$(Join-Path $fw 'mscorlib.dll')",
    "/r:$(Join-Path $fw 'System.dll')",
    "/r:$(Join-Path $fw 'System.Core.dll')",
    "/r:$(Join-Path $fw 'System.Drawing.dll')",
    "/r:$(Join-Path $fw 'System.Windows.Forms.dll')",
    "/r:$(Join-Path $fw 'System.IO.Compression.dll')",
    "/out:$autoextraible",
    $fuenteStub,
    $fuenteVersion
)
& $csc @argumentosCsc
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $autoextraible)) {
    throw "No se pudo generar el autoextraible ($LASTEXITCODE)."
}
$hashExe = Get-RonaSha256 -Ruta $autoextraible

$lineas = @("$hash  $nombreZip", "$hashExe  $nombreExe") -join "`n"
[System.IO.File]::WriteAllText((Join-Path $Salida 'SHA256SUMS-winui-windows.txt'), $lineas + "`n", (New-Object System.Text.UTF8Encoding($false)))

$zipMb = (Get-Item -LiteralPath $zip).Length / 1MB
$exeMb = (Get-Item -LiteralPath $autoextraible).Length / 1MB
Write-Host ("Listo ZIP: {0} ({1:N1} MB) SHA-256: {2}" -f $zip, $zipMb, $hash)
Write-Host ("Listo autoextraible: {0} ({1:N1} MB) SHA-256: {2}" -f $autoextraible, $exeMb, $hashExe)
Write-Host "Carpeta de trabajo: $appDir"
