#!/usr/bin/env bash
# Start the SVG tracing API (Linux/macOS). Override PORT / HOST / WORKERS via env.
set -euo pipefail
cd "$(dirname "$0")"
exec python3 -m uvicorn app:app \
  --host "${HOST:-0.0.0.0}" \
  --port "${PORT:-8008}" \
  --workers "${WORKERS:-1}"
