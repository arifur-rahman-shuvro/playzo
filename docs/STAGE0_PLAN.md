# PLAYZO Stage 0: Discovery and Architecture

Date: 10 December 2026. Status: **approved** on 11 December 2026. This is the plan, not a description of what is built.

## 1. The goal

Build everything a game platform needs (catalogue, runtime, SDK, upload and review, developer and admin tools, analytics) so that a game can later be added without changing the platform. Until the owner gives game specifications: no games, no sample games, no invented listings or statistics. The catalogue starts empty and says so honestly. Starting market is Bangladesh, mostly on phones; the design must work worldwide.

## 2. Repository audit

All files were deleted on request before this plan (commit `13a8443`). History is kept; the previous project is at commit `829207e`. There is no existing code to preserve or migrate. The repository is public, so no secrets or database dumps may ever be committed or uploaded as CI artifacts. An old GitHub Pages deployment may still be online until unpublished in repository settings.

## 3. Technology choices

| Area | Proposal | Why |
|---|---|---|
| Web app | Next.js 16 App Router, **static export**, React 19, Tailwind 4 | Static files are free and unlimited on Cloudflare and good for SEO. Server rendering would run inside a 10 ms CPU limit. |
| API | **Hono** 4 on one Cloudflare Worker, serving the web files from the same origin | NestJS needs an always-on Node server, with no dependable zero-cost host. Same origin avoids third-party cookie problems. |
| Database | **Cloudflare D1** (SQLite) with Drizzle | Does not pause; same vendor; 7-day point-in-time recovery. Trade-off below. |
| Auth | Better Auth, **Google and GitHub sign-in only** | No password hashing within 10 ms, and no free way yet to email arbitrary users. |
| Validation / API docs | Zod schemas shared by client and server; OpenAPI generated from them | One source of truth |
| i18n | next-intl, `/en` and `/bn` routes | Works with static export |
| UI | Own design system on Radix primitives; Motion used sparingly | Accessibility without a template look |
| Language | TypeScript **6.0**, strict | TypeScript 7 is out, but typescript-eslint supports only versions below 6.1 |
| Tests | Vitest, Testing Library, Playwright, ESLint, Prettier | |
| CI/CD | GitHub Actions, Wrangler | [Standard runners are free for public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |

Not adopted at the start: NestJS, Redis, BullMQ, TanStack Query and Zustand (add when a screen needs them), Docker (nothing to containerise), Grafana/Prometheus/Loki/OpenTelemetry (need servers), Sentry and PostHog (add in Stage 7, after a privacy review), OpenNext (not needed with static export).

**Database trade-off.** The brief prefers PostgreSQL with row-level security. D1 has no row-level security, so every permission check lives in one API authorisation layer and is tested per role. Neon Postgres is the alternative: it has row-level security, but its free compute (100 CU-hours a month) suspends the database when used up, which steady analytics writes could cause. Supabase Free pauses after a week of inactivity and has no automatic backups. Drizzle supports both, but moving later still means rewriting the schema and migrating data.

## 4. Architecture

```
Browser
 ├─ playzo.<account>.workers.dev      Worker: static web + /api/*  ──► D1
 │    └─ <iframe sandbox> ──────────► playzo-games.pages.dev       (game files only, no cookies, no API)
 └─ playzo-admin.<account>.workers.dev  Worker: checks role before serving admin UI or API ──► D1
```

Repository (pnpm workspaces; a folder is created only when it has code):

```
apps/web  apps/api  apps/admin (Stage 6)
packages/ui  packages/database  packages/contracts  packages/game-sdk  packages/game-runtime
games-origin/   docs/   tests/
```

- The developer portal is a section of `apps/web`, not a separate app. Admin is separate so its code is not served to the public.
- New games appear after an automatic rebuild of the static pages.
- First-party games publish through Git and CI. Uploads by outside developers (Stage 5) need object storage (R2), which requires a payment method.

### Data model (added stage by stage)

| Stage | Tables | Notes |
|---|---|---|
| 1 | users, accounts, sessions, roles, audit_logs, feature_flags | Unique provider account; audit log is append-only |
| 3 | games, game_translations, categories, tags, game_tags, collections, collection_items, favorites, play_history | Unique game ID and slug; index by status and publish date |
| 4 | game_versions, game_builds, game_assets | Versions never edited; rollback moves a pointer |
| 5-6 | developers, developer_members, submissions, reviews, reports, notifications | Developers see only their own rows |
| 7 | event_daily_rollups, platform_settings | Aggregates, not a raw event per row |
| Later | revenue_records, payouts | Not created until monetisation is approved |

Retention proposal: sessions 30 days, audit logs 1 year, no raw IP addresses stored. Account deletion removes personal rows and anonymises audit entries.

### Game runtime and SDK

Each game version has a manifest: ID, version, entry file, SDK version, orientation, aspect ratio, inputs, download size, minimum capabilities, permissions requested.

Lifecycle: `idle → loading → ready → playing ⇄ paused → ended`, or `error`, with a load timeout and retry.

SDK messages: `ready`, `progress`, `error`, `pause`, `resume`, `fullscreenRequest`, `event`, `score`, `complete`, `save`, `load`. Each message carries a protocol version and is schema-checked. New fields are optional; breaking changes need a new major version and the host keeps supporting the previous one.

### Search, notifications, monetisation

- **Search:** a prebuilt index searched in the browser while the catalogue is small, including Bangla titles and simple typo tolerance; SQLite full-text search in D1 later.
- **Notifications:** in-app only, as a table read on visit. No email at first.
- **Monetisation:** named ad slots in layouts, disabled by a feature flag, and one provider interface. No provider code, revenue tables or payouts until approved.

### Design

An original identity (colour, type, spacing, motion, icons, component states, dark and light) is Stage 1 work. Two or three visual directions will be shown for approval before components are built.

## 5. Security and threat model

Game code is untrusted. Rules:

- Games run on a different site from the platform, in an iframe with `sandbox="allow-scripts"` and **without** `allow-same-origin`.
- The host accepts messages only from the exact iframe window. A sandboxed frame has origin `null`, so the window reference, a per-launch channel (`MessageChannel`) and schema validation are the check.
- Strict CSP on both sites (script hashes for the static export); Permissions-Policy denies camera, microphone, location and payment.
- The API never trusts the client: role checks on every route, CSRF protection, rate limits, input validation.

**Cost of that sandbox:** games cannot use `localStorage` or IndexedDB directly, so saves go through the SDK. Some engine builds (Unity WebGL caching, threaded WebAssembly) will need testing and may need a per-game origin, which needs a paid domain.

| Threat | Mitigation | Remaining risk |
|---|---|---|
| Game steals session or calls API | Cross-site, opaque-origin sandbox | Browser vulnerabilities |
| Game shows a fake login | Platform chrome around the frame, review, report button | A convincing fake inside the frame |
| Game mines crypto or freezes the tab | Review, automated inspection, pause and close controls | Browsers cannot cap iframe CPU |
| Game loads remote code after review | CSP limits network access to its own files | Behaviour hidden until a trigger |
| Malicious upload (zip bomb, path traversal, disguised file) | Size and count limits, safe paths, content-type checks, isolated validation job | No reliable free malware scanner for web code |
| Developer account takeover | OAuth only, re-login for publishing, audit log | Compromised Google or GitHub account |
| Forged scores | Label as unverified; no prizes | Client-side scores can always be forged |
| Quota exhaustion by bots | Caching, rate limits, Turnstile on forms | Free daily limits can still be used up |

## 6. Free-tier limits (checked 10 December 2026)

| Service | Free limit | When exceeded / billing | Move to |
|---|---|---|---|
| [Workers](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 requests/day, 10 ms CPU each; 20,000 static files of 25 MiB each per version | Errors until reset | Workers Paid |
| [Static requests](https://developers.cloudflare.com/workers/platform/pricing/) | Free, unlimited | n/a | |
| [D1](https://developers.cloudflare.com/d1/platform/pricing/) | 5M rows read and 100k written per day; [500 MB per database](https://developers.cloudflare.com/d1/platform/limits/), 5 GB total, 10 databases | Queries blocked until 00:00 UTC | Workers Paid |
| [R2](https://developers.cloudflare.com/r2/platform/pricing/) | 10 GB, 1M writes, 10M reads a month, free egress | **Bills automatically**; [a card is required](https://www.thefixstack.com/guides/how-to-setup-cloudflare-r2/) (third-party source, confirm at signup) | Same service, paid |
| [Turnstile](https://developers.cloudflare.com/turnstile/plans) | 20 widgets, unlimited challenges | | |
| [Cloudflare email](https://developers.cloudflare.com/email-service/platform/limits/) | Free plan sends only to your own verified addresses | Needs Workers Paid and a domain | Another email provider |
| [Sentry](https://sentry.io/pricing/) (later) | 1 user, 5,000 errors/month | Events not kept | Paid plan |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) (rejected) | 100 GB transfer | Pauses; non-commercial restriction (from prior knowledge, not re-verified) | |

No custom domain means no custom firewall rules on a zone, weaker branding and, very likely, no ad network approval. A domain is the first recommended purchase before public launch. It is optional for development.

**Upgrade triggers:** sustained 70% of any daily limit; developer uploads opening; sending email; ads.

**First limit likely to be hit:** database writes from analytics. Events are batched in the browser and stored as daily totals.

Not verified here: Cloudflare's terms for commercial use on the free plan, and whether account signup asks for a card. Confirm both before launch.

## 7. Gaps in the brief

1. **Law.** Bangladesh has a [Personal Data Protection Act, 2026](https://bdlaws.minlaw.gov.bd/act-1692.html) (Act 63 of 2026) with a section on children's data. The page does not show the section text, so age and consent rules are unverified. An [earlier amendment](https://www.thedailystar.net/news/bangladesh/news/govt-eases-data-localisation-rules-drops-jail-terms-tech-firms-4076391) narrowed local-storage duties to restricted data. Get legal advice before collecting accounts at scale. Until then: no login to play, minimum data.
2. Takedown and copyright complaint process, developer agreement, content rules and age ratings.
3. Backups beyond 7 days, and a tested restore. Dumps must go somewhere private.
4. Incident response: how to disable a game or the whole runtime at once (a kill switch).
5. Moderator capacity: who reviews submissions.
6. Slow networks and low-end Android as the main test target.

## 8. Risks

| Risk | Response |
|---|---|
| Very large scope for one owner | Each stage ships something usable and can stop there |
| 10 ms CPU too tight for auth | Prove sign-in on the free plan first in Stage 1; fall back to Workers Paid only with approval |
| Next.js static export limits a later feature | Keep UI and API separate so rendering can change |
| Static file cap as the catalogue grows (pages × languages) | Monitor; render long-tail pages in the Worker on a paid plan |
| Single vendor | Standard SQL, Hono and static files are portable |
| Empty platform looks unfinished | Honest, well-designed empty states; no public launch before real games |

## 9. Roadmap and completion criteria

| Stage | Delivers | Done when |
|---|---|---|
| 1 Foundation | Workspace, CI, design system, app shell, database, sign-in, deploy | CI green; live URL; sign-in works on the free plan; every component has keyboard and reduced-motion behaviour |
| 2 Player UI | Home, discovery, category, search, detail, player, profile, settings, legal pages, `/en` `/bn` | No dead links or fake controls; tested at 360, 768, 1280 and 2560 px |
| 3 Catalogue | Metadata, categories, collections, search, favourites, recently played | Test fixtures exercise every screen and cannot appear in production |
| 4 Runtime | Sandbox, SDK, manifest, versioning, rollback, validator | Hostile test pages cannot reach cookies, API or parent page; rollback takes one action |
| 5 Developer | Portal, uploads, validation reports, review status | A developer sees only their own data; bad archives are rejected |
| 6 Admin | Roles, review queue, moderation, audit | Each role tested against every admin route; sensitive actions audited |
| 7 Insight | Events, rollups, error tracking, reporting | Numbers match a scripted test session; no personal data in events |
| 8 Launch readiness | Security, accessibility, performance, SEO, restore drill | Criteria below met and measured |

Launch criteria (measured on a mid-range Android profile on 4G): LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1; initial JavaScript ≤ 180 KB compressed per page; WCAG 2.2 AA checks pass; API CPU p99 under 10 ms; zero known high-severity security findings; database restore performed once successfully.

The hostile test pages used in Stage 4 are test code, not games.

## 10. Approved decisions

1. Static Next.js + one Hono Worker, instead of Next.js server rendering + NestJS.
2. D1 instead of PostgreSQL (no row-level security).
3. Strict game sandbox on a separate site, with saves through the SDK.
4. Google/GitHub sign-in only at first; no payment card or domain until uploads or launch.
5. Guests keep favourites and recently played in their own browser's storage.
