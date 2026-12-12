# syntax=docker/dockerfile:1.7
# Independent Jadera cloud; legacy desktop/Web code never enters the runner.
FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS builder
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@10.30.3 --activate
WORKDIR /repo
COPY agent-server ./agent-server
COPY portals/cloud ./portals/cloud
RUN --mount=type=secret,id=node_auth_token --mount=type=cache,id=jadera-agent-pnpm,target=/pnpm/store \
    pnpm --dir agent-server install --frozen-lockfile
RUN pnpm --dir agent-server type-check && pnpm --dir agent-server build
RUN --mount=type=secret,id=node_auth_token --mount=type=cache,id=jadera-cloud-pnpm,target=/pnpm/store \
    NODE_AUTH_TOKEN="$(cat /run/secrets/node_auth_token 2>/dev/null || true)" pnpm --dir portals/cloud install --frozen-lockfile
RUN pnpm --dir portals/cloud build && pnpm --dir portals/cloud check:boundary

FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS runner
WORKDIR /app
ARG APP_VERSION=dev
ARG GIT_SHA=unknown
ARG BUILD_TIME=unknown
ENV NODE_ENV=production PORT=4070 HOSTNAME=0.0.0.0 \
    APP_VERSION=${APP_VERSION} GIT_SHA=${GIT_SHA} BUILD_TIME=${BUILD_TIME}
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=builder --chown=1001:1001 /repo/portals/cloud/.next/standalone ./
COPY --from=builder --chown=1001:1001 /repo/portals/cloud/.next/static ./portals/cloud/.next/static
COPY --from=builder --chown=1001:1001 /repo/portals/cloud/public ./portals/cloud/public
USER nextjs
EXPOSE 4070
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "require('http').get('http://127.0.0.1:4070/api/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node","portals/cloud/server.js"]
