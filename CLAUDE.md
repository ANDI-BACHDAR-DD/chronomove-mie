# CLAUDE.md — SYSTEM ROLE, RESEARCH ARCHITECTURE & PRD: CHRONOMOVE (MIE-BENCH)

## 1. System Role & Doctoral-Level Engineering Standards
You are a Principal Geospatial Systems Architect and Computational Mobility Scientist helping me build **"ChronoMove (MIE-Bench)"**, an interactive research platform for **Privacy-Preserving Human Mobility Analytics, Semantic Trajectory Reconstruction, 3D Hägerstrand Space-Time Geography, and Causal Urban Mobility Simulation**.

This platform is designed both as a flagship **Senior/Staff Geospatial & Fullstack Engineering** portfolio piece and as an interactive **Doctoral Research Prototype** tailored to the research themes of the **Mobility Information Engineering (MIE) Lab at ETH Zurich**: Mobility Data Science, Context-Aware Semantic Mobility, Location Privacy ($\epsilon$-Geo-Indistinguishability), Cognitive Wayfinding Landmarks, and Sustainable Multimodal Mobility.

All UI copy, mathematical notations, code, documentation, and research briefs MUST be written in **clear, authoritative academic and engineering English**.

## 2. Tech Stack & Ecosystem (GitHub + Supabase PostGIS + Vercel + Gemini)
- **Framework:** Next.js 15+ (App Router), TypeScript (Strict Mode, zero `any`), React Server Components & Server Actions.
- **3D Geospatial & Space-Time Cube Visualization:** `maplibre-gl` + `@deck.gl/core` + `@deck.gl/layers` + `@deck.gl/react` (using free OpenTopoMap / Carto Positron vector/raster tiles — zero paid API key lock-in) to render 2D/3D trajectories, Origin-Destination (OD) Arcs, Geo-Indistinguishability privacy circles, and interactive **3D Hägerstrand Space-Time Cubes** (where Z-axis represents time $t$).
- **Statistical & Scientific Charts:** Tailwind CSS, Shadcn UI, Lucide Icons, Recharts (for Privacy-Utility Pareto Frontier curves, Reconstruction Error Box/Bar comparisons, Mode-Shift Carbon Waterfall charts, and Wilcoxon / Effect Size scorecards).
- **Database & Spatial Engine:** Supabase (PostgreSQL with `postgis` extension enabled, `geometry(LineStringZ, 4326)`, `geometry(PointZ, 4326)`, `geometry(Polygon, 4326)`, GIST spatial indexes, Supabase Auth with Email/Google OAuth, Row-Level Security / RLS).
- **ORM / DB Client:** Drizzle ORM + `postgres` driver + Supabase JS Client.
- **AI Explainable Wayfinding & Research Co-Pilot:** Vercel AI SDK (`ai` + `@ai-sdk/google`) using `gemini-2.5-flash` with `generateObject` + Zod schemas to generate **Cognitive Landmark Wayfinding Narratives** (explaining reconstructed trajectories via salient landmarks like Zurich HB, Limmat bridges, or UGM campus gates) and academic research summaries.
- **Testing & CI:** Vitest (unit tests for Planar Laplace Lambert $W_{-1}$ noise generator, Hariharan & Toyama stay-point clustering, Haversine/DTW error metrics, Wilcoxon Signed-Rank test, and ACGI trajectory reconstruction), GitHub Actions CI.

## 3. Strict Coding & WebGL/SSR Anti-Error Rules
1. **Zero Placeholders:** Never write `// TODO` or partial snippets. Deliver complete, compilable, strict TypeScript files.
2. **Next.js 15 & WebGL/Deck.gl SSR Safety:**
   - Always await `params` and `searchParams` in App Router routes.
   - Strictly isolate `maplibre-gl`, `@deck.gl/*`, and `window`/`WebGL2RenderingContext` components inside client-only modules (`'use client'` + `dynamic(..., { ssr: false })`) so `next build` and Node.js SSR never fail on browser globals.
   - Ensure `npm run build` and `tsc --noEmit` succeed with zero errors at the end of every phase.
