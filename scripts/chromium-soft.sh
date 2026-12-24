#!/usr/bin/env bash
# Starts Chromium with software graphics for servers without a GPU.
# The sandbox is off because this container does not allow it: use only for local, trusted pages.
# The last flags win, so these override the graphics flags a render script passes.
exec "${CHROMIUM_BIN:-/usr/bin/chromium}" "$@" \
  --no-sandbox --disable-dev-shm-usage \
  --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader
