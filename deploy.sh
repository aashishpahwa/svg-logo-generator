#!/usr/bin/env bash
set -euo pipefail

SSH_PORT="${SSH_PORT:-41614}"
SSH_USER="${SSH_USER:-root}"
SSH_HOST="${SSH_HOST:?set SSH_HOST to your server}"
PROJECT_DIR="${PROJECT_DIR:-/workspace/Vector-Vision}"
DEPLOY_REF="${DEPLOY_REF:-HEAD}"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
ARCHIVE_BASENAME="Vector-Vision-${TIMESTAMP}.tar.gz"
REMOTE_ARCHIVE="/workspace/${ARCHIVE_BASENAME}"
LOCAL_ARCHIVE="$(mktemp "${TMPDIR:-/tmp}/vector-vision-deploy.XXXXXX.tar.gz")"
SSH_TARGET="${SSH_USER}@${SSH_HOST}"

cleanup() {
    rm -f "${LOCAL_ARCHIVE}"
}

trap cleanup EXIT

echo "Starting deployment to Vast.ai"
echo "Deploy ref: ${DEPLOY_REF}"

git rev-parse --verify "${DEPLOY_REF}" >/dev/null

echo "Creating deploy archive"
git archive --format=tar.gz --output="${LOCAL_ARCHIVE}" "${DEPLOY_REF}"

# A deploy needs room for the upload, the unpacked folder with node_modules and a backup
# archive. On a full disk scp fails with a cryptic "scp: write remote ... Failure", so check
# first and say what to delete.
MIN_FREE_GB="${MIN_FREE_GB:-3}"
echo "Checking free space on ${SSH_TARGET}:/workspace"
# Tag the value so a login banner or other stray output can't be mistaken for it.
FREE_KB="$(ssh -p "${SSH_PORT}" "${SSH_TARGET}" "df -Pk /workspace | awk 'NR==2 {print \"FREE_KB=\" \$4}'" \
    | sed -n 's/^FREE_KB=//p' | tail -n 1)"
case "${FREE_KB}" in
    ''|*[!0-9]*)
        echo "Could not read free space on /workspace (got '${FREE_KB}')" >&2
        exit 1
        ;;
esac
FREE_GB_TEXT="$(awk -v kb="${FREE_KB}" 'BEGIN { printf "%.1f", kb / 1048576 }')"
if [ "${FREE_KB}" -lt $((MIN_FREE_GB * 1048576)) ]; then
    echo "Not enough disk space on the server: ${FREE_GB_TEXT} GB free on /workspace, need at least ${MIN_FREE_GB} GB." >&2
    echo "Free space by deleting old copies (keep the newest 2 of each):" >&2
    echo "  /workspace/Vector-Vision.prev-*  /workspace/Vector-Vision.new-*" >&2
    echo "  /workspace/backups/Vector-Vision-*.tar.gz  /workspace/Vector-Vision-*.tar.gz" >&2
    exit 1
fi
echo "${FREE_GB_TEXT} GB free on /workspace"

echo "Uploading archive to ${SSH_TARGET}"
scp -P "${SSH_PORT}" "${LOCAL_ARCHIVE}" "${SSH_TARGET}:${REMOTE_ARCHIVE}"

echo "Applying archive on server"
ssh -p "${SSH_PORT}" "${SSH_TARGET}" \
    "PROJECT_DIR='${PROJECT_DIR}' REMOTE_ARCHIVE='${REMOTE_ARCHIVE}' TIMESTAMP='${TIMESTAMP}' bash -s" <<'EOF'
set -euo pipefail

BACKUP_DIR="/workspace/backups"
PREV_DIR="${PROJECT_DIR}.prev-${TIMESTAMP}"
NEW_DIR="${PROJECT_DIR}.new-${TIMESTAMP}"

mkdir -p "${BACKUP_DIR}"
rm -rf "${NEW_DIR}"
mkdir -p "${NEW_DIR}"

tar -xzf "${REMOTE_ARCHIVE}" -C "${NEW_DIR}"

if [ -d "${PROJECT_DIR}" ]; then
    tar -czf "${BACKUP_DIR}/Vector-Vision-${TIMESTAMP}.tar.gz" -C /workspace Vector-Vision
fi

if [ -f "${PROJECT_DIR}/.env" ]; then
    cp "${PROJECT_DIR}/.env" "${NEW_DIR}/.env"
fi

if [ -f "${PROJECT_DIR}/.env.bak" ]; then
    cp "${PROJECT_DIR}/.env.bak" "${NEW_DIR}/.env.bak"
fi

rm -f "${REMOTE_ARCHIVE}"

