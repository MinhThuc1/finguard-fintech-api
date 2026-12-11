@echo off
setlocal EnableExtensions

cd /d "%~dp0"

echo ====================================================
echo   FinGuard Fintech Sandbox - One-Click Launcher
echo ====================================================
echo.

where node >nul 2>&1 || (
  echo [ERROR] Node.js is not installed or not in PATH. Please install Node.js 20+.
  pause
  exit /b 1
)

where npm >nul 2>&1 || (
  echo [ERROR] npm is not installed or not in PATH.
  pause
  exit /b 1
)

where docker >nul 2>&1 || (
  echo [ERROR] Docker is not installed or not in PATH. Please install Docker Desktop.
  pause
  exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Docker Desktop is not running. Please start Docker Desktop and re-run start-all.bat.
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    echo [1/6] Creating .env from .env.example...
    copy /Y ".env.example" ".env" >nul
  )
)

if not exist "backend\.env" (
  if exist ".env" (
    copy /Y ".env" "backend\.env" >nul
  )
)

if not exist "frontend\.env" (
  if exist "frontend\.env.example" (
    echo [1/6] Creating frontend\.env from frontend\.env.example...
    copy /Y "frontend\.env.example" "frontend\.env" >nul
  )
)

echo [2/6] Starting PostgreSQL container...
docker compose up -d postgres
if errorlevel 1 (
  echo [ERROR] Failed to start PostgreSQL container.
  pause
  exit /b 1
)

echo [3/6] Waiting for PostgreSQL to be ready...
set /a RETRIES=0
:wait_pg
docker compose exec -T postgres pg_isready -U postgres >nul 2>&1
if not errorlevel 1 goto pg_ready
set /a RETRIES+=1
if %RETRIES% GEQ 30 (
  echo [ERROR] PostgreSQL did not become ready in time.
  pause
  exit /b 1
)
timeout /t 1 /nobreak >nul
goto wait_pg

:pg_ready
if not exist "backend\node_modules" (
  echo [4/6] Installing backend dependencies...
  call npm --prefix backend install || (pause & exit /b 1)
) else (
  echo [4/6] Backend dependencies already installed.
)

if not exist "frontend\node_modules" (
  echo [4/6] Installing frontend dependencies...
  call npm --prefix frontend install || (pause & exit /b 1)
) else (
  echo [4/6] Frontend dependencies already installed.
)

echo [5/6] Generating Prisma client and pushing schema...
call npm run db:generate || (pause & exit /b 1)
call npm run db:push || (pause & exit /b 1)

echo [6/6] Launching Backend API (3001) and Frontend Web (5173)...
start "FinGuard Backend API (3001)" cmd /k "npm run start:dev"
start "FinGuard Frontend Web (5173)" cmd /k "npm run frontend:dev"

timeout /t 3 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo ====================================================
echo   FinGuard is running!
echo   Web App:      http://localhost:5173
echo   API Health:   http://localhost:3001/health
echo   Swagger Docs: http://localhost:3001/api
echo ====================================================
echo.
pause
