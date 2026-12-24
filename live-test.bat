@echo off
rem Double-click this file on Windows. It runs Clementine on real visa portals with a made-up traveller. Nothing can be sent.
cd /d "%~dp0"
where node >nul 2>nul || goto nonode
node -e "process.exit(+process.versions.node.split('.')[0] >= 22 ? 0 : 1)" || goto nonode
if not exist node_modules\.package-lock.json (
  echo Setting up. This happens once and takes a few minutes.
  call npm ci --no-fund --no-audit || goto failed
)
call npx playwright install chromium || echo Could not download the browser. Clementine will use Chrome or Edge if you have one.
call npm run build:web --silent || goto failed
call npm run live
if errorlevel 1 goto failed
echo Finished. The results are in the live-report folder.
pause
exit /b 0
:nonode
echo Clementine needs Node.js 22 or newer. Get it from https://nodejs.org, then open this file again.
pause
exit /b 1
:failed
echo Something went wrong. The lines above say what.
pause
exit /b 1
