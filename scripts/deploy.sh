#!/usr/bin/env bash
# Build and (re)start Shelfy on the EC2 server. Run from anywhere: ./scripts/deploy.sh
#   --no-pull   deploy the code as it is (skip git pull)
# Steps: pull → build tools image → migrate DB → seed reference data → build app → restart → health check.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=.env.production
[[ -f $ENV_FILE ]] || { echo "Missing $ENV_FILE (copy .env.production.example)"; exit 1; }
chmod 600 "$ENV_FILE"

if [[ "${1:-}" != "--no-pull" ]]; then
  git pull --ff-only
fi

export APP_TAG
APP_TAG="$(git rev-parse --short HEAD)"
compose=(docker compose --env-file "$ENV_FILE" -f docker-compose.prod.yml)

echo "▶ Deploying $APP_TAG"

echo "▶ Building tools image"
"${compose[@]}" --profile tools build tools

echo "▶ Applying database migrations"
"${compose[@]}" --profile tools run --rm tools pnpm db:deploy

echo "▶ Seeding reference data (idempotent)"
"${compose[@]}" --profile tools run --rm tools pnpm db:seed

echo "▶ Building app image (prerenders against the database)"
"${compose[@]}" build app

echo "▶ Starting containers"
"${compose[@]}" up -d --remove-orphans app cron

echo -n "▶ Waiting for the app to be healthy "
for _ in $(seq 1 40); do
  status="$(docker inspect -f '{{.State.Health.Status}}' "$("${compose[@]}" ps -q app)" 2>/dev/null || true)"
  if [[ $status == healthy ]]; then
    echo "✓"
    docker tag "shelfy-app:$APP_TAG" shelfy-app:latest
    docker image prune -f >/dev/null
    echo "✓ Shelfy $APP_TAG is live. Previous images are kept for rollback: docker images shelfy-app"
    exit 0
  fi
  echo -n "."
  sleep 3
done
echo
echo "✗ App did not become healthy. Recent logs:"
"${compose[@]}" logs --tail 80 app
exit 1
