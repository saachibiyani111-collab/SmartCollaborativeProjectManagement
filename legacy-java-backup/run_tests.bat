@echo off
echo ================================================================================
echo  Running Automated Test Suite (19 Test Cases)
echo ================================================================================
java -cp "bin;lib/mysql-connector-j-9.7.0.jar;resources" test.TestRunner
pause
