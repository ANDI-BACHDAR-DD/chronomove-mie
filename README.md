# ChronoMove

A benchmark for sparse movement data. It hides most of a GPS track, brings it back with four methods, and measures how far off each one is, in Zurich and in Yogyakarta.

**Live:** https://chronomove-mie.vercel.app

**Try this:**
- On the front page, move the yellow time slider. Ten people travel through two cities on the same day. Whoever stays draws a vertical line.
- Press "Open the live demo", no sign-up needed. Open "Zurich", then "ZRH-01": a commuter's day with its stays, its tram ride by the real timetable, and what is left of it when 95% of the points are gone.
- Under "Benchmark", read the results and the list of what limits them.

This is phase 1 of 4: the data, the methods, the first results and the pages that show them. Next come a lab to run experiments of your own, stays and location privacy, and a simulator of transport policy.

An independent project. It is not affiliated with or endorsed by ETH Zurich or Universitas Gadjah Mada.

## What it found

Ten trajectories, each hidden in six ways, make 60 runs. In how many of them do the errors of ACGI differ from those of another method beyond chance?

| ACGI against | ACGI closer | No clear difference | ACGI further off |
|---|---|---|---|
| Straight line | 17 | 43 | 0 |
| Nearest point | 32 | 28 | 0 |
| Map matching | 3 | 51 | 6 |

Knowing the streets is what helps, and plain map matching knows them too. After long blackouts no method gets close: the way someone took is no longer in the data.

## How it fits together

```mermaid
flowchart LR
  subgraph Sources [Public services, answers kept in data/]
    O[OpenStreetMap:<br/>19 routes, 29 places, zones]
    H[Height models:<br/>EU-DEM, SRTM]
    T[Timetable of tram 14]
  end
  Sources --> S[Simulator<br/>10 travellers, fixed seeds]
  O --> N[Street and rail network<br/>as a graph]
  S --> TR[Trajectories<br/>ground truth]
  TR --> D[Dropout<br/>single points or blackouts]
  D --> R[Four methods]
  N --> R
  H --> R
  R --> M[Error, DTW, coverage,<br/>Wilcoxon, Cliff's delta]
  TR --> M
  M --> F[(Files in the repository,<br/>checked by tests)]
  F -->|seeder| P[(PostgreSQL + PostGIS<br/>row-level security)]
  P --> W[Pages: cube, plans, tables]
```

**Nothing is typed in.** The results are calculated by `npm run dataset` from the same code the site uses. A test runs it again and fails when the files in the repository are not what it makes.

**The travellers are simulated, the streets are not.** Every route is real OpenStreetMap geometry. On it, walkers slow down uphill by Tobler's function, cars wait at lights, and the tram keeps to its timetable. A recorded track would be better, but recordings of named people's days do not belong in a public repository.

## The methods

A gap is what lies between two points that were seen, $a$ at time $t_a$ and $b$ at $t_b$. For a hidden time $t$, let $s = (t - t_a) / (t_b - t_a)$.

| Method | Position at $t$ |
|---|---|
| Straight line | $a + s\,(b - a)$ |
| Nearest point | $a$ if $t - t_a \le t_b - t$, else $b$ |
| Map matching | The point at the share $s$ of the shortest path in the network between $a$ and $b$. None when one of them is more than 60 m from a street |
| ACGI | Decides for each gap, see below |

ACGI (Adaptive Threshold-Based Gap Interpolation) takes the first rule that fits:

1. The gap is at most 60 s long: straight line.
2. The two points are at most 50 m apart: the person stayed, so nearest point.
3. There is a path that is at most 2.5 times as long as the straight line and needs at most 45 m/s: along that path. Below 2.2 m/s the traveller is on foot, and time is spread by Tobler's walking speed $v = 6\,e^{-3.5\,|\mathrm{slope} + 0.05|}$ km/h.
4. Otherwise: straight line.

The values were set from what they mean and not tuned on these results. One thing changed after the first run: rule 1 moved ahead of rule 2, because twenty seconds of walking are less than 50 m and had passed for a stay.

ACGI comes from the author's master's thesis on call detail records, where it chooses between a straight line and the nearest point by the length of the gap. The version here adds the street network and the slope. Its numbers cannot be compared with those of the thesis.

## The measures

