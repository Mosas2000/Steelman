# Steelman

Before taking a trade, can you explain the best recorded argument against it? Steelman finds that argument in [Centaur's thesis data](https://docs.centaur.io/guides/rest/theses), distinguishes the people who voiced it from those with a tracked position, and lets you record **Keep, Revise, or Pass**. It does not write a thesis, predict a price, or send an order.

**Status:** The complete review flow runs locally without an account. Fixtures are synthetic and visibly labeled. Centaur has approved public share pages, backer-reason summaries, and recording for the challenge demo. The uncached public demo is live at [steelman-e87b.vercel.app](https://steelman-e87b.vercel.app/); the [XRP short case](https://steelman-e87b.vercel.app/case/3/short) and the [4 / long positioning-only fallback](https://steelman-e87b.vercel.app/case/4/long) were verified with real data, including a clean-browser share link and mobile layout. Feedback remains disabled until its database and signing gates are met.

## Start locally

Use Node.js **24.x** and npm in the project directory. If using nvm, `nvm install` and `nvm use` select `.nvmrc`.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [the desk](http://127.0.0.1:3000). No `.env.local`, database, Centaur key, or external fonts are needed. Fixture mode never sends a vote to Centaur.

| Try this fixture | What to look for |
| --- | --- |
| [Long ETH](http://127.0.0.1:3000/case/900001/long) | Open a backer's example evidence, then flip the crux. The pair stays fixed. **Review short instead** starts a new ranking and returns a different claim. |
| [Short BTC](http://127.0.0.1:3000/case/900002/short) | An example claim with no paired debate and no scored backer sample. Neither is filled in. |
| [Long SOL](http://127.0.0.1:3000/case/900003/long) | A positioning-only case. No thesis generation and no returned crowd-ranking rows does **not** mean no risk. |

On ETH, pin a condition, add a short personal reason, and choose a decision. Reload to see the past observation. **Copy case link** and open it in a private window: the current public case opens, but the receipt does not. These numeric IDs, sources, people, and metrics are fixtures; do not use them to select a live demo.

## How to read a card

| Surface | Rule and limit |
| --- | --- |
| **Trade** | Directory search can return multiple assets, including instrument aliases. The user chooses a match. `/case/{canonicalAssetId}/{long\|short}` identifies an asset and direction, not an entry, an instrument ID, or a private receipt. |
| **Opposition** | Read up to 50 theses on the asset. Keep `standard`, opposite-side, `active` or `emerging` rows. Sort by Centaur importance descending and numeric ID ascending on ties. Hydrate the winner and use the canonical ID it returns, including after a merge. Importance weights recorded support; it is not the probability of winning. |
| **Debate** | Only present a crux with a verified live counterpart for the same asset, generation and debate, on the other side. Try up to three referenced candidates. Do not mix retired or different-generation details into a current ranking. A missing debate stays missing. The opponent's `wrongIf` weakens **the opposition**; a paired same-side `wrongIf` weakens **that case for your side**. Neither is your stop. |
| **Backers** | The headline leads to up to six named backers, not a single source for the whole thesis. `holding` is a tracked open position; a voice alone is not a holding or an exchange fill. Counts can include muted traders not shown by name. Centaur returns up to three reasons per backer; the card shows one inspectable example per backer when available and discloses incomplete reason coverage. A reason is not necessarily a direct quotation. Original post links require an accessible message joined by both message and trader ID. |
| **Track record** | For that trader, asset and thesis direction, request positions opened over 365 complete UTC days. Display a 7-day median directional price move and **scored / sampled** counts. Fewer than five scored is labeled a thin sample, a Steelman display threshold. Missing is not zero; these are not realized, fee-net, or portfolio returns. |
| **Crowding** | Use exact open-position counts from two `POST /v2/positions/query` count reads, one per direction. This avoids depending on the pending snapshot endpoint. Counts are positions in the key's eligible population, not unique traders or capital. Smart Money vs Crowd and Crowd Fade are global top-50 rankings, not per-asset lookups. |
| **Time** | Centaur builds theses daily; some counts and importance can move between builds. The card separates the generation day, the oldest included thesis read, and the timestamps of the individual positioning reads. Different reads do not form an atomic snapshot. |

The deterministic composition is in [`lib/steelman/card.ts`](lib/steelman/card.ts). Contracts and request validation are in [`lib/centaur`](lib/centaur). Methods: [theses](https://docs.centaur.io/guides/rest/theses), [metrics](https://docs.centaur.io/methodology/trader-metrics), [position counts](https://docs.centaur.io/guides/rest/positions-and-evidence), [position intelligence](https://docs.centaur.io/guides/rest/signal-intelligence), and [source transparency](https://docs.centaur.io/platform/source-transparency).

## Live setup and coverage

1. Obtain an operator key using [Centaur's access guide](https://docs.centaur.io/guides/overview/authentication). Keep it in the server environment or ignored `.env.local`, never in `NEXT_PUBLIC_*`. Required reads include `directory.read`, `positions.read`, `stats.read`, and `messages.read`. `theses.read` comes with both `messages.read` and `stats.read`.
2. Run `npm run audit:coverage` privately. This operator-only command uses the available key even if the web app stays in fixture mode. Without a key it exits without a request. With a key it combines common inputs with bounded top-thesis candidates, examines up to 20 assets in both directions, and reports paired cruxes, safe source links, scored samples, and genuine fallbacks with eligible open positions. It reports counts, flags, and IDs, not posts or response dumps. A permission error is not a coverage measurement.
3. Choose three candidate assets and one fallback from **your** audit. Manually open candidate source links: a structurally valid permalink is not proof the post is still visible. If coverage is thin, lead with the verified debates, not a promise about every ticker.
4. Confirm public display, storage, and demo-recording rights with Centaur under the applicable partner/challenge agreement. [Centaur's terms](https://www.centaur.io/terms) restrict redistribution and retention, particularly for X-derived content. A working key is not a license. Set only the approved switches below. Restart the app after changing settings.

| Server setting | Effect |
| --- | --- |
| `CENTAUR_DATA_MODE` | `fixture` (default) or `live`. Live mode never falls back to fixtures. |
| `CENTAUR_API_KEY`, `CENTAUR_PUBLIC_DATA_APPROVED=true` | Both are required to display live data. Without them the case is explicitly unavailable. |
| `CENTAUR_RECEIPT_REFERENCES_APPROVED=true` | Allows a historical private pin to retain its thesis ID and role on the device. Off by default. Does not store live source text in the receipt. |
| `DATABASE_URL` | Single shared PostgreSQL database for feedback reservations, rate limits and any approved cache. Not required for fixtures or uncached read-only cards. |
| `CENTAUR_CACHE_APPROVED=true` | Enables short-lived, key-scoped positioning storage in PostgreSQL. Requires `DATABASE_URL`. |
| `CENTAUR_THESIS_CACHE_APPROVED=true` | Additionally allows normalized thesis, reason and backer storage. Ineffective without approved shared caching. |
| `CENTAUR_FEEDBACK_ENABLED=true` | Enables real feedback only with approved live display, database, key, public origin and signing secret. Do **not** enable for automated tests. |
| `STEELMAN_PUBLIC_ORIGIN`, `STEELMAN_FEEDBACK_SECRET` | Exact canonical HTTPS origin (HTTP allowed on loopback) and a random, stable, server-only secret of at least 32 characters. Use the same secret on every instance. |

### Deploy the uncached public demo

Vercel is a direct fit for Next.js. After authenticating in the browser, set these **server-only** production variables in the project dashboard: `CENTAUR_DATA_MODE=live`, `CENTAUR_PUBLIC_DATA_APPROVED=true`, `CENTAUR_API_KEY` (paste in the dashboard, never commit it), and `CENTAUR_FEEDBACK_ENABLED=false`. Also set `CENTAUR_CACHE_APPROVED=false` and `CENTAUR_THESIS_CACHE_APPROVED=false`; leave `DATABASE_URL` unset. Deploy with `npx vercel --prod` from this directory. `.vercelignore` keeps local env files and generated artifacts out of the upload.

After deployment, open `/case/3/short` and `/case/4/long` on the public origin. Open **Copy case link** in a private window and confirm the public case appears without the private receipt. Recheck that the `XRP short` heading and sources still reflect the current daily thesis generation before recording. Do not enable feedback or caching for the demo.

## Database, quota and deployment

Run `npm run db:migrate` against an **authorized** PostgreSQL database before enabling feedback or caching. Migrations are idempotent. Use an encrypted connection appropriate to the host and a restricted runtime role. Operators run the TypeScript management scripts with development dependencies installed; the web runtime needs only production dependencies and a completed Next build.

The shared cache is opt-in. Positioning entries are fresh for 90 seconds; thesis entries for 10 minutes. Following a transient failure, eligible entries may be served for another 3 and 5 minutes respectively, labeled **stale** with their original observation time. Denied or missing records are not eligible for stale substitution. Asset resolution is a separate read and can still make the whole case unavailable. The app does not persist raw messages, source-link lookups, search inputs, or trader-stat responses. It avoids duplicate in-flight reads within a process even when storage is disabled; approved global rankings can be reused across assets and instances. Cold misses on different instances can still coincide. Live reads make one bounded retry for a transient response or upstream failure; they do not retry `401`, `403`, `422`, `429`, or feedback writes. `Retry-After` is respected per process rather than retried in a loop.

The cache caps an entry at 128 KiB and prunes to 600 rows on writes. **Serving expiry does not physically delete a row at the instant it expires.** Schedule `npm run db:prune` on the host even when traffic stops (for example, every minute). Confirm the deletion interval and backup retention are permitted before enabling storage. On permission withdrawal, disable the feature, stop warmers, and run `npm run db:prune -- --all-cache` for the intended environment. This removes cached evidence, not feedback reservations.

Optional scheduled warm-up: `npm run cache:warm -- positioning <audited-id> ...` or `npm run cache:warm -- theses <audited-id> ...`. Use actual IDs, up to 50 per run. The groups run independently: positioning warms both global rankings once plus open counts on each asset; theses warms the per-asset list and the top live detail per side. Other details are read on demand. Start with demo assets and measure quota against [Centaur's limits](https://docs.centaur.io/api-reference/conventions/errors) before scheduling more. The app does not create a scheduler or provision services.

For an authorized deployment use a Node 24 Next.js server, not a static export. Install with `npm ci`, build with `npm run build`, then run `npm start` behind HTTPS. Keep secrets in the host's server-only configuration. Do not configure a CDN to retain live HTML or API responses. Rate-limit public review/search traffic at the edge to the actual key budget. Verify the intended origin and prune schedule before opening traffic.

## Privacy, security and feedback

- Thesis and reason text derives from untrusted social posts. React renders it as text. No raw HTML insertion, link traversal by an agent, model prompts, or order submission. Original links are restricted to recognized HTTPS X/Telegram post patterns; unsafe and inaccessible URLs stay unlinked.
- The private receipt is browser-local storage scoped by data mode, asset and original direction. The latest decision replaces the previous one for that case; the UI labels it a **past observation**. Device-local is not encryption: anyone using the browser profile can read it. Clearing site data or choosing **Remove receipt** removes local records. A share link never includes notes, pins, or decisions.
- Real feedback is explicitly initiated on the opposing thesis. A same-origin JSON route checks a short-lived signed token for the canonical thesis and asset IDs. A database primary key reserves one submission per anonymous browser identifier and thesis **before** contacting Centaur. The store keeps a keyed hash and state, not the private note, source post or raw browser ID. Limits: five new submissions per identifier per ten minutes, thirty per minute globally. This is not a one-person-one-vote guarantee across devices or cleared storage.
- [Centaur feedback](https://docs.centaur.io/api-reference/v2/theses/give-feedback-on-a-thesis) is append-only. **Recorded** means a validated upstream `201` for that target. A timeout or lost acknowledgment remains unconfirmed; a crash can leave a pending reservation. Neither is automatically retried. Keep the deduplication store and secret stable. Disable real feedback if the store cannot be operated durably.

## Verification and demo

With Node 24 and dependencies installed:

```sh
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

CI runs the same gate from a clean checkout. Unit tests use synthetic data, stubbed fetches and in-process PostgreSQL (PGlite). Browser tests use loopback ports `3127` and `3128` for the fixture app and a deliberately blocked live-mode app. The installed app, tests, and build do not need an upstream Centaur connection. Package and browser installation may require internet access. No automated test submits a real vote.

**Three-minute live demo plan** (after authorized deployment and the coverage audit):

| Time | Show |
| --- | --- |
| 0:00-0:30 | Enter a verified asset and side. Read the top objection and point out that importance is not a probability. |
| 0:30-1:10 | Select **See backers and reasons**. Compare the individual reasons, then open a permitted original post for the argument you want to check. Show the backer's holding status and scored vs sampled positions. |
| 1:10-1:40 | Flip the same crux. Show which `wrongIf` weakens which argument. Pin one and privately record a decision. |
| 1:40-2:10 | Open the copied case link in a private window: same public question, no private note. Show a verified positioning-only fallback. |
| 2:10-2:40 | Show the data timestamps and sample limits. State that feedback is implemented but disabled here because it needs a durable deduplication store; no vote was fabricated. |
| 2:40-3:00 | Show the privacy rules and the no-cache, no-order boundary. No predictions, realized-profit claims, or trading actions. |

The public review and share flow is live and verified. Feedback and the optional Telegram sentinel remain intentionally disabled; do not claim otherwise in the demo. Recheck the XRP case immediately before recording because Centaur refreshes theses daily, and warm the page once so the first request is not a cold start.
