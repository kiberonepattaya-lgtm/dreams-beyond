@echo off
cd /d "%~dp0"
echo Starting Dreams Beyond at http://localhost:8000 ...
echo (Close this window to stop the server)

where py >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8000
  py -m http.server 8000
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  start "" http://localhost:8000
  python -m http.server 8000
  goto :eof
)

echo Python not found - opening the site directly from the file instead.
start "" "%~dp0index.html"
pause
