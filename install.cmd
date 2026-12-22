@echo off
rem dev-studio: one-click install. Needs Node.js (nodejs.org).
where node >nul 2>nul || (echo Install Node.js from https://nodejs.org first, then run this again. & pause & exit /b 1)
npx -y github:ankitsundriyal48032-gif/dev-studio install
pause
