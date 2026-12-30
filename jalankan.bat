@echo off
title SuaraTeks - Server Lokal
echo Menjalankan SuaraTeks...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause
