@echo off
setlocal
title UNKNW - Electron

rem Launch the desktop app even if the parent environment runs Electron as Node.
set "ELECTRON_RUN_AS_NODE="

pushd "%~dp0"
if errorlevel 1 (
    echo Could not open the game folder.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo npm was not found. Install Node.js, then run this file again.
    popd
    pause
    exit /b 1
)

echo Building and launching UNKNW in Electron...
call npm run app
set "launchExitCode=%errorlevel%"
popd

if not "%launchExitCode%"=="0" (
    echo.
    echo Electron launch failed. See the error above.
    pause
)

exit /b %launchExitCode%
