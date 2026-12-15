#!/usr/bin/env bash
set -euo pipefail
export WRANGLER_SEND_METRICS=false
export WRANGLER_HIDE_BANNER=true
npx --yes --package=node@24.22.1 --call 'node --version && npm --prefix cloudflare run deploy'
