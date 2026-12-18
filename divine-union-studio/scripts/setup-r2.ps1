# Sets the Studio bucket's CORS rule (so the phone drop page can upload
# straight to R2) and its lifecycle rules (raw footage deleted after 180 days,
# Rye's call on 2026-11-17). Rye runs this once himself.
#
# transcripts/ (transcripts/calls/: Deepgram's raw answers) has NO rule: it is
# kept as long as audio/.
#
# backups/ (the nightly MySQL dumps, docs/backups.md) has NO lifecycle rule,
# on purpose: the backup job itself keeps 30 daily and 12 monthly copies and
# deletes the rest. Never add a rule for backups/, and never add a whole-bucket
# expiry rule (abort-multipart below only cleans up unfinished uploads).
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup-r2.ps1
#
# A browser window opens once for the Cloudflare sign-in. Re-running is safe:
# the CORS rule is replaced, and a lifecycle rule that already exists is
# reported and skipped.

param([string]$Bucket = 'divine-union')
$ErrorActionPreference = 'Continue'
$wr = 'npx --yes wrangler@4'

Write-Host 'Signing in to Cloudflare (a browser window opens)...'
Invoke-Expression "$wr login"

Write-Host ''
Write-Host "Buckets on this account:"
Invoke-Expression "$wr r2 bucket list"
$ok = Read-Host "Is '$Bucket' in the list above? (y/n)"
if ($ok -ne 'y') { Write-Host "Run again with: -Bucket <the Studio bucket's name>"; exit 1 }

# 1. CORS: the drop page's origins may PUT parts and read ETags.
$cors = @'
{
  "rules": [
    {
      "allowed": {
        "origins": [
          "https://studio.multiplayer.earth",
          "https://rye-cordon-website-production.up.railway.app",
          "http://localhost:5173"
        ],
        "methods": ["PUT", "GET", "HEAD"],
        "headers": ["*"]
      },
      "exposeHeaders": ["ETag"],
      "maxAgeSeconds": 3600
    }
  ]
}
'@
$corsFile = Join-Path $env:TEMP 'studio-r2-cors.json'
[System.IO.File]::WriteAllText($corsFile, $cors, (New-Object System.Text.UTF8Encoding $false))
Write-Host ''
Write-Host 'Setting CORS...'
Invoke-Expression "$wr r2 bucket cors set $Bucket --file `"$corsFile`" --force"

# 2. Lifecycle rules (M1 plan, section 8). Name, prefix, flags.
$rules = @(
  @('abort-multipart', '',          '--abort-multipart-days 2'),
  @('raw-180',         'raw/',      '--ia-transition-days 30 --expire-days 180'),
  @('inbox-180',       'inbox/',    '--ia-transition-days 30 --expire-days 180'),
  # H6 (2026-11-19): audio/ FLAC is kept as long as mezz/ (renders and re-cuts
  # read it); it moves to Infrequent Access and is never deleted.
  @('audio-ia',        'audio/',    '--ia-transition-days 30'),
  @('proxy-180',       'proxy/',    '--expire-days 180'),
  @('mezz-ia',         'mezz/',     '--ia-transition-days 30'),
  @('enhanced-90',     'enhanced/', '--expire-days 90'),
  @('review-60',       'review/',   '--expire-days 60'),
  # Finished Claude runs kept for reuse (checkpoints/claude/): losing one only means a rare re-pay.
  @('checkpoints-60',  'checkpoints/', '--expire-days 60'),
  @('final-ia',        'final/',    '--ia-transition-days 90'),
  @('packages-ia',     'packages/', '--ia-transition-days 90')
)
# H6: the old audio/ rule deleted FLAC the database still points to. Remove it
# if an earlier run added it (a rule that isn't there is reported and skipped).
Write-Host 'Removing the old audio-180 rule, if it is there...'
Invoke-Expression "$wr r2 bucket lifecycle remove $Bucket --name audio-180"

foreach ($r in $rules) {
  $name, $prefix, $flags = $r
  Write-Host "Adding lifecycle rule $name ($prefix)..."
  if ($prefix -eq '') {
    Invoke-Expression "$wr r2 bucket lifecycle add $Bucket $name $flags --force"
  } else {
    Invoke-Expression "$wr r2 bucket lifecycle add $Bucket $name $prefix $flags --force"
  }
}

Write-Host ''
Write-Host 'Done. Current rules:'
Invoke-Expression "$wr r2 bucket lifecycle list $Bucket"
Invoke-Expression "$wr r2 bucket cors list $Bucket"
Write-Host ''
Write-Host 'Tell Claude Code: "r2 done".'
