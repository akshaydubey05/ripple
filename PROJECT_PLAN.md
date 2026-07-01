# Ripple — Project Plan & Build Brief

> Project spec for Ripple. It contains the concept, the exact data sources, the recommended tech stack, the architecture, the UI/design direction, and a phased build roadmap.

---

## 0. Free & Simple Side-Project Version (READ THIS FIRST)

This whole project can be **100% free** and kept **simple**. Use these locked-in choices and ignore the heavier production options later in this doc.

**Free hosting & services (all have free tiers):**
- **Frontend:** Vercel — free.
- **Backend:** Render — genuinely free tier (service sleeps when idle, wakes on request). *(Note: Fly.io dropped its free tier — it now needs a card + pay-as-you-go, so prefer Render to stay $0.)*
- **Database:** **Supabase** (hosted PostgreSQL, PostGIS available as a 1-click extension) — free tier, low setup: just grab the connection string. *(Neon also works; Supabase is the locked-in pick.)*
- **Data sources:** NASA EONET, USGS, FRED, yfinance — all free.
- **AI explanations:** **Google Gemini API free tier** (best free option) or **Groq** free tier. *Or skip AI entirely at first and use simple text templates like "Drought in {region} may raise {commodity} prices" — zero cost.*

**The one paid trap to avoid:** AWS Bedrock is pay-per-use (not free). Swap it for Gemini/Groq free tier or templates. Everything else is free open-source.

**Keep it simple — for the side project, DROP these (production overkill):**
- ❌ Kubernetes, ❌ Terraform, ❌ Redis — not needed. Vercel + Neon + Render replace all of it.
- ⏳ Uber H3 and the time-machine slider — make them optional/Phase 2+, not MVP.

**Avoid these complexity traps (swap for the simpler thing — saves real time):**
- **No PostGIS for MVP.** Ripple arcs are just lon/lat → lon/lat lines drawn in the browser (deck.gl `ArcLayer`), and region→commodity is a static JSON — no spatial DB queries needed. Store plain `lat`/`lon` columns. Use **SQLite locally** (zero setup) and **Neon Postgres** when deployed. Add PostGIS only in Phase 2 if you ever do real geo-queries.
- **No background scheduler / worker.** Render's free tier sleeps when idle, so a cron/APScheduler worker won't fire reliably. Instead, **fetch EONET on demand and cache ~15 min**: when `/api/events` is hit and the cache is stale, refetch. Zero extra infra.
- **One price source, not two.** FRED *and* yfinance is redundant; FRED needs a key. Just use **yfinance** (no key) for MVP.
- **shadcn/ui + Zustand are optional.** Plain **Tailwind** + a little `useState`/context covers the MVP UI and state ("selected event"). Add shadcn/Zustand later only if a component truly needs them.
- **deck.gl: use just 2 layers.** `ScatterplotLayer` (event points) + `ArcLayer` (ripples). Skip `TripsLayer`/animation polish until it works.

**Map choice matters:** use **MapLibre GL** (free, no token). Avoid Mapbox — it charges after a usage limit.

**True MVP (small & doable):** fetch EONET → show events on a dark map → draw arcs to affected regions → show a short text blurb on click. That's it.

---

## 1. The Idea (one paragraph)

**Ripple** shows how a natural event on one side of the world reaches your everyday life. A drought in Brazil → coffee crops hit → coffee prices rise → your morning cup costs more. The app is a beautiful interactive world map: when a natural event happens (wildfire, storm, volcano, flood, drought), you watch a "ripple" animate outward from it along supply routes to the regions, products, and prices it affects. Tap any event to get a short, plain-English AI explainer of the likely impact. **Cool factor:** nobody visualizes these hidden connections. **Useful factor:** everyone has wondered "why did this suddenly get expensive / delayed?" — Ripple answers it.

---

## 2. Core Features (MVP → polished)

1. **Live event globe/map** — pull current natural events from NASA EONET and plot them.
2. **Ripple animation** — animated arcs from each event to the regions/ports/products it can affect.
3. **Impact panel** — click an event → AI-written explanation of what it could make more expensive, scarce, or delayed, and why.
4. **Commodity link** — show the real price trend of the affected commodity (coffee, cocoa, oil, wheat, gas, semiconductors).
5. **Time machine (stretch)** — slider to replay past events and their ripples.
6. **Search / filter** — by region, event type, or commodity ("show me everything affecting coffee").
7. **Shareable cards (stretch)** — auto-generate a nice image/card of "today's biggest ripple" for social.

