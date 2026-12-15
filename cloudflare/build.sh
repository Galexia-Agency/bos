#!/usr/bin/env bash
set -euo pipefail

# Run this from the repository root on the Cloudflare Linux build image.
# Keep Nuxt 2's build runtime separate from Wrangler's runtime.
: "${PANDLE_COMPANY_ID:?Set the public Pandle company ID}"
: "${COMPANY_INCORPORATION:?Set the public incorporation date}"
export NUXT_TELEMETRY_DISABLED=1
export WRANGLER_SEND_METRICS=false
export WRANGLER_HIDE_BANNER=true
npx --yes --package=node@16.16.0 --package=yarn@1.22.19 --call 'node --version && yarn install --frozen-lockfile --non-interactive && yarn test:accounts && yarn generate'
npm --prefix cloudflare ci
npm --prefix cloudflare test
npm --prefix cloudflare run check
