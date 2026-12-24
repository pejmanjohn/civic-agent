#!/bin/sh
# Hundreds of other people's packages build the website. Here they see the repository, can write only in site/, and never meet the token that publishes.
set -eu
root=${1:-$PWD}
exec docker run --rm --init --user "$(id -u):$(id -g)" --cap-drop=ALL --security-opt=no-new-privileges \
  --env HOME=/tmp --env ASTRO_TELEMETRY_DISABLED=1 --env NODE_OPTIONS="${NODE_OPTIONS:-}" \
  --mount "type=bind,src=$root,dst=/work,readonly" --mount "type=bind,src=$root/site,dst=/work/site" --workdir /work/site \
  node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 \
  sh -c "npm ci --no-audit --no-fund && npm run build"