- **Error:** great-circle distance between a hidden point and where a method put it. The tables show the mean over points on the move. Everyone is easy to place at a desk.
- **DTW:** dynamic time warping of the two lines, in metres per step. It compares shape and forgives being early or late.
- **Coverage:** share of the hidden points a method has an answer for.
- **TQI:** $50 \cdot 2^{-\mathrm{MAE}/50} + 30 \cdot 2^{-\mathrm{DTW}/25} + 20 \cdot \mathrm{coverage}$. A summary defined here, stored and not used for any conclusion.
- **Tests:** Wilcoxon signed-rank and Cliff's delta over gaps, with one value per gap. Points within a gap depend on each other, and testing them one by one would make almost anything significant. The code agrees with SciPy to twelve digits where the distribution is exact.

## What limits the results

- Map matching and ACGI know a network that contains every street the travellers used. Real maps have holes.
- The network holds the streets of 19 routes, not whole cities. There are fewer ways to go wrong than in reality.
- Five trajectories per city show how methods behave. They say nothing about a city.
- 60 runs with three tests each: at p < .05, a few differences appear by chance. No correction was made, and the counts above should be read with that in mind.

## The database

| Table | What it holds |
|---|---|
| `study_areas` | The two corridors, and later those of members |
| `spatial_pois` | Places with their OpenStreetMap id, a point, and for some the outline of a zone |
| `network_lines` | Streets, paths and rails |
| `trajectories` | Points as JSON, and what PostGIS works out from them |
| `benchmark_runs` | Results with the seed that says which points were hidden. They can be deleted, never edited |
| `privacy_experiments` | For phase 3 |

**One source for each fact.** Only the points of a trajectory are written. A trigger checks them (in order of time, on the globe, with a known mode) and works out the count, the length, the duration and the `LineStringZ`. A length that disagrees with its points cannot be stored.

**Isolation in the database.** The server connects as a role without rights of its own and switches to a second role for each signed-in person. Row-level security filters every query. Visitors of the demo share one account, and the same policies keep them out of each other's work.

## Different from the spec

| Spec | Here | Why |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Not used | That key skips row-level security. The app has a database role of its own |
| Workspace "ETH Zurich MIE Alignment Lab" | "Cross-City Mobility Benchmark" | The name could be read as a lab of ETH Zurich |
| Rail to ETH by S-Bahn | Tram line 14 | Its track and times could be taken from the public timetable |
| Hike by train to Uetliberg | On foot from Triemli | The same, and it is the climb that makes the slope matter |
| Modes without motorcycles | `MOTORCYCLE` added | Yogyakarta moves on them |
| No table for the network | `network_lines` | Map matching needs one |
| Benchmark snapshots before the methods (phase 2) | The four methods are already here | A result has to be calculated by something |

## Run it yourself

You need Node.js 22, PostgreSQL 16 or later with PostGIS for the tests, and a Supabase project for the app.

```bash
git clone https://github.com/ANDI-BACHDAR-DD/chronomove-mie && cd chronomove-mie
npm install
cp .env.example .env.local        # then fill it in
npm run dev
```

1. Run the files in `supabase/migrations` in order.
2. Give the app's role a password: `alter role chronomove_app password '…'`, and put it in `DATABASE_URL`.
3. For the demo button, run `supabase/demo.sql` with a bcrypt hash of a password, and set that password as `DEMO_PASSWORD`.

| Variable | Needed | What for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Sign-in |
| `DATABASE_URL` | yes | The `chronomove_app` role, through the transaction pooler |
| `DEMO_PASSWORD` | for the demo | The shared demo account, which also owns the samples |
| `APP_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN` | no | A domain of your own, Google sign-in |

```bash
npm test            # against a throwaway database built from the real migrations
npm run dataset     # simulate and calculate everything again, about 15 seconds
```

## Data and credits

Streets, rails, places and zones: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, through [routing.openstreetmap.de](https://routing.openstreetmap.de), [Nominatim](https://nominatim.openstreetmap.org) and [Transitous](https://transitous.org). Tram times: [opentransportdata.swiss](https://opentransportdata.swiss). Heights: EU-DEM (Copernicus) and SRTM (NASA), through [Open Topo Data](https://www.opentopodata.org). The space-time cube follows Torsten Hägerstrand, "What about people in regional science?" (1970).

## Author

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app).