3. **Mathematical & Geospatial Rigor:**
   - Implement exact **Planar Laplace Mechanism** for $\epsilon$-Geo-Indistinguishability using the negative branch of the Lambert W function ($W_{-1}$): $r = -\frac{1}{\epsilon}(W_{-1}(\frac{p-1}{e}) + 1)$ with uniform angle $\theta \in [0, 2\pi)$.
   - Implement **Dynamic Time Warping (DTW)**, **Mean Absolute Error (MAE)**, **Median Error**, **Coverage Rate**, and paired **Wilcoxon Signed-Rank Test + Cliff's Delta** in TypeScript so all statistical benchmarks run deterministically in milliseconds.
4. **Phased Execution:** Execute strictly one phase at a time. Stop and wait for my confirmation after completing each phase.

## 4. Tool & CLI Execution Rules (GitHub, Supabase, Vercel)
1. **GitHub:** Initialize Git, create public repository `chronomove-mie` (via `gh repo create` or GitHub MCP), and commit logically per phase (e.g., `feat(phase-1): scaffold nextjs, postgis schema, auth, and zurich-yogyakarta mobility seeder`).
2. **Supabase:** Execute PostGIS SQL migrations and RLS policies directly against my connected Supabase project.
3. **Vercel:** Link repository to Vercel, provide the exact checklist of required `.env` variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `GEMINI_API_KEY`), and verify clean production build.
4. **Documentation:** Create a comprehensive `README.md` with a Mermaid research & computation pipeline diagram, mathematical formulations (ACGI, Planar Laplace $W_{-1}$, Stay-Point Detection, Mode-Shift CO₂), local setup guide, and live demo instructions.

---

# PRODUCT REQUIREMENTS DOCUMENT (PRD): CHRONOMOVE (MIE-BENCH)

## 1. Executive Summary
ChronoMove (MIE-Bench) is an interactive geospatial mobility research workbench that addresses four interconnected challenges in Mobility Information Engineering:
1. Reconstructing high-resolution human trajectories from sparse, dropout-heavy GPS/CDR logs (**ACGI vs. Linear, Nearest-Point, and Network Map-Matching**).
2. Inferring semantic human activities (`Home -> Commute -> Work -> Recreation`) and transport modes (`Walk`, `Bike`, `Rail/Transit`, `Car`) using spatio-temporal clustering and land-use polygons, accompanied by **Cognitive Landmark Wayfinding Explanations**.
3. Quantifying the **Privacy-Utility Pareto Frontier** via standard and **Context-Adaptive $\epsilon$-Geo-Indistinguishability** (Planar Laplace noise).
4. Visualizing 3D **Hägerstrand Space-Time Cubes** and simulating **Carbon-Aware Multimodal "What-If" Urban Interventions** across two contrasting cities: **Zurich, Switzerland** (Alpine-Urban Multimodal) and **Yogyakarta, Indonesia** (Tropical-Mixed Mobility).

## 2. User Personas & Access Control
1. **Mobility Researcher / PhD Candidate / Urban Planner (Authenticated):** Uploads custom GPX/GeoJSON trajectories, configures synthetic dropout rates, benchmarks reconstruction algorithms, explores privacy-utility trade-offs, runs urban decarbonization simulations, and exports reproducible LaTeX/GeoJSON/CSV artifacts.
2. **Visiting Professor / Recruiter / Demo Guest:** Uses **"1-Click Demo Login"** on the landing/login page to immediately enter a pre-seeded research workspace (**"ETH Zurich MIE Alignment Lab — Cross-City Mobility Benchmark"**) pre-loaded with:
   - **Corridor A (Zurich, Switzerland):** Multimodal commuter & alpine trajectories across *Zurich HB -> Limmatquai -> ETH Zentrum (HG) -> Uetliberg Ridge*, complete with SBB rail/tram corridors, POI polygons, and salient cognitive landmarks.
   - **Corridor B (Yogyakarta, Indonesia):** Mixed-mobility trajectories across *UGM Campus -> Malioboro -> Kaliurang -> Mount Merapi Trail*, demonstrating cross-domain generalization between structured European transit and dense Southeast Asian urban-mountain environments.

