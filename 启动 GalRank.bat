@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 GalRank 本地维基...
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js。
  echo 请先安装 Node.js 18 或更高版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)
start "" "http://localhost:5173"
node server.js
echo.
echo GalRank 已停止。
pause
