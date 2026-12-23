@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 人的原理 - 本地网站服务器

echo ============================================
echo   《人的原理：一个会长大的心智网络》
echo   正在启动本地网站，请稍候...
echo ============================================
echo.

where py >nul 2>nul
if %errorlevel%==0 (
  start "HP-Mind-Server-8765" /min cmd /c "py -3 -m http.server 8765 --bind 127.0.0.1"
  timeout /t 2 /nobreak >nul
  start "" "http://127.0.0.1:8765/index.html"
  echo [成功] 浏览器应已打开 http://127.0.0.1:8765/
  echo.
  echo 关闭方法：关掉任务栏上标题为 HP-Mind-Server-8765 的最小化黑窗口即可。
  echo 本窗口可以直接关闭，不影响已经打开的网页。
  timeout /t 6 /nobreak >nul
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  start "HP-Mind-Server-8765" /min cmd /c "python -m http.server 8765 --bind 127.0.0.1"
  timeout /t 2 /nobreak >nul
  start "" "http://127.0.0.1:8765/index.html"
  echo [成功] 浏览器应已打开 http://127.0.0.1:8765/
  timeout /t 6 /nobreak >nul
  goto :eof
)

echo [提示] 没有在这台电脑上找到 Python，将直接以文件方式打开网页。
echo.
start "" "%~dp0index.html"
timeout /t 4 /nobreak >nul
