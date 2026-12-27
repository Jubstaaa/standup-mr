# hadolint ignore=DL3057
FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS dev
RUN apk add --no-cache git \
    && git config --system safe.directory /app \
    && install -d -o bun -g bun /app /app/node_modules /app/remote/node_modules /data
WORKDIR /app
USER bun
ENTRYPOINT ["sh", "-c", "bun install --frozen-lockfile && exec \"$@\"", "--"]
CMD ["bun", "run", "dev"]

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8

ARG RELEASE_ID
RUN echo "apt refresh ${RELEASE_ID}" \
    && apt-get update \
    && apt-get -y --no-install-recommends upgrade \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
LABEL service=standup-mr

COPY package.json bun.lock ./
COPY remote/package.json remote/package.json
RUN bun install --frozen-lockfile --production --omit=peer

COPY src src
COPY skills skills
COPY assets assets
COPY remote/tsconfig.json remote/tsconfig.json
COPY remote/src remote/src
COPY remote/drizzle remote/drizzle

ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_PATH=/data/standup.db

RUN mkdir -p /data && chown bun:bun /data
USER bun

ENV SENTRY_RELEASE=$RELEASE_ID

EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
    CMD ["bun", "-e", "const r = await fetch(`http://127.0.0.1:${process.env.PORT}/health`); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "--env-file=/run/secrets/app.env", "remote/src/index.ts"]
