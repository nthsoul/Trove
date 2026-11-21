@echo off
cd /d "%~dp0"
echo Building and installing the latest Trove...
call npm run ship
if errorlevel 1 (
  echo.
  echo Update failed. See the messages above.
  pause
)
