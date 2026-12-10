@echo off
set "TARGET=%APPDATA%\Adobe\CEP\extensions\BipinStudio"
if exist "%TARGET%" rmdir /s /q "%TARGET%"
echo Bipin Studio removed. Restart After Effects.
pause
