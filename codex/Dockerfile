# The Codex service: the unmodified Codex CLI and a small HTTP server around it. Build it from the repository root.
# It holds no Chrome, no ffmpeg, no Python and nothing of the skill pack; the pack arrives through PUT /pack.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts
COPY . .
RUN node build-worker.mjs

# Debian 13, because its setpriv can set Landlock file rules.
FROM node:24-trixie-slim
ENV NODE_ENV=production PORT=3200 CODEX_DATA=/data CODEX_BIN=/opt/codex/bin/codex CODEX_SANDBOX=landlock
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git && rm -rf /var/lib/apt/lists/* \
  && npm install --global --omit=dev @openai/codex@0.179.0 && npm cache clean --force \
  # Start the program itself, not its Node wrapper: the wrapper would keep an API key in a process that commands can read.
  && ln -s "$(dirname "$(dirname "$(find /usr/local/lib/node_modules/@openai -path '*/vendor/*/bin/codex' -type f)")")" /opt/codex \
  && ln -s /opt/codex/codex-path/rg /usr/local/bin/rg \
  && /opt/codex/bin/codex --version && rg --version && setpriv --help | grep -q landlock-rule \
  && mkdir /data && chown node:node /data && chmod 700 /data
WORKDIR /app
COPY --from=build /app/build/codex ./
USER node
VOLUME /data
EXPOSE 3200
CMD ["node", "index.mjs"]
