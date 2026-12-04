@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"
title 墨册 · 品牌画册外勤采编同步系统

echo ============================================================
echo   墨册 · 品牌画册外勤采编离线录入同步系统
echo   React + Workbox + IndexedDB  ^|  Node + SQLite
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js。请安装 Node.js 22.5 或更高版本：https://nodejs.org/
  pause
  exit /b 1
)
for /f "delims=v." %%v in ('node -v') do set NODE_MAJOR=%%v
echo [信息] Node 版本：
node -v

if not exist "web\node_modules" (
  echo.
  echo [1/3] 首次运行：安装前端依赖（约 10-30 秒）...
  call npm install --prefix web --no-audit --no-fund
  if errorlevel 1 ( echo [错误] 前端依赖安装失败 & pause & exit /b 1 )
) else (
  echo [1/3] 前端依赖已存在，跳过安装。
)

if not exist "web\dist\index.html" (
  echo.
  echo [2/3] 构建前端（含 Workbox Service Worker）...
  call npm run build --prefix web
  if errorlevel 1 ( echo [错误] 前端构建失败 & pause & exit /b 1 )
) else (
  echo [2/3] 前端构建产物已存在，跳过构建。
  echo       （修改 web/src 后请重新执行：npm run build:web）
)

echo.
echo [3/3] 启动接口服务（首次启动会自动创建 SQLite 库与种子画册）...
echo       服务地址：http://127.0.0.1:8791/
echo       浏览器将在服务就绪后自动打开；关闭本窗口即停止服务。
echo.

rem 服务就绪后自动打开浏览器（最多等待约 60 秒）
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -Command "for($i=0;$i -lt 60;$i++){ try { Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:8791/api/health' -TimeoutSec 2 ^| Out-Null; Start-Process 'http://127.0.0.1:8791/'; break } catch { Start-Sleep -Seconds 1 } }"

node server\server.js

echo.
echo 服务已退出。
pause
