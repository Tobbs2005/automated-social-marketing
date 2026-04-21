# social-media-automation — Plan

Internal tool for CollegePilot to produce and publish short-form content (TikTok + Instagram) from a Google Drive asset library, across multiple owned accounts, on a schedule, with per-post performance tracking.

## Runtime model

**Laptop-only for now.** Everything runs on the local machine. Scheduled posts fire when the laptop is on; if the lid is closed, the schedule misses the window. Upgrade path (small VPS / Fly.io) is deferred until the manual workflow outgrows itself.

## Scope — three content types

| Type | Drive folder | Pipeline |
|---|---|---|
| **Carousel** | `carousel-images/` | Pick 1–5 images → hook slide → answer slide(s) → CTA + CollegePilot-branded final slide |
| **Video (b-roll)** | `broll-videos/` | Pick selfie-style clip (no speech) → overlay animated hook/body text |
| **Video (audio)** | `audio-bg-videos/` | Pick bg clip → Claude-draft script → ElevenLabs TTS → Whisper word-level timing → burned captions → mix audio |

**Not doing:** AI video generation, TikTok Ads integration, client multi-tenant, native TikTok API (Upload-Post wraps it), cloud deployment.

## Stack

- **Next.js 15** App Router, TypeScript
- **Tailwind + shadcn/ui**
- **SQLite** via Drizzle ORM (`better-sqlite3`)
- **Job runner:** SQLite-backed in-process worker (no Redis, no Docker — laptop-friendly). Easy swap to BullMQ when we deploy.
- **ffmpeg** (composition), `sharp` (image resize), `@napi-rs/canvas` (overlay text)
- **googleapis** with a service account for Drive
- **Upload-Post** API — publishing to TikTok + Instagram without platform API approval
- **ElevenLabs** (voice), **OpenAI Whisper** (word-level captions), **Anthropic Claude** (copy)
- Single-password admin auth (env var + signed cookie)

## Architecture

```
+-------------------+        +-----------------+
|  Next.js UI       |  --->  |  API routes     |
|  (app/)           |        |  (validate +    |
|                   |        |   enqueue)      |
+-------------------+        +--------+--------+
         ^                            |
         |                            v
         |                   +--------+---------+
         |                   |  SQLite jobs     |
         |                   |  table           |
         |                   +--------+---------+
         |                            |
         |                            v
         |                   +--------+---------+
         +------- polls ---->|  worker process  |
                             |  - Drive pull    |
                             |  - ffmpeg render |
                             |  - TTS + STT     |
                             |  - Upload-Post   |
                             +------------------+
```

One Next.js process + one worker process (`npm run dev` + `npm run worker` in separate terminals, or a `concurrently` script to run both).

## Directory layout

```
social-media-automation/
  app/
    (admin)/
      page.tsx                 # dashboard (recent posts, queue, analytics)
      compose/
        carousel/page.tsx
        broll/page.tsx
        audio/page.tsx
      accounts/page.tsx
      analytics/page.tsx
    api/
      drive/list/route.ts
      posts/route.ts
      posts/[id]/route.ts
      render/preview/route.ts
      webhooks/upload-post/route.ts
    login/page.tsx
    layout.tsx
  worker/
    index.ts                   # SQLite queue consumer
    jobs/
      render-carousel.ts
      render-broll.ts
      render-audio-video.ts
      publish.ts                # posts to each account with stagger
      sync-analytics.ts         # runs on timer
  lib/
    drive.ts
    ffmpeg.ts
    captions.ts
    voice.ts
    upload-post.ts
    copy.ts
    db.ts
    queue.ts                    # SQLite-backed job runner
    auth.ts
    env.ts                      # zod-validated env
  db/
    schema.ts
    migrations/
  data/                         # sqlite file (gitignored)
  media-cache/                  # downloaded + rendered media (gitignored)
  public/brand/                 # logo, CTA overlays, fonts
  scripts/
    seed-accounts.ts
    test-render.ts
  secrets/                      # drive-sa.json lives here (gitignored)
  .env.example
  .gitignore
  PLAN.md
  README.md                     # (later)
```

