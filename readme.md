# BOS

> **Migration in progress.** This is the combined Nuxt 4 app. Work lands on the `next` branch; `master` still deploys the previous frontend and API until cutover.

## How it fits together

One Nuxt 4 app on Cloudflare Workers with Drizzle and D1. Row types, validation and form options all derive from `shared/db/schema.ts`.

- **REST** under `/api`, called with typed `$fetch`. `GET /api/bootstrap` returns everything for first load. Lists and cards, clients, contacts, projects and products are created with `POST` and changed with `PATCH`; lists and cards also move (`POST .../move`, positioned after a named neighbour) and delete. `POST /api/jobs/*` refreshes Pandle data.
- **Edits carry a version.** A `PATCH` sends only the changed fields and the `version` they were based on. If the row has moved on, nothing is written and the response is `409` with the current row in `data.current`, so the client can merge.
- **Realtime.** `/ws` upgrades to a WebSocket held by the `BosRoom` Durable Object (hibernation API, so idle tabs cost nothing). Edits go over HTTP; after the write commits the API broadcasts a typed event (`shared/events.ts`). A tab applies a row only if its `version` is newer, and refetches `/api/bootstrap` on reconnect. D1 is always the source of truth, so a missed event heals itself. The upgrade checks the Access token (header or `CF_Authorization` cookie) and the `Origin`.
- **Images.** `POST /api/images` takes the raw image (PNG, JPEG, GIF or WebP, 10 MB), stores it as a private Cloudflare Image and returns `/api/images/:id`. Pictures are only served through the app, so they sit behind Access. A nightly job deletes uploads no card has referenced for a week.
- **Pandle** writes are three fixed actions (create customer, update customer, create project). They are never retried, because a repeated create would duplicate the record.
- `worker/index.ts` is the Worker entry. It wraps Nitro's build to add `/ws` and export `BosRoom`, so run `pnpm build` before `pnpm preview`, which runs the Worker with its Durable Object. `pnpm dev` serves the HTTP API only.
- **Frontend.** A Vue 3 single-page app in `app/` (Pinia, typed `$fetch`, Tiptap, Chart.js, Bulma 1 in its light theme), served from the same Worker. `useDataStore` holds every row and the derived views; `useRealtime` keeps the WebSocket open and applies events by version. Forms are generated from the field maps in `shared/models`, so one component edits every kind of record. A save sends only the changed fields; if someone else saved first, their other changes merge in silently and you are only asked about a field you both changed. The old service worker at `/sw.js` is replaced by one that removes itself, so nobody keeps being served the previous app.
- `mcp/` is a separate read-only Worker that lets an AI assistant search boards.

## Development

Use Node.js 26 and pnpm 10. The Galexia ESLint package requires GitHub Packages read access.

```sh
pnpm install --frozen-lockfile
pnpm migrations:apply:local
pnpm types:worker
pnpm lint:scripts
pnpm typecheck
pnpm test
pnpm build
node scripts/smoke.mjs
```

Use `pnpm build && pnpm preview:local` to open the whole app in a browser with sample data at http://localhost:8800. It runs the Worker with its Durable Object and a small proxy that adds the identity header Cloudflare Access supplies in production. `pnpm dev` serves the HTTP API only, with no WebSocket and no identity. The smoke test uses a temporary local D1 instance and generates its own JWT signing key. Keep real backups, secrets and database exports in private storage. The ignored `.private/` directory can hold short-lived local rehearsal files.

Generate schema changes with `pnpm migrations:generate:schema`. Review generated SQL, including foreign keys on SQLite table rebuilds, and commit the SQL and Drizzle metadata together. Wrangler records applied migrations. Test the fresh database and upgrade paths before applying to staging. Staging and production have separate Wrangler files because the Nitro-generated configuration for local preview cannot contain named environments.

## Environments and secrets

| Target | Worker and D1 database | Host |
| --- | --- | --- |
| Staging | `bos-app-staging`, D1 `bos-api-staging` | `bos-staging.galexia.agency` |
| Production | `bos-app`, D1 `bos-api` | none yet: inert until cutover (see [the runbook](docs/migration-runbook.md)) |

Use the existing BOS Access application. Configure its audience and team hostname in Wrangler. The app is same-origin, so `ALLOWED_ORIGINS` only needs extra entries for local development. Disable `workers.dev` and deployment preview URLs. Use `WRITE_ENABLED=false` to pause every write (anything but `GET`), including the Pandle jobs, whenever a frozen dataset is needed.

