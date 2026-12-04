#!/usr/bin/env bash
# Run a package script against production, inside the tools container. Examples:
#   ./scripts/prod.sh admin:grant you@yourdomain.in
#   ./scripts/prod.sh wallet:reconcile
#   ./scripts/prod.sh wallet:backfill-starter
# Other compose commands:  ./scripts/prod.sh compose logs -f app
set -euo pipefail
cd "$(dirname "$0")/.."
export APP_TAG="${APP_TAG:-$(git rev-parse --short HEAD)}"
compose=(docker compose --env-file .env.production -f docker-compose.prod.yml)

if [[ "${1:-}" == "compose" ]]; then
  shift
  exec "${compose[@]}" "$@"
fi
[[ $# -ge 1 ]] || { sed -n '2,7p' "$0"; exit 1; }
# Build the tools image for this commit if it doesn't exist yet.
docker image inspect "shelfy-tools:$APP_TAG" >/dev/null 2>&1 || "${compose[@]}" --profile tools build tools
exec "${compose[@]}" --profile tools run --rm -T tools pnpm "$@"
