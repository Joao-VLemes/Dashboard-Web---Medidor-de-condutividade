@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ======================================================
echo   Condutivimetro Equipe 5 - Iniciando Servidor Web
echo ======================================================
echo.

set "RUN_PY="
if exist ".venv\Scripts\python.exe" (
    set "RUN_PY=.venv\Scripts\python.exe"
) else (
    where python >nul 2>nul && set "RUN_PY=python"
    if "%RUN_PY%"=="" (
        where py >nul 2>nul && set "RUN_PY=py -3"
    )
)

if "%RUN_PY%"=="" (
    echo [ERRO] Python nao encontrado! Rode primeiro o instalar_requirements.bat
    pause
    exit /b 1
)

"%RUN_PY%" -c "import flask, serial" >nul 2>nul
if errorlevel 1 (
    echo [AVISO] Dependencias ainda nao instaladas. Rodando instalar_requirements.bat...
    call "%~dp0instalar_requirements.bat"
    if exist ".venv\Scripts\python.exe" set "RUN_PY=.venv\Scripts\python.exe"
)

echo Servidor iniciando em http://localhost:5001 ...
echo ^(Mantenha esta janela aberta enquanto usar o sistema. Pressione Ctrl+C para encerrar.^)
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul & start "" http://localhost:5001"
"%RUN_PY%" app.py
pause
