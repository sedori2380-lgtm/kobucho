@echo off
cd /d "%~dp0"
echo kobucho を起動しています...
start "" http://localhost:3940
node server.js
pause
