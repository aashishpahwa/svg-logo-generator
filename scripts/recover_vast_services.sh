#!/bin/bash
set -euo pipefail

PROJECT_DIR="/workspace/Vector-Vision"
LOG_FILE="$PROJECT_DIR/recovery.log"
HEALTH_URL="http://localhost:5000/health"

mkdir -p "$PROJECT_DIR"

log() {
  printf '%s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$1" >> "$LOG_FILE"
}

cd "$PROJECT_DIR"

if [ ! -f "ecosystem.config.cjs" ]; then
  log "skip: missing ecosystem.config.cjs"
  exit 0
fi

if [ ! -d "dist" ]; then
  log "dist missing, building app"
  npm run build >> "$LOG_FILE" 2>&1
fi

need_restart=0

if ! pm2 describe vector-vision >/dev/null 2>&1; then
  log "vector-vision missing from pm2"
  need_restart=1
elif ! pm2 describe cloudflared-tunnel >/dev/null 2>&1; then
  log "cloudflared-tunnel missing from pm2"
  need_restart=1
elif ! curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
  log "health check failed, scheduling restart"
  need_restart=1
fi

if [ "$need_restart" -eq 1 ]; then
  log "starting or reloading pm2 ecosystem"
  pm2 startOrReload ecosystem.config.cjs --update-env >> "$LOG_FILE" 2>&1
  pm2 save >> "$LOG_FILE" 2>&1
fi

for _ in $(seq 1 30); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    log "recovery check ok"
    exit 0
  fi
  sleep 2
done

log "recovery check failed after restart attempt"
exit 1
