# Puts the Studio's Modal token (GPU jobs) into Railway and the local .env,
# without showing it. Rye runs this after making a token at
# https://modal.com/settings/tokens (or with `modal token new`).
#
#   powershell -ExecutionPolicy Bypass -File scripts\set-modal-keys.ps1
#
# Optional: an Auphonic key for bad rooms, from https://auphonic.com/accounts/settings/#api-key

$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
Set-Location $studio
$service = 'divine-union-studio'
$names = @('MODAL_WORKSPACE', 'MODAL_TOKEN_ID', 'MODAL_TOKEN_SECRET', 'MODAL_PROXY_TOKEN_ID', 'MODAL_PROXY_TOKEN_SECRET', 'AUPHONIC_API_KEY')

railway whoami *> $null
if ($LASTEXITCODE -ne 0) { railway login }

$envPath = Join-Path $studio '.env'
$lines = @()
if (Test-Path $envPath) { $lines = @(Get-Content $envPath) }

foreach ($name in $names) {
  $secure = Read-Host "Paste $name, or type c to use the clipboard (Enter to skip)" -AsSecureString
  $plain = [System.Net.NetworkCredential]::new('', $secure).Password
  if ($plain -eq 'c') { $plain = (Get-Clipboard -Raw); Set-Clipboard -Value ' ' }
  if ([string]::IsNullOrWhiteSpace($plain)) { Write-Host "  skipped $name"; continue }
  $plain = $plain.Trim()
  railway variable set "$name=$plain" --service $service --skip-deploys *> $null
  if ($LASTEXITCODE -ne 0) { Write-Host "  Railway refused $name."; exit 1 }
  $lines = @($lines | Where-Object { $_ -notmatch "^$name=" }) + "$name=$plain"
  $plain = $null
  Write-Host "  set $name"
}
[System.IO.File]::WriteAllLines($envPath, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))
Write-Host 'Done. Tell Claude Code: "modal set" (names only).'
