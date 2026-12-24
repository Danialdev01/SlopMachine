# Two images from one build: "app" for the web pages and one-off commands, "worker" adds the tools that install the renderer on Modal.
# Neither holds Chrome or video tools: drawing and encoding happen on Modal. Codex has its own image in codex/Dockerfile.
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-slim AS app
ENV NODE_ENV=production PORT=3000 STORAGE_DIR=/data
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/server/db/migrations ./server/db/migrations
USER node
VOLUME /data
EXPOSE 3000
CMD ["node_modules/.bin/react-router-serve", "./build/server/index.js"]

FROM app AS worker
USER root
COPY modal/requirements-deploy.txt /tmp/requirements.txt
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
 && python3 -m venv /opt/modal && /opt/modal/bin/pip install --no-cache-dir -r /tmp/requirements.txt \
 && rm -rf /var/lib/apt/lists/* /tmp/requirements.txt
COPY --chown=node:node modal ./modal
ENV MODAL_PYTHON=/opt/modal/bin/python
USER node
CMD ["node", "build/worker/index.js"]
