# Run Automated Test Runner
Write-Host "================================================================================" -ForegroundColor Cyan
Write-Host " Running Automated Test Runner (19 Test Cases)" -ForegroundColor Cyan
Write-Host "================================================================================" -ForegroundColor Cyan

java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" test.TestRunner