---

## 3. Data Sources (all free, mostly no key)

| Purpose | Source | Notes |
|---|---|---|
| Natural events | **NASA EONET v3** — `https://eonet.gsfc.nasa.gov/api/v3/events` | No key. Categories + geometry + dates. The spine. |
| Earthquakes (optional) | **USGS** — `https://earthquake.usgs.gov/fdsnws/event/1/` | Real-time GeoJSON feeds. |
| Active fires (optional) | **NASA FIRMS** | Free API key. Adds granular fire hotspots. |
| Commodity / market prices | **FRED** (`https://fred.stlouisfed.org`, free key) + **yfinance** (Python lib) | FRED for official commodity series; yfinance for tickers. |
| Ports & shipping geography | **World Port Index** / Marine Cadastre (static dataset) | Approximate ripple lines with great-circle arcs to nearest ports/regions. |
| Region → commodity map | **Build your own curated JSON** | e.g. Brazil→{coffee, soy, sugar}, Taiwan→{semiconductors}, Gulf→{oil}. ~50 entries covers most impact. |
| AI explanations | **Google Gemini API (free tier)** or **Groq** (free) | Free options. Skip AI at first with text templates if you prefer zero setup. (AWS Bedrock works too but is paid.) |

> The "region → commodity" lookup is the secret sauce. Keep it as a versioned JSON/seed table you can expand.

---

## 4. Recommended Tech Stack

**You already have the backend covered.** Here's the full picture, marked with what's new for you.

### Frontend (the new part — where the "wow" lives)
- **React + TypeScript + Vite** — modern standard. *(new: TS + React)*
- **deck.gl** (Uber/vis.gl) — WebGL layers for animated arcs/ripples (`ArcLayer`, `GreatCircleLayer`, `TripsLayer`). *(new)*
- **MapLibre GL** via `react-map-gl` — free, open base map, no Mapbox token needed. *(new)*
- **Uber H3** (`h3-js`) — hexagon spatial indexing for grouping/aggregating impact zones. *(new — great resume signal)*
- **Tailwind CSS + shadcn/ui** (Radix primitives) — top-tier modern component system. *(new)*
- **Framer Motion** — smooth UI micro-animations and panel transitions. *(new)*
- **TanStack Query** — data fetching/caching. **Zustand** — light state. *(new, small)*

