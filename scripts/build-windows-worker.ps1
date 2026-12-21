param([string]$Configuration = 'Release')
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskSdk = Join-Path $taskRoot '.tools/dotnet/dotnet.exe'
if (!(Test-Path -LiteralPath $taskSdk)) {
    $taskSdk = (Get-Command dotnet -ErrorAction Stop).Source
}
$env:DOTNET_CLI_HOME = Join-Path $taskRoot '.tools/dotnet-home'
$env:NUGET_PACKAGES = Join-Path $taskRoot '.tools/nuget'
$env:DOTNET_SKIP_FIRST_TIME_EXPERIENCE = '1'
$env:DOTNET_GENERATE_ASPNET_CERTIFICATE = 'false'
& $taskSdk publish (Join-Path $taskRoot 'native/Kreo.WindowsWorker') -c $Configuration -r win-x64 --self-contained true -o (Join-Path $taskRoot 'resources/windows-worker') --nologo
if ($LASTEXITCODE -ne 0) { throw "Windows worker publish failed ($LASTEXITCODE)" }
