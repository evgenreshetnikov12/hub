@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist ".venv\Scripts\pythonw.exe" goto run

echo.
echo  Перший запуск: встановлюю потрібне. Це один раз, кілька хвилин.
echo.
set "PY="
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if defined PY goto make
where py >nul 2>nul
if not errorlevel 1 set "PY=py"
if defined PY goto make
where python >nul 2>nul
if not errorlevel 1 set "PY=python"
if defined PY goto make
echo  Не знайдено Python. Встанови його з https://www.python.org/downloads/ і запусти цей файл знову.
pause
exit /b 1

:make
"%PY%" -m venv .venv
if errorlevel 1 goto fail
".venv\Scripts\python.exe" -m pip install --upgrade pip
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto fail
where nvidia-smi >nul 2>nul
if errorlevel 1 goto run
echo  Знайдено відеокарту NVIDIA: додаю бібліотеки для швидкого розпізнавання...
".venv\Scripts\python.exe" -m pip install nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*"

:run
start "" ".venv\Scripts\pythonw.exe" "%~dp0voice.py"
exit /b 0

:fail
echo.
echo  Щось пішло не так під час встановлення. Видали папку .venv і спробуй ще раз.
pause
exit /b 1
