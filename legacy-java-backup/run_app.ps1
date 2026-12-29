# Run Application Script
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host " Launching Smart Collaborative Project Management System" -ForegroundColor Cyan
Write-Host "================================================================================" -ForegroundColor Cyan

java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" main.Main
