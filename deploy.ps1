<#
.SYNOPSIS
  Build, check and deploy RetirementPlanner to its S3 static website.

.DESCRIPTION
  Follows DEPLOYMENT.md: npm ci -> npm run check -> commit any uncommitted
  changes and push to origin -> verify AWS account, bucket and versioning ->
  dry-run sync -> confirm -> real sync -> check the live page responds.

  Uncommitted changes (including new untracked files not in .gitignore) are
  committed only after the tests and build pass, so a failing tree is never
  committed or deployed.

.PARAMETER SkipInstall
  Skip `npm ci` and use the existing node_modules (e.g. while package-lock.json
  is out of sync and `npm ci` fails).

.PARAMETER DryRun
  Stop after showing the dry-run sync. Nothing in S3 is changed.

.PARAMETER Yes
  Do not ask for confirmation before the real sync.

.PARAMETER Message
  Commit message used when there are uncommitted changes. Defaults to
  'Pre-deploy commit <date time>'.

.EXAMPLE
  .\deploy.ps1
  .\deploy.ps1 -SkipInstall
  .\deploy.ps1 -DryRun
  .\deploy.ps1 -Message 'Tweak chart colours'
#>
param(
  [switch]$SkipInstall,
  [switch]$DryRun,
  [switch]$Yes,
  [string]$Message
)

$ErrorActionPreference = 'Stop'

$ExpectedAccount = '891117574729'
$Region = 'eu-west-1'
$Bucket = 'retirement-planner'
$SiteUrl = "http://$Bucket.s3-website-$Region.amazonaws.com/"
$CacheControl = 'public, max-age=3600'

function Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }

# Run a native command and stop if it fails.
function Invoke-Checked {
  param([string]$File, [string[]]$Arguments)
  & $File @Arguments
  if ($LASTEXITCODE -ne 0) { throw "'$File $($Arguments -join ' ')' failed (exit $LASTEXITCODE)." }
}

Set-Location $PSScriptRoot

# git and aws are installed via winget; make sure they are on PATH.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
            [Environment]::GetEnvironmentVariable('Path', 'User')

Step 'Checking the working tree'
$dirty = git status --porcelain
if ($dirty) {
  Write-Host 'Uncommitted changes (committed after the checks pass):'
  Write-Host ($dirty -join "`n")
} else {
  Write-Host 'Working tree is clean.'
}

if ($SkipInstall) {
  Step 'Skipping npm ci (using existing node_modules)'
} else {
  Step 'Installing dependencies (npm ci)'
  Invoke-Checked npm @('ci')
}

Step 'Running tests and production build (npm run check)'
Invoke-Checked npm @('run', 'check')
if (-not (Test-Path 'dist/index.html') -or -not (Test-Path 'dist/assets')) {
  throw 'dist/ is missing index.html or assets/.'
}

if (git status --porcelain) {
  Step 'Committing uncommitted changes'
  if (-not $Message) { $Message = "Pre-deploy commit $(Get-Date -Format 'yyyy-MM-dd HH:mm')" }
  Invoke-Checked git @('add', '-A')
  Invoke-Checked git @('commit', '-m', $Message)
}

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
# Push when ahead of origin, or when origin has no such branch yet.
try { $ahead = (git rev-list --count "origin/$branch..HEAD" 2>$null) } catch { $ahead = $null }
if ($LASTEXITCODE -ne 0 -or -not $ahead -or [int]$ahead -gt 0) {
  Step "Pushing $branch to origin"
  Invoke-Checked git @('push', 'origin', $branch)
}

$commit = (git rev-parse --short HEAD).Trim()
Write-Host "Deploying commit $commit"

Step 'Verifying AWS account, bucket and versioning'
$account = (aws sts get-caller-identity --query Account --output text).Trim()
if ($LASTEXITCODE -ne 0 -or $account -ne $ExpectedAccount) { throw "Wrong or missing AWS account: '$account'" }
Invoke-Checked aws @('s3api', 'head-bucket', '--bucket', $Bucket, '--region', $Region)
$versioning = (aws s3api get-bucket-versioning --bucket $Bucket --region $Region --query Status --output text).Trim()
if ($versioning -ne 'Enabled') { throw "Bucket versioning must be enabled (is '$versioning')." }
Write-Host "Account $account, bucket $Bucket, versioning $versioning"

$syncArgs = @('s3', 'sync', 'dist/', "s3://$Bucket/", '--delete', '--region', $Region, '--cache-control', $CacheControl)

Step 'Dry run'
Invoke-Checked aws ($syncArgs + '--dryrun')

if ($DryRun) {
  Write-Host "`nDry run only. Nothing was changed." -ForegroundColor Yellow
  return
}

if (-not $Yes) {
  $answer = Read-Host "`nUpload these changes to s3://$Bucket ? (y/N)"
  if ($answer -notmatch '^(y|yes)$') {
    Write-Host 'Cancelled. Nothing was changed.' -ForegroundColor Yellow
    return
  }
}

Step 'Syncing to S3'
Invoke-Checked aws ($syncArgs + '--only-show-errors')

Step 'Checking the live site'
$response = Invoke-WebRequest -Uri $SiteUrl -UseBasicParsing
$html = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes((Resolve-Path 'dist/index.html')))
$asset = [regex]::Match($html, 'assets/index-[\w-]+\.js').Value
if ($response.StatusCode -ne 200) { throw "Live site returned HTTP $($response.StatusCode)." }
if ($asset -and -not $response.Content.Contains($asset)) {
  throw "Live index.html does not reference $asset. The upload may not have finished."
}

Write-Host "`nDeployed commit $commit to $SiteUrl" -ForegroundColor Green
