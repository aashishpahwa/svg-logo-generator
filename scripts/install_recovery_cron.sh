#!/bin/bash
set -euo pipefail

PROJECT_DIR="/workspace/Vector-Vision"
RECOVERY_SCRIPT="$PROJECT_DIR/scripts/recover_vast_services.sh"

if [ ! -f "$RECOVERY_SCRIPT" ]; then
  echo "Recovery script not found: $RECOVERY_SCRIPT" >&2
  exit 1
fi

TMP_CRON="$(mktemp)"
crontab -l 2>/dev/null > "$TMP_CRON" || true

grep -vF "$RECOVERY_SCRIPT" "$TMP_CRON" > "${TMP_CRON}.next" || true
mv "${TMP_CRON}.next" "$TMP_CRON"

{
  cat "$TMP_CRON"
  echo "@reboot /bin/bash $RECOVERY_SCRIPT"
  echo "*/5 * * * * /bin/bash $RECOVERY_SCRIPT"
} | crontab -

rm -f "$TMP_CRON"