### Backend (Go — chosen for fast cold-starts on free tiers + single-binary deploy)
- **Go + chi** — small, idiomatic HTTP router; compiles to one static binary with a tiny memory footprint and near-instant cold start (matters because Render's free tier sleeps when idle). Concurrency is first-class.
- **`database/sql`** with two drivers chosen by `DATABASE_URL`: **modernc.org/sqlite** (pure-Go, no CGO) for zero-setup local dev, **pgx** for **Supabase free-tier Postgres** in deploy. Plain `CREATE TABLE IF NOT EXISTS` migration — no ORM needed for this small schema.
- **Google Gemini / Groq (free tier)** — AI impact explanations, called over plain HTTP. (Bedrock works but is paid — see Section 0.)
- **On-demand ingestion** — no background worker (won't fire on a sleepy free tier). `/api/events` refetches EONET when the cache is older than the TTL.
- ~~Redis~~ — skip for the side project; add later only if you need caching.
- *Note: Go has no `yfinance`; commodity prices come from the keyless Yahoo Finance chart API (tickers map 1:1, e.g. `KC=F`), cached hard with graceful fallback. (Stooq was the original pick but is now bot-gated.)*

### DevOps / Deploy (keep it free & simple)
- **Vercel** (frontend) + **Render** (backend) + **Supabase** (database) — all free tier.
- **GitHub Actions** — CI + the scheduled data ingestion job.
- ~~Terraform / Kubernetes~~ — production overkill for a side project; skip them.

### Verdict on the stack
**Go backend + React frontend.** Go gives a single-binary, low-memory, fast-cold-start API (ideal for free tiers); the frontend trio to learn is **TypeScript/React, deck.gl, and Tailwind**. Supabase Postgres in deploy, SQLite locally. Nothing else required.

---

## 5. Architecture (simple)

```
[EONET / USGS / FRED / Yahoo Finance]
            │  (on-demand refetch when cache is stale, ~15 min TTL)
            ▼
   Go (chi) backend  ──>  SQLite (local) / Postgres (Supabase free tier)  (events, prices, region→commodity map)
       │   │
       │   └── Gemini / Groq free tier (generate impact explanation per event, cached)
       ▼
   REST/JSON API  ──>  React + deck.gl frontend (globe + ripples + impact panel)
```

Keep it stateless and cache aggressively. The frontend never calls external APIs directly — it only talks to your Go API.

---

## 6. UI / Design Direction — NEO-BRUTALISM (make it top-rated)

Target a **neo-brutalist** aesthetic — raw, bold, high-contrast, exposed structure. The kind of thing people screenshot. The dark world map is the hero; stark brutalist chrome sits on top of it.

- **Brutalist chrome:** opaque panels with **thick black borders (3px solid)**, **hard offset shadows** (`6px 6px 0 #000`, no blur), **zero border-radius**, visible grid/structure. Nothing soft, frosted, or rounded.
- **Theme:** dark map base (CARTO dark-matter, free, no token) so the white/accent brutalist blocks and bordered markers pop. Punchy palette: one electric accent (lime-yellow) + data-driven category colors per event type (wildfire, storm, volcano, flood, ice, drought). Avoid rainbow clutter.
- **Typography:** bold **Space Grotesk** for headings (big, uppercase, tight tracking) + **JetBrains Mono** for data/labels/counters. Loud hierarchy: huge confident numbers, monospace labels.
- **Motion (sells it, but keep it brutal not floaty):** ripple arcs animate outward; panels snap/slide in with Framer Motion; numbers count up; buttons & cards "press" on hover (translate + the hard shadow snaps shut). 60fps — animate transforms/opacity only.
- **Micro-interactions:** blocky skeleton loaders (never spinners), chunky filter chips, optimistic UI, toasts, smooth map fly-to on select.
- **Polish details:** consistent 4/8px spacing scale, focus-visible rings (thick, accent-colored), reduced-motion support, fully responsive, tasteful empty state + onboarding tooltip.
- **Accessibility:** semantic HTML, ARIA on the map controls, keyboard navigation, WCAG-AA contrast (brutalism's high contrast helps here). (Top-rated sites are accessible.)
- **Components:** hand-rolled brutalist Button / Panel / Badge / Skeleton via `cva` + `cn` (shadcn structure, brutalist skin). `lucide-react` icons, drawn boxy.
- **References to emulate:** Gumroad, Figma's brutalist marketing, brutalist.directory, raw Swiss-grid data dashboards.

---

## 7. Build Roadmap (phased)

**Phase 0 — Setup (½ day)**
- Vite + React + TS, Tailwind, Go (chi) backend skeleton, SQLite local / Supabase Postgres, repo + GitHub Actions.

**Phase 1 — Data spine (1–2 days)**
- Ingester pulls EONET → stores events in Postgres. `/api/events` endpoint. Render events as points on a MapLibre map.

**Phase 2 — Ripples (2–3 days)**
- Build the region→commodity JSON. For each event, compute affected regions/ports and draw deck.gl animated arcs. Add H3 aggregation.

**Phase 3 — Impact + AI (1–2 days)**
- Wire FRED/yfinance for commodity prices. Gemini/Groq free tier generates the plain-English impact text (cache per event). Build the glassmorphism detail panel with the price chart.

**Phase 4 — Polish (2–3 days)**
- Framer Motion transitions, filters/search, time-machine slider, shareable cards, responsive + a11y pass, deploy.
- **H3 "density mode" toggle** — optional dots ↔ hex-heatmap switch (`h3-js` + deck.gl `H3HexagonLayer`). Deferred here from MVP: with ~200 sparse events it adds little, but it becomes genuinely useful once Phase 5 adds high-density layers (FIRMS/USGS), and it's the resume signal.

**Phase 5 — Stretch**
- USGS + FIRMS layers, user-saved "watch a commodity," daily auto-generated social post.

---

## 8. Suggested first prompt

> "Set up a new project called Ripple. Frontend: React + TypeScript + Vite, Tailwind, deck.gl, react-map-gl with MapLibre, Framer Motion, TanStack Query. Backend: Go with the chi router and `database/sql` (SQLite locally via modernc.org/sqlite, Postgres via pgx for Supabase). Scaffold the repo structure, a `/api/events` endpoint that fetches NASA EONET v3 events and returns GeoJSON, and a React map that renders those events as points on a dark MapLibre base map. Use a clean, modern dark 'mission-control' design system."

Then build phase by phase using Section 7.

---

*Is your stack good? Yes — backend is ready as-is. Add the frontend trio (TypeScript/React, deck.gl + H3, Tailwind/shadcn) and you're fully equipped.*
