FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18

ARG APT_REFRESH=unset
RUN echo "apt refresh ${APT_REFRESH}" \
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

EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
    CMD ["bun", "-e", "const r = await fetch(`http://127.0.0.1:${process.env.PORT}/health`); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "--env-file=/run/secrets/app.env", "remote/src/index.ts"]
