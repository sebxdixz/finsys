@echo off
title FinSys - Santander local
wsl.exe --cd "%~dp0.." -- bash bank-sync/start.sh --watch
if errorlevel 1 pause
