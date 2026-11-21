@echo off
title Tradutor de PDFs & Apresentações PT -> EN
chcp 65001 >nul
cls
echo ===================================================================
echo    Tradutor de PDFs & Apresentações (Português -> Inglês)
echo    Preservação Idêntica de Layout, Vetores e Elementos Visuais
echo ===================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [INFO] Node.js não detetado no PATH do sistema.
    echo A abrir a aplicação diretamente no seu navegador padrão...
    start "" "index.html"
) else (
    echo [INFO] Node.js detetado com sucesso!
    echo A iniciar servidor local de tradução em http://localhost:3000 ...
    echo (Para parar o servidor, prima CTRL+C ou feche esta janela)
    echo.
    timeout /t 2 /nobreak >nul
    start http://localhost:3000
    node server.js
)

pause
