# Migration runbook

How to move production from the old two-repo BOS (Nuxt 2 frontend + PHP-turned-Worker API) to this app, and how to undo it.
Nothing here is automatic: every step that changes Cloudflare is run by a person.

## What was rehearsed, and where

`pnpm rehearse` runs the whole data migration against a fresh **local** D1 filled with production-shaped data: the same row counts and the same awkward cases the production audit found (145 real boards holding 459 lists and 4,376 cards; 32 `[]`, 11 empty and 5 NULL boards; two duplicate card ids; 115 cards assigned to someone else; 33 Cloudinary pictures; 50 addresses that disagree with their columns; a 208 KB board; one stray list row). It runs the real CLIs in cutover order and checks each result. It runs in CI on every pull request.

What it showed:

| | |
| --- | --- |
| Statements the backfill sends | 9,215 (5.2 MB), the largest 1.4 KB. D1's limit is 100 KB per statement. |
| Backfill, applied locally | about 40 seconds, then re-exported and verified |
| Rollback, applied locally | about 12 seconds |
| Verification | a second backfill is refused; `verify` notices when the tables have moved on; a rollback rebuilds only the boards that changed |

Two defects in the first version of rollback were found this way and fixed: it rewrote every project (bumping versions for nothing), and it refused to run once new edits existed, which is the only time it is needed.

**Not yet rehearsed:** anything against Cloudflare itself (staging or production D1, the Worker, Access, Images). The sections below are the plan for that.

## Before you start (needs a person)

1. **Cloudflare Images** paid plan switched on for the account.
2. **Staging hostname**: after the first staging deploy creates `bos-staging.galexia.agency`, add it to the existing BOS Access application and its policy. Until you do, the Worker still refuses every request that has no valid Access token.
3. **Secrets** for each Worker (`bos-app-staging`, later `bos-app`): `GOOGLE_*`, `PANDLE_*`, `PANDLE_COMPANY_ID`, `PANDLE_COMPANY_INCORPORATION`. Pipe the legacy environment file over SSH into `pnpm exec tsx scripts/migration/worker-secrets.ts staging` (or `production`). Deploy first so the Worker exists.
4. **GitHub environments** `staging` and `production` hold `CLOUDFLARE_API_TOKEN` and the `CLOUDFLARE_ACCOUNT_ID` variable (already used by the old deploy workflow).
5. A Cloudflare API token with **Images: Edit** for `pnpm db:images`, in `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID` (not committed anywhere).

## Staging rehearsal

Run from the repository root on Node 26. Each command says what it changes.

1. **Deploy to staging** (changes staging only): GitHub, Actions, *Deploy BOS*, choose the branch, target `staging`. It validates, applies D1 migrations to the staging database and deploys `bos-app-staging`.
2. **Copy production into staging** (reads production, writes staging only):
   ```sh
   pnpm exec tsx scripts/rehearsal/clone-cli.ts staging            # dry run: counts, and what --reset would empty
   pnpm exec tsx scripts/rehearsal/clone-cli.ts staging --reset --apply
   ```
   Production is only read; the target can only be `staging`. The copy is verified column by column and by checksum.
3. **Backfill staging**:
   ```sh
   pnpm db:boards backfill staging --remove-empty-lists            # dry run: prints the report
   pnpm db:boards backfill staging --remove-empty-lists --apply
   pnpm db:boards verify staging
   ```
   Compare the report with the production audit: 145 boards, 459 lists, 4,376 cards, two renamed card ids, 115 other assignees dropped, 33 Cloudinary cards.
4. **Copy the pictures**:
   ```sh
   pnpm db:images copy staging
   pnpm db:images copy staging --apply     # needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
   ```
   Any picture that fails is listed. Cleanup is blocked until none remain.
5. **Use it.** Open `https://bos-staging.galexia.agency` and compare every page with production side by side. Check: add, edit, drag and archive cards; a card with a picture; the accounts popup; **two tabs** updating each other (this also confirms Access passes its token on the WebSocket upgrade: if the socket is refused, the Worker falls back to the `CF_Authorization` cookie, so check the browser console); and one real Pandle refresh.
6. **Rehearse the way back**: make a few edits, then `pnpm db:boards rollback staging` (dry run) and `--apply`, and `verify`.

## Cutover (not rehearsed on Cloudflare yet)

The new app is a separate Worker, `bos-app`. Its configuration is inert (no route, no cron, writes off) so deploying it changes nothing users can reach. Both old Workers (`bos`, `bos-api`) stay untouched until the end.

1. Deploy `bos-app` to production (*Deploy BOS*, target `production`). This applies the D1 migrations to the production database, which are additive: the old API keeps working.
2. Pause writes on the old API: redeploy `bos-api` with `WRITE_ENABLED=false` (this also stops its nightly job).
3. Record a **D1 Time Travel bookmark** for the production database. Write it down.
4. Back up the production database with `pnpm db:backup`, to private storage.
5. With writes frozen: `BOS_FROZEN=yes pnpm db:boards backfill production --remove-empty-lists --apply`, then `BOS_FROZEN=yes pnpm db:images copy production --apply`, then `pnpm db:boards verify production`.
6. In `wrangler.production.jsonc`: set `WRITE_ENABLED` to `true`, add the nightly cron (`0 0 * * *`) and the route for `bos.galexia.agency` (custom domain). Remove the custom domain from the `bos` Worker first, and disconnect its Cloudflare Builds. Redeploy.
7. Redeploy the MCP Worker (`wrangler.mcp.production.jsonc`): it reads the new tables.
8. Smoke test, then watch the nightly job over 48 hours.

## Rollback

*Before any new edit has been made in the new app:* move `bos.galexia.agency` back to the `bos` Worker, redeploy the previous MCP Worker, set `WRITE_ENABLED=true` on `bos-api`. Nothing else changes: `projects.lists` was never modified.

*After new edits:* freeze writes on `bos-app`, run `BOS_FROZEN=yes pnpm db:boards rollback production` (dry run first, without `--apply`), then do the steps above. The rollback rebuilds `projects.lists` only for boards that changed, and proves the rebuilt JSON matches the tables before writing. Pandle ledgers are not copied back (the old screens only show their totals, which stay current).

If anything is unclear, restore the Time Travel bookmark from step 3.

## Cleanup (two weeks after cutover, with explicit sign-off)

Final migration (drops `projects.lists`, the transaction JSON columns, `viewer` / `contributor` / `admin`, `clients.address`, `project_chunks`), delete the Cloudinary images and their secrets, retire the `bos` and `bos-api` Workers and `BOS-Backup`, archive the `bos-api` repository. None of this can be undone.