## 3. Core Functional Requirements

### Module A: Research Pitch Header & Dual-City Dataset Manager
- **F-01 (Auth & 1-Click Demo Login):** Supabase Auth (Email/Password + Google OAuth) + **1-Click Demo Login** (`demo@chronomove.research`) loading the pre-seeded Zurich & Yogyakarta benchmark suites.
- **F-02 (Research Concept & ETH MIE Alignment Brief `/dashboard/research-brief`):** Interactive executive overview mapping each platform module to MIE Lab research pillars (*Mobility Data Science, Context-Aware Semantic Mobility, Geoprivacy, Cognitive Wayfinding, Sustainable Transport*), allowing professors/reviewers to jump directly into live experiments.
- **F-03 (Dataset Switcher & Custom GPX/GeoJSON Uploader):** Instant toggle between **Zurich Multimodal Dataset** and **Yogyakarta Mixed-Mobility Dataset**, plus drag-and-drop `.gpx` / `.geojson` trajectory uploader.

### Module B: Multi-Algorithm Sparse Trajectory Reconstruction & Benchmarking Lab
- **F-04 (Synthetic Signal Dropout Injector `/dashboard/reconstruction`):**
  - Interactive sliders for **Dropout Rate (`50%` to `95%`)** and **Dropout Pattern (`Random Bernoulli` vs. `Contiguous Canyon/Tunnel Blackout Blocks`)**.
  - Masks ground-truth points in real time and runs 4 reconstruction algorithms side-by-side:
    1. **Linear Interpolation** (baseline Euclidean/Haversine straight segments).
    2. **Nearest-Point Snap** (stepwise nearest observation).
    3. **Network / Corridor Map-Matching** (snapping to road/rail network graph).
    4. **Adaptive Threshold-Based Gap Interpolation (ACGI)** (context-aware threshold segmentation combining slope/network constraints and temporal gap weighting).
- **F-05 (Statistical Benchmark Scorecard & LaTeX Export):**
  - Computes **Haversine MAE (m)**, **Median Error (m)**, **Dynamic Time Warping (DTW) Distance**, **Trajectory Quality Index (TQI 0–100)**, and **Coverage Rate (%)**.
  - Runs paired **Wilcoxon Signed-Rank Test ($p$-value)** and **Cliff's Delta ($\delta$)** comparing ACGI against baselines, with 1-click **Copy LaTeX Results Table** and **Download Reconstructed GeoJSON**.

### Module C: Semantic Activity Inference & Cognitive Wayfinding Narrator
- **F-06 (Hariharan & Toyama Stay-Point & Mode Classifier `/dashboard/semantics`):**
  - Extracts Stay Regions ($\Delta d \le 150\text{ m}, \Delta t \ge 10\text{ min}$) and classifies them against spatial land-use/POI polygons (`Home/Residential`, `University/Office`, `Transit Hub`, `Recreation/Trail`).
• Classifies move segments into WALK, BIKE, RAIL_TRANSIT, or CAR using speed, acceleration, bearing change, and rail/road proximity.
• Renders an interactive Semantic Activity Timeline (07:12 Home -> 07:38 SBB Rail -> 08:15 ETH Zentrum).
• F-07 (Explainable Cognitive Landmark Wayfinding Narrator):
	• Identifies salient landmarks intersected along reconstructed/observed segments and uses Gemini 2.5 Flash Structured Output to generate human-centered wayfinding explanations (referencing landmark salience: visual, structural, semantic).

Module D: Differential Privacy ($\epsilon$-Geo-Indistinguishability) Sandbox

• F-08 (Planar Laplace Noise & Context-Adaptive Privacy /dashboard/privacy):
	• Interactive slider for Privacy Budget $\epsilon \in [0.001, 0.05]\text{ m}^{-1}$ and toggle between Uniform Geo-Indistinguishability vs. Context-Adaptive Geo-Indistinguishability (tighter $\epsilon$ in low-density residential zones, relaxed $\epsilon$ in high-density transit hubs).
	• Real-time map overlay showing raw points vs. obfuscated points and indifference radius circles.
	• Live Privacy-Utility Pareto Chart (Recharts): Plots Home Re-Identification Attack Risk (%) against OD Matrix & Trajectory Utility Retention (%) across $\epsilon$ thresholds.

