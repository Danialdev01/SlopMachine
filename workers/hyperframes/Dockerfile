FROM node:22.24.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium=156.0.8078.149-1~deb12u1 ffmpeg=7:5.1.9-0+deb12u1 \
    libseccomp2=2.5.4-1+deb12u1 python3 && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/hyperframes
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY src ./src
COPY compositions ./compositions
USER node
WORKDIR /scratch
ENTRYPOINT ["/usr/bin/python3","-I","/opt/hyperframes/src/limits.py"]
