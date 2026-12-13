@echo off
chcp 65001 >nul
set "OL=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
echo.
echo  Встановлення ШІ для Голосу (один раз)
echo.
if exist "%OL%" goto pull
echo  1/2 Встановлюю Ollama - програму для локальних ШІ-моделей...
where winget >nul 2>nul
if errorlevel 1 goto manual
winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements
if not exist "%OL%" goto manual

:pull
"%OL%" list >nul 2>nul
if errorlevel 1 (
  start "" /min "%OL%" serve
  timeout /t 5 >nul
)
echo.
echo  2/2 Завантажую українську модель MamayLM (~3 ГБ)...
"%OL%" pull hf.co/INSAIT-Institute/MamayLM-Gemma-3-4B-IT-v1.0-GGUF
if errorlevel 1 (
  echo  Не вийшло, беру Gemma 3 4B...
  "%OL%" pull gemma3:4b
)
echo.
echo  Готово! Клацни по іконці Голосу в треї → «Оновити команди».
pause
exit /b 0

:manual
echo  Не вдалося встановити Ollama автоматично. Відкриваю сторінку завантаження:
echo  встанови Ollama і запусти цей файл ще раз.
start "" https://ollama.com/download/windows
pause
exit /b 1
