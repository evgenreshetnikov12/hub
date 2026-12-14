@echo off
chcp 65001 >nul
set "DIR=%~dp0"
set "LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Голос.lnk"
if exist "%LNK%" goto off
if not exist "%DIR%.venv\Scripts\pythonw.exe" (
  echo  Спочатку один раз запусти «Запустити голос.cmd».
  pause
  exit /b 1
)
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath=$env:DIR+'.venv\Scripts\pythonw.exe'; $s.Arguments='\"'+$env:DIR+'voice.py\"'; $s.WorkingDirectory=$env:DIR; $s.Save()"
echo  Автозапуск увімкнено: Голос стартуватиме разом з Windows.
echo  Запусти цей файл ще раз, щоб вимкнути.
pause
exit /b 0

:off
del "%LNK%"
echo  Автозапуск вимкнено.
pause
