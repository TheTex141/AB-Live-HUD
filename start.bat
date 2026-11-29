@echo off
setlocal
title AB LIVE HUD - install and build
REM Always run from the folder this file is in (works when double-clicked or run from anywhere).
cd /d "%~dp0"

echo.
echo  ============================================
echo   AB LIVE HUD - install and build
echo  ============================================
echo.

REM ---- Node.js check -------------------------------------------------------
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js isn't installed. Get the LTS version from https://nodejs.org
  echo  then run this file again.
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do set NODEVER=%%v
echo  Node.js %NODEVER% found.
echo.

REM ---- npm install ---------------------------------------------------------
echo  [1/2] Installing dependencies (npm install)...
echo.
call npm install
if errorlevel 1 (
  echo.
  echo  npm install failed - see the messages above.
  echo  Tip: if the folder path has spaces or apostrophes, move it to e.g. C:\dev\ab-live-hud and try again.
  echo.
  pause
  exit /b 1
)

REM ---- npm run dist --------------------------------------------------------
echo.
echo  [2/2] Building the Windows installer and portable app (npm run dist)...
echo.
call npm run dist
if errorlevel 1 (
  echo.
  echo  The build failed - see the messages above.
  echo  Tip: if it mentions a space in the path, move the folder to e.g. C:\dev\ab-live-hud and try again.
  echo.
  pause
  exit /b 1
)

echo.
echo  ============================================
echo   Done! Your installer and portable app are in the "dist" folder.
echo  ============================================
echo.
if exist "dist" start "" explorer "dist"
pause
endlocal
