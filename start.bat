@echo off
rem Double-click to run the ETF dashboard locally. Close this window to stop it.
cd /d "%~dp0"
set PY=
where python >nul 2>nul && set PY=python
if not defined PY ( where py >nul 2>nul && set PY=py -3 )
if not defined PY (
  echo Python is not installed. Get the free version from https://www.python.org/downloads/ and run this again.
  pause
  exit /b 1
)
%PY% tools\serve.py --open
pause
