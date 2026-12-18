# Sets the Studio's provider keys in Railway and in the local .env, without
# showing them on screen. Rye runs this himself; Claude never sees the values.
#
#   powershell -ExecutionPolicy Bypass -File scripts\set-provider-keys.ps1
#
# At each prompt: paste the key (nothing shows while you paste; that's normal)
# and press Enter, or copy the key first and type c then Enter to read it from
# the clipboard (the clipboard is cleared after). Press Enter alone to skip.
# The keys take effect on the service's next deploy.

$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
Set-Location $studio
$service = 'divine-union-studio'
$names = @('REPLICATE_API_TOKEN', 'FAL_KEY', 'GEMINI_API_KEY', 'ELEVENLABS_API_KEY')

# 1. Railway sign-in and project check
railway whoami *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Signing in to Railway (a browser window opens)...'
    railway login
}
Write-Host ''
railway status
$ok = Read-Host 'Is the project above "Divine-Union-Studio"? (y/n)'
if ($ok -ne 'y') {
    Write-Host 'Run "railway link" in this folder, pick Divine-Union-Studio, then run this script again.'
    exit 1
}

# 2. Read each key hidden, set it in Railway, and keep it for .env
$envPath = Join-Path $studio '.env'
$lines = @()
if (Test-Path $envPath) { $lines = @(Get-Content $envPath) }

foreach ($name in $names) {
    $secure = Read-Host "Paste $name, or type c to use the clipboard (Enter to skip)" -AsSecureString
    $plain = [System.Net.NetworkCredential]::new('', $secure).Password
    if ($plain -eq 'c') {
        $plain = (Get-Clipboard -Raw)
        Set-Clipboard -Value ' '   # clear the key off the clipboard
    }
    if ([string]::IsNullOrWhiteSpace($plain)) { Write-Host "  skipped $name"; continue }
    $plain = $plain.Trim()
    railway variable set "$name=$plain" --service $service --skip-deploys *> $null
    if ($LASTEXITCODE -ne 0) { Write-Host "  Railway refused $name. Check the project link and try again."; exit 1 }
    $lines = @($lines | Where-Object { $_ -notmatch "^$name=" }) + "$name=$plain"
    $plain = $null
    Write-Host "  set $name"
}

# 3. Local .env (git-ignored), written without a byte-order mark
[System.IO.File]::WriteAllLines($envPath, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))

# 4. Confirm by name only
Write-Host ''
Write-Host 'Railway now has these provider variables (names only):'
$vars = railway variable list --service $service --json | ConvertFrom-Json
$vars.PSObject.Properties.Name | Where-Object { $names -contains $_ } | ForEach-Object { Write-Host "  $_" }
Write-Host ''
Write-Host 'Done. Tell Claude Code: "keys set" (names only, never values).'
