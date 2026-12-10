@echo off
setlocal
set "TARGET=%APPDATA%\Adobe\CEP\extensions\BipinStudio"
echo Installing Bipin Studio to:
echo %TARGET%
if exist "%TARGET%" rmdir /s /q "%TARGET%"
mkdir "%TARGET%" >nul 2>&1
xcopy "%~dp0*" "%TARGET%\" /E /I /H /Y >nul
del /Q "%TARGET%\Install Bipin Studio - Windows.bat" >nul 2>&1
for %%V in (9 10 11 12 13) do reg add "HKCU\Software\Adobe\CSXS.%%V" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
echo.
echo Bipin Studio installed. Restart After Effects, then open:
echo Window ^> Extensions ^(Legacy^) ^> Bipin Studio
pause
