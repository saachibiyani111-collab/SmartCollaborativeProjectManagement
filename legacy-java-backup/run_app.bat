@echo off
echo ================================================================================
echo  Launching Smart Collaborative Project Management System
echo ================================================================================
java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" main.Main
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Application exited with error code %ERRORLEVEL%.
    pause
)
