# Utilidades compartidas por los scripts de Windows del cliente nativo.
# Solo ASCII: Windows PowerShell 5.1 lee los .ps1 sin BOM con la pagina de
# codigos local, y los acentos romperian cadenas y rutas.

function Find-RonaQt {
    param([string]$QtDir = '')

    $candidatos = New-Object System.Collections.Generic.List[string]
    if ($QtDir) { $candidatos.Add($QtDir) }
    if ($env:QT_ROOT_DIR) { $candidatos.Add($env:QT_ROOT_DIR) }
    if ($env:QTDIR) { $candidatos.Add($env:QTDIR) }

    foreach ($base in @('C:\Qt', (Join-Path $env:USERPROFILE 'Qt'))) {
        if (Test-Path -LiteralPath $base -PathType Container) {
            $versiones = Get-ChildItem -LiteralPath $base -Directory | Sort-Object Name -Descending
            foreach ($version in $versiones) {
                $msvc = Join-Path $version.FullName 'msvc2022_64'
                if (Test-Path -LiteralPath $msvc -PathType Container) { $candidatos.Add($msvc) }
            }
        }
    }

    foreach ($candidato in $candidatos) {
        if (-not $candidato) { continue }
        $ruta = [System.IO.Path]::GetFullPath($candidato).TrimEnd('\')
        if ((Test-Path -LiteralPath (Join-Path $ruta 'bin\qmake.exe')) -and
            (Test-Path -LiteralPath (Join-Path $ruta 'lib\cmake\Qt6\Qt6Config.cmake'))) {
            return $ruta
        }
    }

    throw "No se encontro Qt 6.8+ para MSVC x64. Pasa -QtDir o define QT_ROOT_DIR (por ejemplo C:\Qt\6.8.3\msvc2022_64)."
}

function Find-RonaCMake {
    $enPath = Get-Command cmake.exe -ErrorAction SilentlyContinue
    if ($enPath) { return $enPath.Source }

    $vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path -LiteralPath $vswhere) {
        $instalaciones = & $vswhere -all -products * -format json | ConvertFrom-Json
        foreach ($instalacion in $instalaciones) {
            $ruta = Join-Path $instalacion.installationPath 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe'
            if (Test-Path -LiteralPath $ruta) { return $ruta }
        }
    }

    foreach ($ruta in @(
        'C:\Program Files\CMake\bin\cmake.exe',
        'C:\Program Files (x86)\CMake\bin\cmake.exe'
    )) {
        if (Test-Path -LiteralPath $ruta) { return $ruta }
    }

    throw "No se encontro cmake.exe. Instala CMake o las herramientas de C++ de Visual Studio."
}

function Get-RonaGenerator {
    $vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path -LiteralPath $vswhere) {
        $vs2022 = & $vswhere -version '[17.0,18.0)' -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
        if ($vs2022) { return 'Visual Studio 17 2022' }
        $vs2026 = & $vswhere -version '[18.0,19.0)' -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
        if ($vs2026) { return 'Visual Studio 18 2026' }
    }
    throw "No se encontro Visual Studio con el compilador C++ x64 (MSVC)."
}

function Invoke-RonaNativo {
    param([string]$Qt = '')

    if (-not $Qt) { $Qt = Find-RonaQt }
    $cmake = Find-RonaCMake
    $generador = Get-RonaGenerator
    $raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
    $origen = Join-Path $raiz 'nativo'
    $build = Join-Path $origen 'build'

    Write-Host "==> Qt: $Qt"
    Write-Host "==> Generador: $generador"
    & $cmake -S $origen -B $build -G $generador -A x64 `
        "-DCMAKE_PREFIX_PATH=$Qt" `
        -DRONA_PRUEBAS_NATIVAS=ON
    if ($LASTEXITCODE -ne 0) { throw "Fallo la configuracion de CMake ($LASTEXITCODE)." }

    & $cmake --build $build --config Release --parallel
    if ($LASTEXITCODE -ne 0) { throw "Fallo la compilacion ($LASTEXITCODE)." }

    $exe = Join-Path $build 'rona-nativa.exe'
    if (-not (Test-Path -LiteralPath $exe)) { throw "No se genero $exe." }
    Write-Host "==> Cliente: $exe"
    return [pscustomobject]@{ Raiz = $raiz; Build = $build; Exe = $exe; Qt = $Qt }
}
