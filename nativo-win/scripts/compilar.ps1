param(
    [string]$Configuracion = 'Debug',
    [string]$Plataforma = 'x64'
)

$ErrorActionPreference = 'Stop'

$dotnet = $env:DOTNET
if ([string]::IsNullOrWhiteSpace($dotnet)) {
    $cmd = Get-Command dotnet -ErrorAction SilentlyContinue
    if ($null -ne $cmd) {
        $dotnet = $cmd.Source
    } elseif (-not [string]::IsNullOrWhiteSpace($env:DOTNET_ROOT) -and
              (Test-Path (Join-Path $env:DOTNET_ROOT 'dotnet.exe'))) {
        $dotnet = Join-Path $env:DOTNET_ROOT 'dotnet.exe'
    } else {
        throw 'No encuentro el SDK de .NET 10. Instálalo o define DOTNET_ROOT.'
    }
}

$proyecto = Join-Path $PSScriptRoot '..\RonaWin.csproj'
& $dotnet build $proyecto -c $Configuracion -p:Platform=$Plataforma
exit $LASTEXITCODE
