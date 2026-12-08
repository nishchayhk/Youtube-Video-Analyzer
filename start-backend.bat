@echo off
setlocal
cd /d "%~dp0backend"
if not exist .env (
  copy .env.example .env >nul
  echo Add YOUTUBE_API_KEY and GEMINI_API_KEY to backend\.env.
  start notepad .env
  pause
  exit /b 1
)
if not exist node_modules (
  call npm install
  if errorlevel 1 exit /b 1
)
call npm test
if errorlevel 1 exit /b 1
call npm start
