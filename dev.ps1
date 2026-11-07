# Starts the API (http://localhost:5080) and the storefront dev server (http://localhost:5173) in two windows.
$root = $PSScriptRoot
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend\CoreX.Api'; dotnet run --launch-profile http"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; if (-not (Test-Path node_modules)) { npm install }; npm run dev"
Write-Host "Store:  http://localhost:5173"
Write-Host "Admin:  http://localhost:5173/admin"
Write-Host "API:    http://localhost:5080/api/docs"
