# Builds the storefront, runs the tests and publishes the whole site into one folder, ready to upload.
#   ./publish.ps1                     # Windows server / IIS (default)
#   ./publish.ps1 -Runtime linux-x64  # Linux server
param(
    [ValidateSet("win-x64", "linux-x64")] [string]$Runtime = "win-x64",
    [string]$Output = "publish",
    [switch]$SkipTests
)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$out = Join-Path $root $Output

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Magenta }
function Run($what) { & $what; if ($LASTEXITCODE -ne 0) { throw "Stopped: the last step failed (exit code $LASTEXITCODE)." } }

Step "Building the storefront"
Push-Location "$root\frontend"
try {
    if (-not (Test-Path node_modules)) { Run { npm ci } }
    Run { npm run build }
} finally { Pop-Location }

if (-not $SkipTests) {
    Step "Running the automated tests"
    Run { dotnet test "$root\backend\CoreX.Tests" -c Release --nologo }
}

Step "Publishing for $Runtime"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
Run { dotnet publish "$root\backend\CoreX.Api" -c Release -r $Runtime --self-contained false -o $out --nologo }

$size = "{0:N0} MB" -f ((Get-ChildItem $out -Recurse | Measure-Object Length -Sum).Sum / 1MB)
Write-Host "`nDone: $out ($size)" -ForegroundColor Green
Write-Host @"

Next steps (full guide in README.md, "Build & deploy"):
  1. First time only: rename appsettings.Production.example.json to appsettings.Production.json
     and fill in the database connection, your website address and the first admin login.
  2. Upload everything in '$Output' to the server. Keep the server's own appsettings.Production.json
     and its 'storage' folder (photos and keys) - never replace them with empty ones.
  3. Restart the site, then open https://your-domain/api/health - it should say "database": true.
"@
