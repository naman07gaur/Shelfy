# syntax=docker/dockerfile:1.7
#
# Shelfy production image. Targets:
#   runner  the web app (Next.js standalone server, ~250 MB, runs as the unprivileged "node" user)
#   tools   full toolchain for one-off jobs: migrations, seed, admin:grant, wallet:reconcile
#
# The build prerenders pages from the database, so it needs the production settings. They're
# passed as a BuildKit secret (never stored in a layer):
#   docker compose -f docker-compose.prod.yml build   (see scripts/deploy.sh)

ARG NODE_IMAGE=node:22-bookworm-slim

# ---- base: Node 22, pnpm, and the Amazon RDS CA bundle --------------------------------------
FROM ${NODE_IMAGE} AS base
# Keep PNPM_VERSION in sync with "packageManager" in package.json.
ARG PNPM_VERSION=10.11.0
ENV NEXT_TELEMETRY_DISABLED=1 \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# Download pnpm once, into a shared folder readable by the unprivileged "node" user
# (otherwise every `pnpm` call as that user asks to download it again).
RUN corepack enable \
 && corepack prepare "pnpm@${PNPM_VERSION}" --activate \
 && chmod -R a+rX /opt/corepack
# RDS certificates aren't in Node's default trust store; this lets `sslmode=verify-full` work.
# (Its own folder: ADD --chmod would also apply 644 to any parent directories it creates.)
ADD https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /opt/rds/global-bundle.pem
RUN chmod 755 /opt/rds && chmod 644 /opt/rds/global-bundle.pem
ENV NODE_EXTRA_CA_CERTS=/opt/rds/global-bundle.pem
WORKDIR /app

# ---- deps: install once (cached until the lockfile changes) and generate the Prisma client ---
FROM base AS deps
# Prisma's migration engine needs OpenSSL (the slim image doesn't ship it).
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
# prisma.config.ts requires DATABASE_URL to be set even for `prisma generate`; nothing connects.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    pnpm install --frozen-lockfile

# ---- tools: migrations, seed and ops scripts ------------------------------------------------
FROM deps AS tools
COPY . .
ENV NODE_ENV=production
USER node
CMD ["pnpm", "db:deploy"]

# ---- builder: next build with production settings mounted as a secret -----------------------
FROM deps AS builder
COPY . .
# public/ may be empty, and git doesn't keep empty folders, so make sure it exists.
RUN --mount=type=secret,id=appenv,target=/app/.env.production.local,required=true \
    mkdir -p public \
 && pnpm build \
 # Next copies env files into the standalone output; make sure no secret reaches the image.
 && rm -f .next/standalone/.env*

# ---- runner: the slim production server -----------------------------------------------------
FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --chown=node:node docker/cron.mjs ./docker/cron.mjs
# Only used if STORAGE_DRIVER=local (not recommended in production; use S3).
RUN mkdir -p /app/storage && chown node:node /app/storage
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
