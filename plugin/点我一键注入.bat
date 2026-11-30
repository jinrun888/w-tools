@echo off
setlocal
chcp 65001 >nul
title Witch Armor Installer
echo.
echo Installing Witch Armor (witch-armor) ...
echo.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -NoPause %*
set "DSH_INSTALL_RESULT=%ERRORLEVEL%"
echo.
if not "%DSH_INSTALL_RESULT%"=="0" echo Installation FAILED. See the message above.
if "%DSH_INSTALL_RESULT%"=="0" echo Installation OK. Fully quit DSH, start it again, then send: Witch
echo.
if not "%DSH_INSTALL_NO_PAUSE%"=="1" pause
exit /b %DSH_INSTALL_RESULT%
