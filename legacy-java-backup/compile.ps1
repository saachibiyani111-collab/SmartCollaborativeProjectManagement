# Compile Script
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host " Compiling Smart Collaborative Project Management System" -ForegroundColor Cyan
Write-Host "================================================================================" -ForegroundColor Cyan

if (-not (Test-Path "bin")) {
    New-Item -ItemType Directory -Path "bin" -Force | Out-Null
}

$sources = Get-ChildItem -Path "src" -Recurse -Filter "*.java" | Select-Object -ExpandProperty FullName
javac -cp "lib/mysql-connector-j-9.7.0.jar;src" -d bin $sources

if ($LASTEXITCODE -eq 0) {
    Write-Host "Compilation Successful! Classes generated in bin/" -ForegroundColor Green
} else {
    Write-Host "Compilation Failed with error code $LASTEXITCODE" -ForegroundColor Red
}
