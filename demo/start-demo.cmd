@echo off
setlocal
set "DEMO_DIR=%~dp0"
for %%I in ("%~dp0..") do set "ROOT=%%~fI"
set "ELECTRON=%ROOT%\node_modules\electron\dist\electron.exe"
if not exist "%ELECTRON%" (
  echo Electron runtime not found. Please install dependencies first.
  pause
  exit /b 1
)
if not exist "%ROOT%\dist\main.js" (
  echo Production build not found. Please run pnpm run build first.
  pause
  exit /b 1
)
set "DEMO_USER_DATA=%DEMO_DIR%demo-runtime\userData"
set "ELECTRON_RUN_AS_NODE=1"
"%ELECTRON%" "%DEMO_DIR%setup-demo.mjs" "%DEMO_USER_DATA%"
if errorlevel 1 (
  echo Failed to prepare demo data.
  pause
  exit /b 1
)
set "ELECTRON_RUN_AS_NODE="
set "LX_DEMO_USER_DATA=%DEMO_USER_DATA%"
set "DEMO_ARGS="
if defined LX_DEMO_DEBUG_PORT set "DEMO_ARGS=--remote-debugging-port=%LX_DEMO_DEBUG_PORT%"
cd /d "%ROOT%"
echo Starting LX Music demo window...
start "" "%ELECTRON%" "%ROOT%" --user-data-dir="%DEMO_USER_DATA%" --disable-gpu %DEMO_ARGS%
endlocal