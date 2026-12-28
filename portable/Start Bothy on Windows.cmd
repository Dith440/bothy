@echo off
rem Opens Bothy in this computer's browser. Nothing is installed; close this window to stop.
title Bothy
cd /d "%~dp0"
if exist "Bothy\python\python.exe" (
  "Bothy\python\python.exe" -B "Bothy\bothy_portable.py" %*
) else (
  py -3 -B "Bothy\bothy_portable.py" %*
)
if errorlevel 1 (
  echo.
  echo   Bothy didn't start. The lines above say why.
  pause
)
