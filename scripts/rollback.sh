#!/usr/bin/env bash
# Switch the running app back to an earlier image: ./scripts/rollback.sh <git-sha>
# List available images with: docker images shelfy-app
# Note: database migrations are forward-only and are NOT rolled back. Shelfy's migrations
# only add things, so an older app normally runs fine on a newer schema.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# -eq 1 ]] || { echo "Usage: $0 <git-sha>"; docker images shelfy-app; exit 1; }
docker image inspect "shelfy-app:$1" >/dev/null
export APP_TAG="$1"
docker compose --env-file .env.production -f docker-compose.prod.yml up -d app cron
echo "✓ Rolled back to $1"
