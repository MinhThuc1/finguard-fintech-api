#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Ensure Homebrew, npm-global, and nvm binaries are discoverable when double-clicked from Finder
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [ -s "${HOME}/.nvm/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "${HOME}/.nvm/nvm.sh"
fi

echo "===================================================="
echo "  FinGuard Fintech Sandbox - One-Click Launcher"
echo "===================================================="
echo ""

for cmd in node npm docker; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[ERROR] '$cmd' is not installed or not in PATH."
    read -r -p "Press Enter to exit..."
    exit 1
  fi
done

if ! docker info >/dev/null 2>&1; then
  echo "[INFO] Docker is not running. Attempting to start Docker Desktop..."
  open -a Docker || true
  for i in $(seq 1 45); do
    if docker info >/dev/null 2>&1; then
      break
    fi
    sleep 1
    if [ "$i" -eq 45 ]; then
      echo "[ERROR] Docker Desktop did not start in time. Please open Docker Desktop and retry."
      read -r -p "Press Enter to exit..."
      exit 1
    fi
  done
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  echo "[1/6] Creating .env from .env.example..."
  cp ".env.example" ".env"
fi

if [ ! -f "backend/.env" ] && [ -f ".env" ]; then
  cp ".env" "backend/.env"
fi

if [ ! -f "frontend/.env" ] && [ -f "frontend/.env.example" ]; then
  echo "[1/6] Creating frontend/.env from frontend/.env.example..."
  cp "frontend/.env.example" "frontend/.env"
fi

echo "[2/6] Starting PostgreSQL container..."
docker compose up -d postgres

echo "[3/6] Waiting for PostgreSQL to be ready..."
for i in $(seq 1 30); do
  if docker compose exec -T postgres pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
  if [ "$i" -eq 30 ]; then
    echo "[ERROR] PostgreSQL did not become ready in time."
    read -r -p "Press Enter to exit..."
    exit 1
  fi
done

if [ ! -d "backend/node_modules" ]; then
  echo "[4/6] Installing backend dependencies..."
  npm --prefix backend install
else
  echo "[4/6] Backend dependencies already installed."
fi

if [ ! -d "frontend/node_modules" ]; then
  echo "[4/6] Installing frontend dependencies..."
  npm --prefix frontend install
else
  echo "[4/6] Frontend dependencies already installed."
fi

echo "[5/6] Generating Prisma client and pushing schema..."
npm run db:generate
npm run db:push

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
  echo ""
  echo "Stopping FinGuard dev servers..."
  [ -n "$FRONTEND_PID" ] && kill "$FRONTEND_PID" 2>/dev/null || true
  [ -n "$BACKEND_PID" ] && kill "$BACKEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[6/6] Starting Backend API (3001) and Frontend Web (5173)..."
npm run start:dev &
BACKEND_PID=$!

npm run frontend:dev &
FRONTEND_PID=$!

if command -v ngrok >/dev/null 2>&1; then
  echo "Starting ngrok tunnel for SePay webhooks in a new Terminal window..."
  osascript -e "tell application \"Terminal\" to do script \"cd \\\"$PWD\\\" && ngrok http 3001\"" >/dev/null
else
  echo "[WARN] ngrok is not installed or not in PATH; SePay webhook tunnel was not started."
fi

sleep 3
open "http://localhost:5173" || true

echo ""
echo "===================================================="
echo "  FinGuard is running!"
echo "  Web App:      http://localhost:5173"
echo "  API Health:   http://localhost:3001/health"
echo "  Swagger Docs: http://localhost:3001/api"
if command -v ngrok >/dev/null 2>&1; then
  echo "  SePay webhook: copy the HTTPS Forwarding URL from the ngrok window and append /webhooks/sepay"
fi
echo "  Press Ctrl+C or close this window to stop servers."
echo "  Stop ngrok separately with Ctrl+C in its Terminal window."
echo "===================================================="
echo ""

wait
