# Galexia Creative Agency Ltd Project Management and Client Relationship Manager

Private app at https://bos.galexia.agency, protected by the existing BOS
Cloudflare Access application. The frontend runs on the `bos` Cloudflare Worker;
the separate API remains at https://api.galexia.agency.

## Build Setup

Yearly accounts run from 1 October to 30 September. Set `COMPANY_INCORPORATION`
to the actual incorporation date. The initial September weeks are included in
the first accounting period, ending on 30 September the following year. The
current accounting period is marked YTD.

```bash
# install dependencies
$ yarn install

# serve the frontend with hot reload at localhost:3000
$ yarn start

# generate static project
$ yarn generate
```

Keep Node 16.16.0 and Yarn 1.22.19 for the Nuxt 2 application. Set the public
`PANDLE_COMPANY_ID` and `COMPANY_INCORPORATION` variables before generation; Nuxt
embeds them in the static output. Application modernisation is separate from
this hosting migration.

## Cloudflare hosting

Use Node 24.12.0 or newer for the isolated hosting tools in `cloudflare/`:

```sh
cd cloudflare
npm ci
npm test
npm run check
npm run deploy
```

Generate `dist/` first using the application's Node 16 toolchain. `npm run check`
bundles the Worker without deploying. `npm run dev` starts a local Worker serving
the generated assets. The Worker validates the existing Access JWT on every
request; a local preview without a valid assertion intentionally returns 401.

The Worker serves deep links through the SPA fallback, preserves the existing
security headers, caches hashed Nuxt assets for a year, and revalidates HTML and
the PWA service worker. `workers.dev` and deployment preview URLs are disabled.
`X-BOS-Hosting: cloudflare` identifies a response served by this Worker.

The existing `/.netlify/functions/pandle_request`, `upload-image`, and
`delete-image` URLs now execute in the Worker. Keeping these URLs also supports
already-open clients and cached PWA sessions. Cloudinary remains the image
provider; there is no storage or frontend framework migration in this change.
The old `functions/` implementations and `netlify.toml` remain only for rollback
and the legacy Netlify hostname's redirect.

Configure these five Worker secrets with `wrangler secret bulk` or the Cloudflare
dashboard, never in frontend build variables or committed files:

- `PANDLE_USERNAME`
- `PANDLE_PASSWORD`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

`ACCESS_TEAM_DOMAIN` and the existing BOS application's `ACCESS_AUD` are recorded
in `wrangler.jsonc`. Keep the Access application and its policy in place.

## Continuous deployment

The GitHub repository is connected to the `bos` Worker's Builds settings:

- Production branch: `master`; disable non-production deployment builds.
- Root directory: repository root.
- Build command: `bash cloudflare/build.sh`.
- Deploy command: `npm --prefix cloudflare run deploy`.
- Build variables: `NODE_VERSION=24.12.0`, `SKIP_DEPENDENCY_INSTALL=1`, plus the
  existing public `PANDLE_COMPANY_ID` and `COMPANY_INCORPORATION` values.

The build script installs and generates the legacy app using an isolated Node 16
and Yarn 1 toolchain, then installs and tests the Worker using Node 24. Cloudflare
Builds supplies deployment credentials. GitHub Actions runs the same generation,
accounting checks, hosting tests, and dry run on pull requests. Set the two public
build values as GitHub repository Actions variables as well.

## Cutover and rollback

The December 2026 cutover replaced the proxied `galexia-crm.netlify.app` CNAME
with a Cloudflare Worker Custom Domain for `bos.galexia.agency`. The Worker serves
all content directly from its asset binding and never fetches the Netlify origin.
The existing BOS Access application and policy remain in front of this hostname.

For rollback, first remove the Worker Custom Domain and any remaining
`bos.galexia.agency/*` Worker route, then recreate the original proxied CNAME:
`bos` -> `galexia-crm.netlify.app`, TTL Auto. Keep the retained Netlify deployment
available for recovery. This changes frontend hosting only; it does not roll
back the migrated API or D1 data.

The Netlify-owned `galexia-crm.netlify.app` hostname retains its redirect to BOS.
Netlify application builds are stopped after Cloudflare's production build
succeeds.
