# Puts the Studio's Modal tokens (GPU jobs) into Railway and the local .env,
# without showing them. Rye runs this with the two Modal token dialogs open.
#
#   powershell -ExecutionPolicy Bypass -File scripts\set-modal-keys.ps1
#
# Prompts, in order (press Enter to skip any):
#   1. API token: copy the whole "modal token set --token-id ... --token-secret ..."
#      line from the API token dialog, then type c. Both values are read from it.
#      (Or paste just the token ID, and the secret at the next prompt.)
#   2. Proxy token ID: Copy next to "Token ID" in the proxy token dialog, type c.
#   3. Proxy token secret: Copy next to "Token Secret", type c.
#   4. Optional Auphonic API key.
# MODAL_WORKSPACE (rieki777) is already set.

$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
Set-Location $studio
$service = 'divine-union-studio'

railway whoami *> $null
if ($LASTEXITCODE -ne 0) { railway login }

$envPath = Join-Path $studio '.env'
$script:lines = @()
if (Test-Path $envPath) { $script:lines = @(Get-Content $envPath) }

function Read-Secret([string]$label) {
  $secure = Read-Host "Paste $label, or type c to use the clipboard (Enter to skip)" -AsSecureString
  $plain = [System.Net.NetworkCredential]::new('', $secure).Password
  if ($plain -eq 'c') { $plain = (Get-Clipboard -Raw); Set-Clipboard -Value ' ' }
  if ([string]::IsNullOrWhiteSpace($plain)) { return $null }
  return $plain.Trim()
}

function Save([string]$name, [string]$value) {
  railway variable set "$name=$value" --service $service --skip-deploys *> $null
  if ($LASTEXITCODE -ne 0) { Write-Host "  Railway refused $name."; exit 1 }
  $script:lines = @($script:lines | Where-Object { $_ -notmatch "^$name=" }) + "$name=$value"
  Write-Host "  set $name"
}

# 1. API token (the whole command line, or just the ID)
$v = Read-Secret 'the API token line (or token ID)'
if ($v) {
  if ($v -match '--token-id\s+(\S+)\s+--token-secret\s+(\S+)') {
    Save 'MODAL_TOKEN_ID' $Matches[1]
    Save 'MODAL_TOKEN_SECRET' $Matches[2]
  } else {
    Save 'MODAL_TOKEN_ID' $v
    $s = Read-Secret 'the API token secret'
    if ($s) { Save 'MODAL_TOKEN_SECRET' $s } else { Write-Host '  skipped MODAL_TOKEN_SECRET' }
  }
} else { Write-Host '  skipped the API token' }

# 2-4. Proxy token ID, proxy token secret, Auphonic
foreach ($pair in @(@('MODAL_PROXY_TOKEN_ID', 'the proxy token ID'), @('MODAL_PROXY_TOKEN_SECRET', 'the proxy token secret'), @('AUPHONIC_API_KEY', 'the Auphonic API key (optional)'))) {
  $val = Read-Secret $pair[1]
  if ($val) { Save $pair[0] $val } else { Write-Host "  skipped $($pair[0])" }
}

$v = $null; $val = $null; $s = $null
[System.IO.File]::WriteAllLines($envPath, [string[]]$script:lines, (New-Object System.Text.UTF8Encoding $false))
Write-Host 'Done. Tell Claude Code: "modal set" (names only).'