# Install and build in the new folder while the old one keeps serving. The running server
# reads files from ${PROJECT_DIR}/dist, so swapping before the build served "Not Found"
# for the whole build. A failed build now leaves the live site untouched.
cd "${NEW_DIR}"

echo "Installing Python dependencies"
df -h /workspace /tmp || true
python3 -m pip install --no-build-isolation -r requirements.txt --break-system-packages --no-cache-dir

echo "Installing Node dependencies"
npm install

echo "Building application"
echo "--- build environment ---"
echo "node=$(node -v)"
echo "npm=$(npm -v)"
free -h || true
df -h /workspace || true

if ! npm run build; then
    echo "Initial build failed; collecting diagnostics before retry"
    free -h || true
    df -h /workspace || true
    rm -rf node_modules/.vite
    sleep 2
    echo "Retrying build once"
    npm run build
fi

echo "Swapping in the new build"
cd /workspace
if [ -d "${PROJECT_DIR}" ]; then
    rm -rf "${PREV_DIR}"
    mv "${PROJECT_DIR}" "${PREV_DIR}"
fi
mv "${NEW_DIR}" "${PROJECT_DIR}"
cd "${PROJECT_DIR}"

echo "Reloading PM2"
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save

if [ -f "scripts/install_recovery_cron.sh" ]; then
    echo "Installing recovery cron"
    bash scripts/install_recovery_cron.sh
fi

echo "Runtime status snapshot"
echo "--- pm2 list ---"
pm2 list || true
echo "--- cloudflared binary ---"
command -v cloudflared || true
echo "--- cloudflared processes ---"
pgrep -fa cloudflared || true
echo "--- tunnel token present (.env) ---"
if [ -f ".env" ] && grep -q '^CLOUDFLARE_TUNNEL_TOKEN=' .env; then
    echo "CLOUDFLARE_TUNNEL_TOKEN=present"
else
    echo "CLOUDFLARE_TUNNEL_TOKEN=missing"
fi

echo "Verifying deployment health"
HEALTHY=0
for i in $(seq 1 40); do
    if curl -fsS http://localhost:5000/health >/dev/null; then
        echo "Health check passed"
        HEALTHY=1
        break
    fi
    echo "Waiting for server... (${i}/40)"
    sleep 2
done

if [ "${HEALTHY}" -ne 1 ]; then
    echo "Health check failed after restart"
    tail -n 50 ~/.pm2/logs/vector-vision-error.log || true
    exit 1
fi

# Every deploy leaves a ~1.2 GB rollback folder and a ~430 MB backup archive. Nothing deleted
# them, and on 2026-11-27 they filled the 40 GB disk. Keep the newest KEEP_COPIES of each.
# Only paths matching these exact patterns are removed: never ${PROJECT_DIR} itself,
# /workspace/models or .env. A cleanup failure only warns, since the deploy already succeeded.
KEEP_COPIES=2

remove_path() {
    case "$1" in
        "${PROJECT_DIR}.prev-"*|"${PROJECT_DIR}.new-"*|"${BACKUP_DIR}/Vector-Vision-"*.tar.gz|/workspace/Vector-Vision-*.tar.gz) ;;
        *) echo "Refusing to delete unexpected path: $1"; return 0 ;;
    esac
    # Never delete this deploy's own copies, even if a clock or timezone difference between
    # deploy machines (CI is UTC) makes their timestamps sort older than earlier ones.
    case "$1" in
        "${PROJECT_DIR}"|"${REMOTE_ARCHIVE}"|"${PREV_DIR}"|"${BACKUP_DIR}/Vector-Vision-${TIMESTAMP}.tar.gz") return 0 ;;
    esac
    echo "Deleting $1"
    rm -rf -- "$1" || echo "Warning: could not delete $1"
}

# Arguments are glob matches, which bash sorts by name, so the oldest timestamp comes first.
keep_newest() {
    local keep="$1"
    shift
    local remove_count=$(( $# - keep ))
    local path
    for path in "$@"; do
        [ "${remove_count}" -gt 0 ] || break
        remove_path "${path}"
        remove_count=$(( remove_count - 1 ))
    done
}

prune_old_copies() (
    LC_ALL=C
    shopt -s nullglob
    keep_newest "${KEEP_COPIES}" "${PROJECT_DIR}".prev-*
    keep_newest "${KEEP_COPIES}" "${BACKUP_DIR}"/Vector-Vision-*.tar.gz
    # The current build was moved into ${PROJECT_DIR}, so any .new-* left is from a failed deploy.
    for path in "${PROJECT_DIR}".new-* /workspace/Vector-Vision-*.tar.gz; do
        remove_path "${path}"
    done
)

echo "Deleting old deploy copies"
prune_old_copies || echo "Warning: cleanup of old deploy copies did not finish"
df -h /workspace || true
EOF

echo "Deployment finished"
