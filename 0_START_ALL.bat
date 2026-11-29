@echo off
chcp 65001 >nul
title ApexTrade — Полный запуск биржи (Backend API + Frontend)
echo =========================================================
echo   Запуск серверной части (Exchange.API на порту 5000)...
echo =========================================================
start "ApexTrade Backend API (НЕ ЗАКРЫВАТЬ)" cmd /k "cd /d "%~dp0backend\Exchange.API" && dotnet run --launch-profile http"

timeout /t 3 /nobreak >nul

echo =========================================================
echo   Запуск интерфейса биржи (Frontend на порту 5173)...
echo =========================================================
start "ApexTrade Frontend UI (НЕ ЗАКРЫВАТЬ)" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev"

timeout /t 3 /nobreak >nul
start http://localhost:5173
exit
