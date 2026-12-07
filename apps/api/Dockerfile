# Multi-stage Dockerfile for @pt-abc/api (NestJS + Prisma)
FROM node:22-alpine AS builder

RUN apk add --no-cache openssl python3 make g++
RUN corepack enable

WORKDIR /app

# Copy workspace manifests first for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN pnpm install --frozen-lockfile --filter @pt-abc/shared --filter @pt-abc/api...

# Copy source files
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

# Build shared package, generate Prisma client, and build API
RUN pnpm --filter @pt-abc/shared build
RUN pnpm --filter @pt-abc/api prisma:generate
RUN pnpm --filter @pt-abc/api build

FROM node:22-alpine AS runner

RUN apk add --no-cache openssl
RUN corepack enable

WORKDIR /app

ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

WORKDIR /app/apps/api

EXPOSE 3001

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "dist/main"]
