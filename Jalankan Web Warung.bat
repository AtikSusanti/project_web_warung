@echo off
title Web Warung

echo Menjalankan Backend...
start "Web Warung Backend" cmd /k "cd /d C:\Users\acer\Documents\Project Web Warung\apps\api && npm.cmd run start:dev"

echo Menjalankan Frontend...
start "Web Warung Frontend" cmd /k "cd /d C:\Users\acer\Documents\Project Web Warung\apps\web && node_modules\.bin\next.cmd dev --port 3002"

echo Menunggu server siap...
timeout /t 20 /nobreak >nul
start "" http://localhost:3002