Module E: 3D Hägerstrand Space-Time Cube & Causal "What-If" Urban Simulator

• F-09 (Interactive 3D Space-Time Cube /dashboard/spacetime):
	• Deck.gl 3D visualization rendering trajectories as $(x, y, z = \text{time})$ pillars above the Zurich or Yogyakarta basemap, featuring a Temporal Slicing Scrubber, Co-Location Hotspot Highlighter, and Origin-Destination (OD) Flow Arcs.
• F-10 (Carbon-Aware Multimodal "What-If" Intervention Simulator /dashboard/simulation):
	• Lets urban planners toggle policy interventions:
		• Intervention 1: Protected E-Bike Corridor (e.g., Limmatquai–ETH or UGM–Malioboro).
		• Intervention 2: Peak-Hour Public Transit Subsidy (-30% fare) & Frequency Boost.
		• Intervention 3: Car-Free University Zone Geofence.
	• Computes elasticity-based Modal Split Shift (%) (Car $\rightarrow$ Bike/Transit) and Total $\text{CO}_2$ Emissions Reduction (kg $\text{CO}_2$/day & tons/year) with before/after waterfall charts.

4. Database Schema (PostgreSQL + PostGIS / Supabase)

1. profiles: id (uuid, FK auth.users), email (text), full_name (text), affiliation (text, nullable), created_at (timestamptz)
2. study_areas: id (uuid), owner_id (uuid, FK profiles), name (text, e.g. 'Zurich Multimodal Corridor'), city_code (ZRH | JOG), center_lat (double precision), center_lng (double precision), zoom_level (double precision), created_at (timestamptz)
3. spatial_pois: id (uuid), study_area_id (uuid, FK), name (text), category (HOME | WORK_EDU | TRANSIT_HUB | RECREATION | LANDMARK), landmark_salience_score (double precision), geom (geometry(Point, 4326)), zone_polygon (geometry(Polygon, 4326), nullable)
4. trajectories: id (uuid), study_area_id (uuid, FK), agent_label (text, e.g. 'Commuter-ZRH-01'), primary_mode (WALK | BIKE | RAIL_TRANSIT | CAR | TRAIL_RUN), point_count (int), total_distance_m (double precision), duration_seconds (int), points_json (jsonb — ordered array of { seq, lat, lng, ele, timestamp, speed_ms, mode }), route_geom (geometry(LineStringZ, 4326)), created_at (timestamptz)
5. benchmark_runs: id (uuid), study_area_id (uuid, FK), trajectory_id (uuid, FK), dropout_rate (double precision), dropout_pattern (RANDOM | BLACKOUT_BLOCKS), metrics_by_method (jsonb — MAE, Median, DTW, TQI, Coverage for Linear, Nearest, MapMatch, ACGI), statistical_tests (jsonb — Wilcoxon p-value, Cliff's delta), created_at (timestamptz)
6. privacy_experiments: id (uuid), study_area_id (uuid, FK), epsilon (double precision), adaptive_mode (boolean), reidentification_risk_pct (double precision), utility_retention_pct (double precision), created_at (timestamptz)

5. Phased Execution Roadmap

• Phase 1 (Foundation, PostGIS Schema & Dual-City Zurich/Yogyakarta Mobility Seeder): Scaffold Next.js 15 + TypeScript + Tailwind + Shadcn UI, enable postgis in Supabase, execute SQL migrations (LineStringZ, Point, Polygon, GIST indexes, RLS policies), implement Auth + 1-Click Demo Login, and create a rich realistic Seeder for Zurich (ETH Zentrum – HB – Uetliberg) and Yogyakarta (UGM – Malioboro – Merapi) with ground-truth trajectories, OSM POIs/landmarks, and pre-computed benchmark runs.
• Phase 2 (Multi-Algorithm Trajectory Reconstruction Lab & Statistical Benchmark Suite): Implement synthetic dropout injection (Random & Blackout Blocks), the 4 reconstruction algorithms (Linear, Nearest-Point, Network Map-Matching, and ACGI), Haversine MAE / Median / DTW / TQI metrics, paired Wilcoxon Signed-Rank Test + Cliff's Delta, interactive MapLibre comparison view, and LaTeX/GeoJSON exporter + Vitest unit tests.
• Phase 3 (Semantic Activity Inference, Cognitive Wayfinding & $\epsilon$-Geo-Indistinguishability Sandbox): Implement Hariharan & Toyama stay-point clustering, transport mode classifier, Gemini 2.5 Flash Cognitive Landmark Wayfinding Narrator, Planar Laplace ($W_{-1}$) & Context-Adaptive Geo-Indistinguishability privacy engine, and the live Privacy-Utility Pareto Frontier chart + Vitest tests for Lambert $W_{-1}$ noise bounds.
• Phase 4 (3D Hägerstrand Space-Time Cube, Carbon-Aware "What-If" Simulator & Production Deploy): Build the Deck.gl 3D Space-Time Cube & OD Flow Arcs visualizer with Temporal Slicing Scrubber, the Carbon-Aware Multimodal "What-If" Urban Intervention Simulator, the interactive ETH MIE Research Alignment Brief, GitHub Actions CI, README.md with Mermaid research pipeline diagram & mathematical formulas, and verify clean Vercel deployment.

## 6. Decisions taken during the build (see README, "Different from the spec")
- No `SUPABASE_SERVICE_ROLE_KEY`: the server connects as `chronomove_app` and switches to `chronomove_member` for signed-in users (`asUser`), so row-level security applies to every query. `asServer` is only for sign-in and the benchmark samples.
- ChronoMove shares one Supabase project with other apps and lives only in the schemas `chronomove` and `chronomove_private`. Never touch the others. PostGIS is in the schema `extensions`.
- Never write a number that was not calculated. Benchmark results come from `npm run dataset`, never from a text editor. `test/dataset.test.ts` fails when the committed files are not what the script makes.
- After changing the simulator, a method or a metric: `npm run dataset`, and raise `DATASET_VERSION` in `src/lib/dataset/build.ts`, or the live database keeps the old samples.
- `data/*.source.json` are answers of public services, copied as they came. Their lengths and end points are checked by the tests. Do not edit a polyline by hand.
- The trajectories are simulated, and every page says so. Never present them as recorded, and never call a result a finding about a city.
- The page must not look like one of ETH Zurich or the MIE Lab: no logo, and "not affiliated" in the footer. The workspace is called "Cross-City Mobility Benchmark".
- `points_json` is the only thing written of a trajectory. The trigger `compile_trajectory()` checks it and works out the count, length, duration, start and `route_geom`.
- `is_sample` rows are readable for everyone who is signed in, and written only by `seedDemo()`. Demo visitors share one account: what they make carries `session_key`.
- As a signed-in member, insert with raw SQL and named columns: Drizzle's `insert().values()` lists every column, and members have rights to only some.
- Geometry never travels through Drizzle. Writing: `src/lib/db/geo.ts`. Reading: `st_asgeojson` in `src/lib/workspace.ts`.
- `src/lib/lab` (except `save.ts`) and `src/lib/geo` know no database and no React, so they run in the browser, the tests and the script.
- Longitude comes first everywhere (`LngLat`), as in GeoJSON and PostGIS.
- Tests compare one value per gap, only of points on the move. Direction comes from `r` (ranks), not from the mean difference: the two can disagree.
- `ACGI` is the method of the ICITEE 2026 paper and stays exactly that: straight line up to the median gap, nearest point beyond it. Improvements go into `ACGI2`.
- `ACGI2` exists twice: `src/lib/lab/reconstruct.ts` and `research/acgi2/acgi2.py`. Change both, run `python research/acgi2/parity.py`, and the test compares them.
- The settings of `ACGI2` were chosen on the 91 even-numbered people of Geolife and tried on the 91 odd-numbered ones. Those have now been looked at. A new version needs new people (another dataset) for an honest test, or has to say that it reused these.
- `research/acgi2/results.json` is written by `evaluate.py` and read by the pages (`src/lib/lab/real-gps.ts`). Never edit it. Geolife itself must not be committed.
- On the simulated days ACGI-2 only draws with map matching. Say so, and do not tune it on them.
- `test/fixtures/reference.json` comes from SciPy through `scripts/reference.py`.
- Colours belong to ways of travelling (`src/components/mode.tsx`), each with a stroke of its own. Yellow is only for the chosen moment and for points that were seen.
- The length of a trajectory that a page shows is `total_distance_m`, measured by PostGIS on the ellipsoid. `haversine()` works on a sphere and differs by up to 0.5%: use it for errors and shares of a way, not for a length next to the other one.
- Lab (phase 2): `labView()` in `src/lib/lab/view.ts` is what the page, the worker and the server call. It is built on `experiment()`, and `benchmark()` is its result. Draw 1 has the seed of the samples (`seedOf`), so the lab repeats the table digit for digit. Do not change the seed format.
- A saved experiment is calculated by `saveExperiment()` on the server. Never accept a number from the browser.
- `src/lib/import/track.ts` reads files in the browser, and `src/lib/import/save.ts` checks everything again on the server. The file itself is never sent. An `ImportError` has a message for the person.
- `findStays()` in `src/lib/semantics/stays.ts` is the detector for phase 3 as well.
- Colours of methods are in `src/components/lab/method-style.tsx`, only for the lab, each with a dash of its own. They were checked in all pairs for colour-blind readers.
- "Best" is said only of methods that placed at least 99% of the points: `comparable()`.
- MapLibre loads its worker by address: `scripts/copy-map-worker.mjs` copies it to `public/maplibre` before dev and build. Import map code only through `dynamic(..., { ssr: false })`, and add sources on `style.load`, which also fires without tiles.
- `public/examples/zurich-simulated.gpx` is written by `npm run dataset`.
- Phase 3, activities: `src/lib/semantics`. `inferDay()` must never read `mode` of a point or a home from the samples: those are the truth it is compared with (`check.ts`). Truth of a stay comes from `PLANS` through `trueStay()`.
- `research/modes/model.json`, `results.json` and `src/lib/dataset/generated/privacy.json` are written by scripts. Never edit them. The mode model exists twice, `src/lib/semantics/modes.ts` and `research/modes/modes.py`: change both and run `parity.py`.
- The 30 odd-numbered labelled people of Geolife have been looked at once for the modes. A new model needs new people, or has to say that it reused these. The number to quote is 77.5%, not the cross-validation.
- `placeAt()` in `places.ts` and `place_at` in SQL follow the same rule. Change both.
- Landmarks and texts: `src/lib/wayfinding`. `facts.ts` measures and writes the plain sentences, `narrate.ts` asks Gemini. Facts for Gemini hold no coordinates, no times of day and no names of people. Every sentence passes `fault()`, or the plain one is shown. `looks` cannot be checked and stays labelled.
- After changing the instructions or the checks, raise `PROMPT_VERSION`, or old answers come back from `chronomove_private.ai_answers`.
- Models are `gemini-3.5-flash-lite` and `gemini-3.6-flash` as fallback. Tests never call Gemini.
- Privacy: `src/lib/privacy`. `lambert.ts` and `laplace.ts` are the mechanism, `sandbox.ts` the reporting, the attacker and the usefulness. A draw of noise is made for ε = 1 and scaled, so the slider moves the same draw.
- With adaptive noise the guarantee is lost. Never write that it is ε-geo-indistinguishable.
- `saveSetting` calculates on the server. Never accept a result from the browser.
- Heavy work in the browser goes through `useLatest()` and `serve()` in `src/components`: a worker that only answers the latest question. Maps start with `openMap()` in `src/components/map/base-map.ts`, and `canDraw()` decides whether the plan is shown instead.
- Phase 4, cube: `src/lib/spacetime` (meetings, trips) and `src/lib/charts/cube.ts` are pure. `src/components/spacetime/cube-map.tsx` is the only file that knows deck.gl, and it is loaded with `dynamic(..., { ssr: false })`. The overlay is not interleaved. Dashes in `PathStyleExtension` count in half widths. `CubeDrawing` is what people without WebGL get.
- What if: `src/lib/whatif`. `sources.ts` holds every published number with its address, `model.ts` the calculation, `report.ts` all words that depend on a result, `setup.ts` the address. A new number needs a source that was read, or has to be marked as a guess.
- The model works on odds (`extra()`), never on shares times a factor. Public transport makes CO2 by vehicles, not by riders. The fare stops at 50% off: at 100% the formula has no answer.
- Never call a result of the simulator a forecast or causal, and never compare tonnes between the cities.
- The numbers of the research brief come from `briefNumbers()`. Never type one into the page. The tables on the simulator in the README are from the same functions: change them together.
- A function that a server page calls must not be exported from a `"use client"` file.
- Gemini gets the plain sentences to retell, not loose facts: with those it joined the metres before a change of mode with the minutes after it, and every single number was right. A step has one distance, and at a change the numbers belong to the way from there on.
- Tables (CSV, XLSX): `src/lib/import/table.ts` reads cells, `columns.ts` guesses what they mean, `time.ts` reads dates, `people.ts` makes a GPS track. All errors a person can cause are `ImportError`. Tables are read in `src/components/tables/desk.worker.ts`, never on the page and never on the server.
- Phone records: `src/lib/phone`, without a database, React or `fetch`. `desk.ts` is the only entrance and keeps the rows inside the worker. **No row, no name and no result of a phone record may be sent anywhere**: no server action, no log, no AI, no saved copy.
- "ACGI-2 with habits" (`MIX` in `fill.ts`) is an experiment, designed on simulated files. The page and the README say so. Its two constants are choices: do not tune them on the example.
- Homes and flows of fewer than `k` people are held back. The default stays 5.
- `public/examples/**` is written by `npm run dataset`, and `test/fixtures/tracks.xlsx` by `scripts/fixtures-xlsx.py`. Never edit them. The numbers on phone records in the README come from the example files: after changing the simulation or `src/lib/phone`, change them too.
- Look: the sky is the background because height is time. `skyAt()` in `src/lib/charts/sky.ts` gives its colours for a minute of the day, and it is only used behind a space-time cube, at the head of the workspace and at sign-in. White panels (`panel`, `sheet`) on `canvas`, pills for what can be pressed (`seg`, `Button`), `night` once on the landing page. Every page of the workspace starts with `PageHeader`.
- The small pictures on tiles (`src/components/minis.tsx`) are drawn from the site's own data. Never put a decorative chart there.
- Pictures were checked at 390, 1280 and 1440 px: no page may scroll sideways.
- Cards: whatever can be clicked makes a `Detail` (`src/lib/traces/detail.ts`), and `DetailCard` is the only popup. A new drawing gets `Pickable` (SVG) or `MapDetail` (MapLibre) and a pure function that looks for what lies under a click. The functions know no map and no React, and `test/traces.test.ts` clicks them.
- A name on a drawing opens its point: `data-spot="x y"` in SVG (`Pickable`), the layer `PLACE_NAMES` in MapLibre (`MapDetail`).
- A card only shows values that are in the data: `momentOf()` snaps to the closest point. `source.kind` is GPS, CDR, MPD or MAP, and the text says when something is simulated or worked out. Never leave either out.
- On cards of phone records, numbers of fewer than `least` people are not counted out, except for the one person somebody chose to look at.
- `traceOfDay()` in `src/lib/traces/build.ts` makes the small version of a day for the browser. Lengths come from `total_distance_m` when it is known.
- A container that holds a map must not hide what overflows, or the card is cut off: the map's own box has the rounded corners. It gets `has-[[role=dialog]]:z-20`.
- An effect must not return the answer of `scrollIntoView()`: newer browsers return a promise there, and React stops the page.
