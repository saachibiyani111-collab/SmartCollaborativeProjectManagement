@echo off
echo ================================================================================
echo  Compiling Smart Collaborative Project Management System
echo ================================================================================
if not exist "bin" mkdir "bin"

dir /s /b "src\*.java" > sources.txt
javac -cp "lib/mysql-connector-j-9.7.0.jar;src" -d bin @sources.txt
del sources.txt

if %ERRORLEVEL% EQU 0 (
    echo Compilation Successful! Classes output to bin/
) else (
    echo Compilation Failed with error code %ERRORLEVEL%
)
pause
