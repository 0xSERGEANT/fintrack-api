# syntax=docker/dockerfile:1
# The image of staging (ADR 0014). `make image` builds it and checks it (T4-AC-6). Its start applies
# the migrations (scripts/start.sh, ADR 0018), so it holds the Prisma CLI.

FROM node:24.24.0-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/accounts/package.json packages/accounts/

FROM base AS build
# Install scripts are not needed: argon2 ships its binaries, and Prisma is only asked to generate.
RUN pnpm install --frozen-lockfile --ignore-scripts
# .dockerignore is an allow list, so this is only what the build reads.
COPY . .
ARG GIT_SHA
RUN pnpm exec prisma generate && node scripts/write-build-info.mjs && pnpm exec tsc -p packages/accounts/tsconfig.build.json && pnpm exec nest build

FROM base AS dependencies
# Without --no-optional, pnpm also installs `prisma` and `typescript`, the optional peers of
# @prisma/client that are devDependencies here.
RUN pnpm install --frozen-lockfile --prod --no-optional --ignore-scripts
# The one script that is needed: it downloads the schema engine of `prisma migrate deploy`.
RUN pnpm rebuild @prisma/engines

FROM node:24.24.0-alpine
# Links the package in the registry to the repository, so its workflows may push to it.
LABEL org.opencontainers.image.source="https://github.com/0xSERGEANT/fintrack-api"
ENV NODE_ENV=production
# A statement of a year makes thousands of objects. With the default young generation of 16 MB half of
# its processor time is garbage collection (T5-PERF-4).
ENV NODE_OPTIONS=--max-semi-space-size=32
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# node_modules/@fintrack/accounts links to this folder.
COPY packages/accounts/package.json ./packages/accounts/
COPY --from=build /app/packages/accounts/dist ./packages/accounts/dist
COPY package.json prisma.config.mjs ./
COPY prisma ./prisma
COPY scripts/start.sh scripts/db-indexes.mjs ./scripts/
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["sh", "scripts/start.sh"]
