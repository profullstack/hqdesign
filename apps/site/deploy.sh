#!/bin/sh
# Build the static site and (re)start its container on dev2. The edge (cli-tools dev2/edge/edge.json)
# routes hqdesign.pwa.pit.world to 127.0.0.1:$PORT.
set -eu
cd "$(dirname "$0")"
PORT="${PORT:-3394}"
node build.mjs
docker build -q -t hqdesign-site:latest . >/dev/null
docker rm -f hqdesign-site >/dev/null 2>&1 || true
docker run -d --name hqdesign-site --restart unless-stopped --memory 96m -p "127.0.0.1:${PORT}:80" hqdesign-site:latest >/dev/null
sleep 1
curl -fsS -o /dev/null -w "hqdesign-site up on 127.0.0.1:${PORT} (HTTP %{http_code})\n" "http://127.0.0.1:${PORT}/"
docker image prune -f >/dev/null 2>&1 || true
