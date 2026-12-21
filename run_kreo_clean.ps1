# PowerShell script to clean stale KREO locks and launch the app
# ---------------------------------------------------------------
# 1. Terminate any stray Electron/KREO processes that may hold locks
Get-Process -Name electron, kreo -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 500

# 2. Remove all singleton lock files from both kreo and KREO
$lockFiles = @(
    "$env:APPDATA\kreo\lockfile",
    "$env:APPDATA\kreo\SingletonLock",
    "$env:APPDATA\kreo\SingletonSocket",
    "$env:APPDATA\kreo\SingletonCookie",
    "$env:APPDATA\KREO\lockfile",
    "$env:APPDATA\KREO\SingletonLock",
    "$env:APPDATA\KREO\SingletonSocket",
    "$env:APPDATA\KREO\SingletonCookie"
)

foreach ($f in $lockFiles) {
    if (Test-Path $f) {
        Write-Host "Removing stale lock file: $f"
        Remove-Item $f -Force -Recurse -ErrorAction SilentlyContinue
    }
}

# 3. Launch KREO via npm (rebuilds and starts Electron process)
Write-Host "Starting KREO with Neural Voice Uplink..."
npm run start
