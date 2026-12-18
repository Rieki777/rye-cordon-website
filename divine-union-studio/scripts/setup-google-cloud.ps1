# Sets up the Studio's Google Cloud project from PowerShell. Rye runs this himself.
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup-google-cloud.ps1
#
# It does these steps:
#   1. Creates a project, "multiplayer.earth Studio".
#   2. Links billing and adds a $75 a month budget alert (50%, 90%, 100%).
#   3. Enables the YouTube Data, YouTube Analytics and Gemini APIs.
#   4. Creates a Gemini API key, restricted to the Gemini API.
#   5. Puts that key straight into Railway and the local .env, never on screen.
#
# Not covered here: the OAuth consent screen. That one is done in the
# browser later (lane accounts walkthrough, block 6).

$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
Set-Location $studio

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
    Write-Host 'Installing the Google Cloud CLI...'
    winget install -e --id Google.CloudSDK
    Write-Host 'Installed. Close this PowerShell window, open a new one, and run this script again.'
    exit 0
}

# Sign in (a browser window opens). Use the Google account that should own the
# Studio's project. It can be your personal account for now; the Studio root
# account (studio@multiplayer.earth) gets added as an owner later.
gcloud auth login

$project = 'mpe-studio-' + (Get-Random -Minimum 1000 -Maximum 9999)
Write-Host "Creating project $project ..."
gcloud projects create $project --name='multiplayer.earth Studio'
gcloud config set project $project

Write-Host ''
Write-Host 'Your billing accounts:'
gcloud billing accounts list
$billing = Read-Host 'Type the ACCOUNT_ID to use (looks like 0X0X0X-0X0X0X-0X0X0X)'
gcloud billing projects link $project --billing-account=$billing

Write-Host 'Enabling APIs...'
gcloud services enable youtube.googleapis.com youtubeanalytics.googleapis.com generativelanguage.googleapis.com apikeys.googleapis.com billingbudgets.googleapis.com

Write-Host 'Adding the $75 monthly budget alert...'
gcloud billing budgets create --billing-account=$billing --display-name='Studio monthly cap' --budget-amount=75USD --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 --filter-projects="projects/$project"

Write-Host 'Creating the Gemini API key...'
gcloud services api-keys create --display-name='studio-railway' --api-target=service=generativelanguage.googleapis.com *> $null
$keyName = gcloud services api-keys list --filter='displayName=studio-railway' --format='value(name)' | Select-Object -First 1
$key = gcloud services api-keys get-key-string $keyName --format='value(keyString)'

# Railway (needs the folder linked to Divine-Union-Studio; see set-provider-keys.ps1)
railway whoami *> $null
if ($LASTEXITCODE -ne 0) { railway login }
railway variable set "GEMINI_API_KEY=$key" --service divine-union-studio --skip-deploys *> $null
if ($LASTEXITCODE -ne 0) { Write-Host 'Railway refused the key. Run "railway link" here, then set-provider-keys.ps1 for GEMINI_API_KEY.' }

# Local .env (git-ignored)
$envPath = Join-Path $studio '.env'
$lines = @()
if (Test-Path $envPath) { $lines = @(Get-Content $envPath | Where-Object { $_ -notmatch '^GEMINI_API_KEY=' }) }
$lines += "GEMINI_API_KEY=$key"
[System.IO.File]::WriteAllLines($envPath, [string[]]$lines, (New-Object System.Text.UTF8Encoding $false))
$key = $null

Write-Host ''
Write-Host "Done. Project: $project. Gemini key set in Railway and .env."
Write-Host "Tell Claude Code: ""google done, project $project"" (never the key)."
