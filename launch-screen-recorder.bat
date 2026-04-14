@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies first time...
  call npm install
)
start "" npm start