Pipe the legacy `GOOGLE_*` and `PANDLE_*` environment entries over SSH to `pnpm exec tsx scripts/migration/worker-secrets.ts staging` or `production`. The utility uploads the values via Wrangler without printing them. Runner credentials for the deployment workflow belong in the designated GitHub environment, with `CLOUDFLARE_API_TOKEN` and the `CLOUDFLARE_ACCOUNT_ID` variable. Grant the repository read access to the Galexia ESLint package.

Nothing deploys by itself. Run **Deploy BOS** from GitHub Actions on any branch and choose `staging` or `production`; it validates, applies the D1 migrations for that target, and deploys the tested build. The production Worker is inert until the cutover.

Lint, type checking, tests and the Worker build run as four parallel jobs. The Worker smoke test runs in the build job once the compiled Worker is available.

## Migration and recovery

1. Use a complete MariaDB snapshot taken with `mysqldump --single-transaction --quick --skip-lock-tables --no-tablespaces --hex-blob --default-character-set=utf8mb4` and the BOS database's existing credentials. Send the dump directly over SSH to private storage. The R2 rehearsal candidates were OAuth login HTML, so the rehearsal used an SSH snapshot. The `pnpm db:backup` command validates a selected R2 object before accepting it.
2. Apply D1 schema migrations. Run `pnpm db:import staging PATH_TO_DUMP` to rehearse. Docker runs the restore with no network or persistent volume. The tool compares table and column inventory, canonical row checksums, financial totals, sequences and foreign keys. It retains legacy blank JSON fields and the original unmatched contact references.
3. Keep a verified rehearsal recovery bookmark. Confirm that the existing frontend loads from staging, the Google and Pandle integrations behave as expected, and stale board writes are rejected. Both Pandle jobs previously ran at midnight UTC and share a single Worker cron trigger on that schedule. The 404 path preserves the last stored project ledger.
4. Pause legacy writes and cron mutations. Wait for ongoing requests to finish, take a fresh snapshot, then run `BOS_FROZEN=yes pnpm db:import production PATH_TO_DUMP`. The importer requires an empty destination. Keep the final snapshot and record the original Worker routes and hosting state. Add the production route with writes disabled and check authenticated reads. Then enable writes and verify both scheduled jobs over 48 hours.
5. Before D1 accepts writes, rollback consists of removing the production Worker route and resuming PHP and both original cron jobs. After D1 accepts writes, pause D1 changes and reconcile those accepted changes to MySQL before switching. Keep PHP and MariaDB throughout the observation period. Retire the legacy backup Worker and origin after successful acceptance. Preserve historical R2 objects.

D1 Time Travel was rehearsed on staging by restoring a pre-test bookmark and comparing all source records again. Keep the [D1 recovery instructions](https://developers.cloudflare.com/d1/reference/time-travel/) available during cutover.

The December 2026 cutover routes the existing API hostname through a Worker route on the original proxied DNS record. To freeze the Worker while preserving that route, redeploy with `--var WRITE_ENABLED:false`. The EasyEngine PHP container remains stopped during the observation period. Cron entries 20 and 21 retain their IDs with their commands temporarily set to `true`. To restore the legacy scheduler during rollback, set those commands to `sh -c 'php components/pandle/monthly_stats.php'` and `sh -c 'php components/pandle/project_profit_loss.php'`, respectively.

## Board data migration

The full plan, with a staging rehearsal, cutover and rollback, is in [docs/migration-runbook.md](docs/migration-runbook.md). `pnpm rehearse` rehearses the data steps locally at production scale.

Boards move from the `projects.lists` JSON into the `lists` and `cards` tables, and Pandle ledgers into `pandle_transactions`. Apply the D1 migrations first, then use the CLI. Everything is a dry run unless `--apply` is passed.

```sh
pnpm db:boards backfill staging             # rehearse on an exported copy and print the report
pnpm db:boards backfill staging --apply     # write, then re-export and verify
pnpm db:boards verify staging               # tables must still match the saved JSON
pnpm db:boards rollback staging --apply     # rebuild projects.lists from the tables
```

Production needs `BOS_FROZEN=yes` for `--apply`: set `WRITE_ENABLED=false`, take a D1 Time Travel bookmark, then run it. The backfill refuses to run over existing rows. A list row with no cards can be removed with `--remove-empty-lists`. The old JSON stays in `projects.lists` until the final cleanup migration, so a rollback is always possible.

Field labels and dropdown options for forms live in `shared/models`. Row types come from `shared/db/schema.ts`.

Cloudinary pictures are copied with `pnpm db:images copy <target> [--apply]` (needs `CLOUDFLARE_API_TOKEN` with Images edit access and `CLOUDFLARE_ACCOUNT_ID`). It reuses pictures it already copied, reports any that fail, and rewrites each card link to `/api/images/:id`.
