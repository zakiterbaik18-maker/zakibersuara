@echo off
title SuaraTeks - Server Online Publik (Bisa Diakses Orang Lain)
echo Menyiapkan server eksternal SuaraTeks...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server-online.ps1"
pause
