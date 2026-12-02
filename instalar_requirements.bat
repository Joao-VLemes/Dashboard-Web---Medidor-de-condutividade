@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ======================================================
echo   Condutivimetro Equipe 5 - Instalando Requirements
echo ======================================================
echo.

set "PY_CMD="
where python >nul 2>nul && set "PY_CMD=python"
if "%PY_CMD%"=="" (
    where py >nul 2>nul && set "PY_CMD=py -3"
)

if "%PY_CMD%"=="" (
    echo [ERRO] Python nao encontrado neste computador!
    echo Baixe e instale em https://www.python.org/downloads/
    echo ^(Marque a opcao "Add Python to PATH" na instalacao^)
    echo.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Criando ambiente virtual ^(.venv^)...
    %PY_CMD% -m venv .venv
    if errorlevel 1 (
        echo Aviso: falha ao criar .venv, instalando direto no Python do sistema...
        %PY_CMD% -m pip install --upgrade pip
        %PY_CMD% -m pip install -r requirements.txt
        goto :fim
    )
)

echo [2/2] Baixando e instalando pacotes do requirements.txt...
".venv\Scripts\python.exe" -m pip install --upgrade pip
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
    echo.
    echo [ERRO] Falha ao instalar as dependencias. Verifique a conexao com a internet.
    pause
    exit /b 1
)

:fim
echo.
echo ======================================================
echo   Tudo pronto! Agora basta abrir o iniciar_sistema.bat
echo ======================================================
pause
