# Blake Woods

[Live website](https://blakewoods.us) · [GitHub](https://github.com/bwoods1998)

Blake Woods’ homepage features Experience and Projects. The former stock guestbook is no longer displayed. Its existing data and moderation tools are preserved.

## [Kalshi Degenerate Bots](https://blakewoods.us/kalshi/)

The public dashboard shows a combined balance and bot earnings marked at best bid after fees. Open fills contribute contracts times the bid for the held side, less cost and fees. The NO bid is one dollar minus the YES ask. Empty bids count as zero. Bid marks do not guarantee execution at size. Hourly estimates use the latest available candle at or before each sample, with daily samples beyond 60 days. The balance includes every source of funds. The chart starts at zero, excludes personal trades and never reads deposits or withdrawals. Only automation-attributed fills appear in the open bets and trade feeds. The work log uses summaries, selected excerpts from the team thread and counts from an active audit. The dashboard streams updates over WebSocket and falls back to polling when disconnected.

The shared family code unlocks the retained conversations for everyone who has it. Open a thread to follow up or start a new one. Reviewing models receive the suggestion or a paraphrase and earlier review context. Subscribers to the family ntfy channel get a link when a response is available. The conversation stays on the website. See DEPLOYMENT.md for the review workflow.

The older Capital and Portfolio pages redirect to the dashboard. Their API endpoints return 410. The previous storage classes and migrations remain intact. See [deployment](DEPLOYMENT.md) for publisher setup.

## Local

Node 24 or newer:

```sh
npm ci
npm run dev
```

Open http://localhost:4173. `npm run admin` prints the private review sign-in link. Generated keys live in ignored `.dev.vars` (owner-readable only). Local orders live in ignored `.data/exchange.sqlite`.

For the published site, `npm run admin:live` prints your private sign-in link. Choose **Pending → Approve** to publish a name and memo. **Reject** keeps text private; **Approved → Hide** unpublishes text; **Delete** erases the name and memo without undoing the trade. Do not share the key or private link.

To test the actual cloud runtime: `npm run dev:cloud` (http://localhost:4175). Its local database is separate from Node development and the public database. Use `SITE_URL=http://localhost:4175 npm run admin` for its review link.

The Node server serves the dashboard shell. Use Wrangler for signed snapshot tests.

## Deployment

Live at **https://blakewoods.us**, also available at https://www.blakewoods.us. Hosting uses Cloudflare Workers Free with SQLite-backed Durable Objects; the custom domain renews separately. The old `workers.dev` address and preview URLs are disabled.

For updates from this repository:

```sh
npm run check
npm test
npx wrangler login # only when authentication is needed
npm run deploy
```

`npm run deploy` builds and publishes the site. Hosted orders survive deployments and remain separate from local test data. Keep the `EXCHANGE` binding, `Exchange` class, `bw-exchange-v1` object name, and existing migration intact to preserve the ledger; keep `CAPITAL`, `Capital`, `capital-v1` and `v3` intact to preserve the floor.

Cloudflare stores `ADMIN_KEY`, `SESSION_SECRET` and `CAPITAL_PUBLISH_TOKEN` as encrypted secrets. Normal deployments do not replace them. `npm run publish:first` is a one-time bootstrap helper that uploads local secrets; do not use it for routine updates. Changing the admin password invalidates existing admin sessions; changing `SESSION_SECRET` invalidates visitor cookies.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the live moderation link. Free-plan quotas still apply; review usage before enabling paid hosting.

Published source/assets are explicitly selected. Resume, archives, `.dev.vars`, `.data`, tests and server internals are not public assets. The admin HTML/JS shell is public but every queue and moderation endpoint requires a server-verified admin session.

Public HTML uses `Cache-Control: no-transform` to prevent Cloudflare from injecting analytics scripts outside the site's self-only script policy. Hashed assets retain their normal caching. See [Cloudflare's injection behavior](https://developers.cloudflare.com/web-analytics/faq/).

## Price chart and memos

The on-screen symbol is **$WOODS**, for **Blake Woods Stock**. The price is a playful stock-price simulation in fictional USD, not a security or brokerage. New buys add $1; new sells execute at the current price without lowering it. Historical trades are preserved.

- **6M / 1Y / All** select calendar periods on a time-scaled chart. Hover, touch, or arrow keys inspect prices and dates.
- A deterministic, nondecreasing series with quiet stretches, buying bursts and upward gaps starts June 1, 2021 and ends at the exchange's original 100-dollar launch reference. It is identified as generated in the expandable simulation rules, never inserted into the ledger, and never counted as visitor activity. Real trades take over from launch onward.
- Daily closing points are stored from real executions, plus recent individual trades for detail. A one-time migration backfills daily closes from existing trades without changing them. Long-range history remains available after trades leave the recent window.
- Approved memos run below the chart. The latest 20 are displayed, independent of their trade's age. All text uses `textContent`.
- **Delete** permanently erases the selected name and memo from the application database. The numeric trade, counters, daily prices and retry reference remain intact. Deleted text cannot be re-approved. Provider recovery backups may retain historical copies until their retention window expires.
- The admin password is supplied only through Cloudflare's `ADMIN_KEY` secret and ignored local `.dev.vars`. No password value belongs in source, tests, documentation or Git. Login attempts are rate limited. Changing the password invalidates previous admin sessions without resetting visitor cookies.

## Behavior and costs

- One order per minute, five per visitor/day, thirty per network/day. Signed, HttpOnly cookies; HMAC network identifiers rather than stored raw IPs. Limits deter casual spam, not determined multi-network attackers.
- A unique request reference makes order retries idempotent. Atomic transactions serialize changes to the shared market.
- EVERY visitor name and note is pending by default. Public SQL projects approved text only. Reject or hide text without changing the numeric trade. Text is rendered with `textContent`, including in the private queue.
- Manual approval costs no model/API fees. The exchange has no paid market-data feed, socket or keep-alive service; one daily Cron Trigger creates the fictional cameo buy.
- The floor's tape is the site's only socket: one hibernating Durable Object WebSocket per visitor, at most 200 at once, with an eight-second polling fallback. It bills for connected duration, which is a Workers Paid consideration.
- Public snapshots can be cached for three seconds, so prices and moderation changes may take that long to appear across visitors. Refresh is explicit. Private endpoints are never cached.
- One SQLite Durable Object is the consistent shared ledger. It handles a personal site's market, not exchange-scale trading. Quotas and a single ledger's throughput still apply. CDN-served pages scale independently.
- Static files can remain accessible if the exchange reaches a quota. Expect to review storage/retention if the project becomes popular.

Current free-plan documentation (checked September 7, 2026):
https://developers.cloudflare.com/workers/platform/pricing/
https://developers.cloudflare.com/durable-objects/platform/pricing/
https://developers.cloudflare.com/durable-objects/platform/limits/

## Verification

`npm run check`, `npm test`, `npm run build`, and `npx wrangler deploy --dry-run`.

`test/capital-costs.test.mjs` covers the itemized bill, Net, the practice league, the incubator label and the Worker's older and newer reads. `test/capital-positions.test.mjs` covers the positions ledger: its allowlist, the exact sum to Profit, the opt-in read and names, the table's words and order, and that no forbidden field reaches the page. `test/capital.test.mjs` and `test/capital-agents.test.mjs` cover strict quote-free publication, optional options P&L and freshness, durable partner aliases, transactional rollback, checkpoint monotonicity, tape pagination/ETags, WebSocket attribution, the three dot stages, click/keyboard-ready details, stable thought reading time, the public-file allowlist and hashed assets. `test/capital-window.test.mjs` covers the swarm window's data layer: the `levels` and `rationale` blocks, the Worker's reads (the page's own read is byte for byte unchanged by a stored window, which only the window read carries), one agent's tape, the score archive, the number-word rule on a fixed list of sentences (`test/number-words.mjs`) through the Worker's contract, and a fully named public read past the stored limit. `test/capital-lane.test.mjs` covers the event lane's view (Oct 19, 2026): `lane_v1`'s rules, the Worker's lane read (every older read byte for byte unchanged), the board's four steps with the gold line under Learning, the lots among the positions adding up to Profit to the cent, the House's complete total, the checkpoint counted in events, and the page drawn with and without the view. `test/league-contract.test.mjs` verifies the runtime's published fixtures (the event lane's `site_checkpoint_lane.json` among them), its funnel chains, its number-word case list (`number_words.json`) and, with `python3`, that the House's own `numbered` and `plain_glyphs` read every sentence as the site's do.

Tests cover concurrent idempotent orders, index consistency, cooldown/daily limits, moderation gating and revocation, admin session expiry/logout, forged cookies, cross-origin writes and body limits. Cloudflare runtime/browser smoke checks additionally exercise the ticket, approval flow, literal HTML text rendering, public-file allowlist and mobile overflow.

### Daily fictional cameos

A Cloudflare Cron Trigger runs at 00:00 UTC each day through an internal Durable Object RPC method. Object startup also checks the current day, so the first cameo appears immediately and a missed run can recover on a later startup. There is at most one automated buy of 1–10 shares per UTC day (+$1 per share); missed days are not bulk-backfilled. The unique system/day order key and transactional writes make retries and concurrent invocations safe, including after memo deletion.

`lib/cameos.mjs` contains original, curated jokes selected by a date-seeded hash. Automated trades use the same visual formatting as visitor trades; the simulation rules explain that famous-name cameos are fictional, not endorsements. Names display without a suffix, including previously stored cameos. Cameos are automatically approved and can be hidden or deleted with the existing moderation controls. Visitor text still requires approval. Each scheduled purchase counts as one trade; its share quantity determines the price increase and is displayed using the same format as visitor orders. Existing orders retain quantity 1. No external AI, market-data service, or additional paid infrastructure is used. The daily method has no public HTTP endpoint.
