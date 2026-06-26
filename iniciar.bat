@echo off
title Bot Discord Cyclone
cd /d "C:\Users\Robin\Downloads\bot_dc_cyclone"

:: Verifica se o Node.js está instalado
node -v >nul 2>&1
if errorlevel 1 (
    echo Node.js nao encontrado!
    pause
    exit
)

:: Inicia o bot
node index.js

pause