## Data model (Drizzle)

- `accounts` — platform, handle, upload_post_profile_id, active
- `posts` — type, status, hook, body_slides_json, cta, caption, hashtags_json, asset_refs_json, render_output_path, scheduled_at
- `publishes` — one row per (post × account) — enables per-account staggering + tracking. Fields: post_id, account_id, scheduled_at, published_at, upload_post_job_id, platform_post_id, platform_url, status, error
- `metrics` — time-series: publish_id, snapshot_at, views, likes, comments, shares, saves, watch_time_avg_ms, completion_rate
- `jobs` — id, type, payload_json, state, attempts, run_at, created_at, started_at, finished_at, error

## Multi-account + 15-min stagger

When a post is queued for N accounts, the worker creates N `publishes` rows with `scheduled_at = base_time + i * stagger_minutes + jitter(±90s)`. Default `stagger_minutes = 15`, configurable per post. Claude generates a small caption variant per account so they're not byte-identical (reduces spam-cluster risk).

## Performance tracking

- `sync-analytics` job runs on a timer (every 1h) and hits Upload-Post's analytics endpoint for each publish in the last 14 days → writes snapshot rows → time-series charts in the dashboard.
- PostHog attribution (Phase 7, later): per-post UTM-tagged bio link via short-link service → funnel from post → CollegePilot signup.

## Phased build

| Phase | Scope | Time |
|---|---|---|
| **0** | Scaffold Next.js + Tailwind + shadcn + Drizzle + SQLite queue + env validation + password gate | ½ day |
| **1** | **Carousel MVP** — Drive listing, composer UI, slide renderer (`@napi-rs/canvas`), CollegePilot-branded final slide, preview, post to ONE account via Upload-Post, persist rows | 1–2 days |
| **2** | **Multi-account + scheduling** — accounts page, multi-select, 15-min stagger, scheduled-at picker, queue dashboard | 1 day |
| **3** | **B-roll video** — composer, ffmpeg 9:16 fit + animated drawtext overlay | 1 day |
| **4** | **Audio video** — script drafting (Claude), ElevenLabs TTS, Whisper word-level, burned word-by-word captions, ducked-audio mix, 480p fast preview | 2 days |
| **5** | **Analytics** — Upload-Post webhook, hourly sync, dashboard with recharts, top-post + per-account breakdown | 1 day |
| **6 (deferred)** | Deploy to Fly.io — swap SQLite queue for BullMQ, add Upstash Redis | — |
| **7 (deferred)** | PostHog attribution + Dub.co short links | — |

**MVP useful (phases 0–2):** ~3 days. **Full v1 (0–5):** ~1 week.

## Env placeholders (filled later)

`UPLOAD_POST_API_KEY`, `ELEVENLABS_API_KEY` + default voice ID, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON_PATH` + 3 folder IDs, `ADMIN_PASSWORD`. `POSTHOG_API_KEY` for later.

## Open questions (resolve during build)

1. Brand assets — logo, fonts, colors, CTA overlay artwork for the final carousel slide
2. Hook copy style — few-shot Claude on existing high-performing CollegePilot content?
3. Voiceover identity — one consistent brand voice, or rotate?
4. Posting slots — fixed per account (e.g. 8am / 1pm / 7pm ET) or ad-hoc per post?
5. Cache retention — how long to keep rendered MP4s before archiving?

## Risks & mitigations

- **Laptop-closed = missed schedule** → dashboard shows "missed" publishes with one-click retry. Acceptable tradeoff while staying local.
- **Upload-Post outage / ToS change** → keep rendered outputs locally so you can re-post manually.
- **Multi-account spam flag** → 15-min stagger + per-account caption variant.
- **Whisper misalignment** → Phase 4 ships a caption editor to nudge word timings.
- **ffmpeg CPU load** → render only on explicit user action (no auto-render on draft save).
