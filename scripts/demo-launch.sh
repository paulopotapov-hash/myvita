#!/bin/bash
# Starts (or reuses) the LOCAL DEMO stack, then opens the myVita window.
# Local-only: PostgreSQL on 127.0.0.1:5434 (db myvita_demo), FastAPI on 127.0.0.1:8000,
# Vite on localhost:5173. Never touches any other database.
set -u
ROOT="/Users/paulopotapov/Downloads/myvita-updated"
LOCAL="$ROOT/.local-demo"
export PATH="/Users/paulopotapov/.nvm/versions/node/v24.21.0/bin:/opt/homebrew/opt/postgresql@16/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.cargo/bin:$PATH"
# Opened from the .app there is no locale in the environment, and PostgreSQL 16 on macOS
# then refuses to start ("postmaster became multithreaded during startup").
export LANG="en_US.UTF-8" LC_ALL="en_US.UTF-8"
# Logs live outside ~/Downloads: macOS protects that folder, and the .app may only write
# the files there it was granted (api.log was refused with "Operation not permitted").
LOGS="$HOME/Library/Logs/myVita"
/bin/mkdir -p "$LOGS"
LOG="$LOGS/launcher.log"
exec >>"$LOG" 2>&1
echo "--- $(date) launch"

up() { /usr/bin/nc -z "$1" "$2" 2>/dev/null; }
wait_for() { for _ in $(seq 1 60); do "$@" && return 0; sleep 0.5; done; return 1; }
fail() { echo "ERRO: $1"; /usr/bin/osascript -e "display alert \"myVita DEMO\" message \"$1 Ver $LOG\"" >/dev/null 2>&1; exit 1; }

cd "$ROOT" || fail "Pasta do projeto não encontrada."

# A port that is already open is only reused if the process holding it runs from
# this project. Otherwise (e.g. a Vite from another myVita copy on 5173) the
# window would load a different frontend/API, so stop and say which process it is.
listener_pid() { /usr/sbin/lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | head -1; }
listener_cwd() { /usr/sbin/lsof -a -p "$1" -d cwd -Fn 2>/dev/null | /usr/bin/sed -n 's/^n//p' | head -1; }
require_owner() {  # port, expected directory, label
  local pid cwd
  pid="$(listener_pid "$1")"
  [ -n "$pid" ] || return 0
  cwd="$(listener_cwd "$pid")"
  case "$cwd/" in
    "$2"/*) echo "porta $1 reutilizada: PID $pid em $cwd" ;;
    *) fail "A porta $1 ($3) está ocupada pelo PID $pid a partir de ${cwd:-pasta desconhecida}, que não é $2. Termina esse processo (kill $pid) e volta a abrir a app. Não abro um $3 de outra pasta." ;;
  esac
}
require_demo_postgres() {  # the DEMO cluster is identified by its data directory
  local pid cmd
  pid="$(listener_pid 5434)"
  [ -n "$pid" ] || return 0
  cmd="$(/bin/ps -o command= -p "$pid" 2>/dev/null)"
  case "$cmd" in
    *"-D $LOCAL/pgdata "*) echo "porta 5434 reutilizada: PostgreSQL DEMO (PID $pid)" ;;
    *) fail "A porta 5434 está ocupada pelo PID $pid, que não é o PostgreSQL DEMO em $LOCAL/pgdata." ;;
  esac
}

require_demo_postgres
require_owner 8000 "$ROOT/backend" "backend"
require_owner 5173 "$ROOT/frontend" "frontend Vite"

up 127.0.0.1 5434 || {
  rm -f "$LOCAL/pgdata/postmaster.pid.stale"
  pg_ctl -D "$LOCAL/pgdata" -o "-h 127.0.0.1 -p 5434 -k $LOCAL" -l "$LOGS/postgres.log" start >/dev/null
  wait_for up 127.0.0.1 5434 || fail "PostgreSQL DEMO não arrancou."
}
up 127.0.0.1 8000 || {
  nohup python3 "$ROOT/backend/dev_only/run_local.py" >"$LOGS/api.log" 2>&1 &
  wait_for up 127.0.0.1 8000 || fail "API FastAPI não arrancou."
}
up localhost 5173 || {
  (cd "$ROOT/frontend" && nohup node_modules/.bin/vite --host localhost --port 5173 --strictPort >"$LOGS/vite.log" 2>&1 &)
  wait_for up localhost 5173 || fail "Vite não arrancou."
}
echo "services ready"
BIN="$(dirname "$0")/myvita-desktop-bin"
# The DEMO app must be the Tauri *dev* binary (cargo build), which loads the Vite
# devUrl. A `tauri build` binary embeds the production frontend, where the DEMO
# profiles are compiled out by design (import.meta.env.DEV is false).
if /usr/bin/strings -a "$BIN" | /usr/bin/grep -qE '/assets/index-[A-Za-z0-9_-]+\.js'; then
  fail "O binário instalado embute o frontend de produção (sem modo DEMO). Instala target/debug/myvita-desktop de um cargo build."
fi
exec "$BIN" "$@"
