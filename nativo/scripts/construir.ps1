# Compila el cliente nativo de RoNa en Windows con MSVC y Qt 6.
# Uso:
#   nativo\scripts\construir.ps1                 # compila en Release
#   nativo\scripts\construir.ps1 -Pruebas        # compila y ejecuta pruebas
#   nativo\scripts\construir.ps1 -Ejecutar       # compila y abre la ventana
#   nativo\scripts\construir.ps1 -QtDir C:\Qt\6.8.3\msvc2022_64
[CmdletBinding()]
param(
    [string]$QtDir = '',
    [switch]$Pruebas,
    [switch]$Ejecutar,
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$Argumentos = @()
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'windows.ps1')

$resultado = Invoke-RonaNativo -Qt $QtDir

if ($Pruebas) {
    & (Join-Path $PSScriptRoot '..\pruebas\ejecutar.ps1') -BuildDir $resultado.Build -QtDir $resultado.Qt
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if ($Ejecutar) {
    $env:PATH = (Join-Path $resultado.Qt 'bin') + ';' + $env:PATH
    & $resultado.Exe @Argumentos
    exit $LASTEXITCODE
}
