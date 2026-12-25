# ChronoMove

A workbench for movement data, in Zurich and in Yogyakarta. It hides most of a GPS track and brings it back with five methods. It reads from positions alone what someone did all day. It measures how much noise it takes to hide a home. It opens call records (CDR) and mobile positioning data (MPD) without sending them anywhere. And it asks what cheaper trams, a cycle lane or a car-free campus would do to traffic and CO2.

**Live:** https://chronomove-mie.vercel.app

**Try this:**
- On the front page, move the yellow time slider. Ten people travel through two cities on the same day. Whoever stays draws a vertical line.
- Press "Open the live demo", no sign-up needed. Open "Zurich", then "ZRH-01": a commuter's day with its stays, its tram ride by the real timetable, and what is left of it when 95% of the points are gone.
- Click any line or point, on any map or cube. A card says when, how far, how fast, and which data it comes from: GPS, CDR or MPD. The arrows on it walk through the day.
- Open "Space-time cube": the same days in 3D over a street map. Press play, or click on a line under "Together in time and space" to see who met where.
- Open "Reconstruction" and drag the slider to 95%. Switch to blackouts, then press "The longest one" to see where each method went wrong.
- Under "GPS tracks", drop a GPX, GeoJSON, CSV or Excel file from Zurich or Yogyakarta, or use an example.
- Under "Phone records", press "Try simulated CDR". See homes, flows and one person's two weeks hour by hour, and how few moments give somebody away.
- Under "Activities", see a day read from nothing but positions and times, with what the simulation really did below it. Then let Gemini tell the way by its landmarks.
- Under "Privacy", move the slider until the attacker no longer finds the home. Then switch to "Once per place".
- Under "What if", close a campus to cars, change the fare and the departures, and compare the two cities. Every scenario has an address you can share.
- Under "Benchmark", read the results and the list of what limits them. "Research brief" puts all questions on one page.

An independent project. It is not affiliated with or endorsed by ETH Zurich or Universitas Gadjah Mada.

## What it found

**On recorded GPS tracks.** ACGI-2 was designed on 91 people of the Geolife data. Its settings were then written down, and it was tried on 91 others: 12,418 gaps, with the visible points as far apart in time as in the author's 2026 paper. Mean over people of the error in metres:

| | Error | ACGI-2 against it, 95% interval | ACGI-2 closer for |
|---|---|---|---|
| **ACGI-2** | **232.7** | | |
| Map matching | 241.2 | −3.5% (−5.4 to −1.7) | 61 of 91 people |
| ACGI-2 without streets | 240.5 | | |
| Straight line | 252.5 | −7.8% (−10.1 to −5.9) | 80 of 91 |
| Stop, then move (CPI, Hwang et al. 2022) | 259.8 | −10.5% (−12.9 to −8.3) | 88 of 91 |
| ACGI as published in 2026 | 437.1 | −46.8% (−50.8 to −41.7) | 91 of 91 |
| Nearest point | 448.5 | −48.1% (−52.2 to −43.0) | 91 of 91 |

It is the closest in all five classes of gap length, from under a minute to over two hours (the longest class has only 17 gaps). All differences are beyond chance (Wilcoxon signed-rank over people, Holm-corrected, p ≤ 5·10⁻⁶). The code, the protocol and all numbers are in [research/acgi2](research/acgi2).

**On the simulated days of the site.** Ten trajectories, each hidden in six ways, make 60 runs. In how many of them do the errors of ACGI-2 differ from those of another method beyond chance?

| ACGI-2 against | ACGI-2 closer | No clear difference | ACGI-2 further off |
|---|---|---|---|
| Straight line | 25 | 35 | 0 |
| Nearest point | 32 | 28 | 0 |
| ACGI as published | 28 | 32 | 0 |
| Map matching | 2 | 55 | 3 |

Against map matching it is a draw here. The map has every street the travellers used, and the shortest way is nearly always the right one. Recorded tracks are not like that. After long blackouts no method gets close: the way someone took is no longer in the data.

**How someone travels, on recorded tracks.** A model learned from 34 people of Geolife who wrote down how they travelled, and was then tried once on 30 others. It named 77.5% of their time correctly (95% interval 70 to 84, mean of the three classes): 87.5% on foot, 79.1% in a vehicle and 65.8% on a bicycle. Two limits on the speed reach 71.7%. Protocol and code: [research/modes](research/modes).

**Hiding a home.** With ε = 0.0098 per metre, a position moves by 204 m on average. The three simulated homes in Zurich, 100 draws of noise:

| What is sent | Homes found | Usefulness kept |
|---|---|---|
| One single report | 26% | |
| Every point, with fresh noise | 99% | 77% |
| The same, adaptive | 70% | 76% |
| One answer per place | 27% | 52% |
| One answer per place, adaptive | 10% | 55% |

Noise that is new each time cancels out while someone sits at home. The mechanism does what it promises, but it promises it for one report, and a phone sends a thousand a day.

**What a measure would change.** 30% off the fare, 20% more departures, a cycle lane and a car-free campus, applied to 10,000 trips a day. The effects are borrowed from published studies. This is no forecast. Change in the CO2 of these trips, with the middle 90% of 2,000 draws:

| In the long run | Zurich | Yogyakarta |
|---|---|---|
| Cheaper, more frequent public transport | −11% (−14 to −9.0) | −0.1% (−0.1 to 0.0) |
| Protected cycle lane | −1.7% (−3.1 to −0.7) | 0.0% (−0.1 to 0.0) |
| Car-free campus | −11% (−15 to −7.6) | −5.7% (−8.0 to −3.9) |
| All three | −24% (−29 to −20) | −6.8% (−9.3 to −4.6) |

In Yogyakarta 0.7% of the people counted at four crossings used public transport. More of almost nothing stays small, and in the first year the extra buses make slightly more CO2 than their new riders save. The car-free campus works there only with about 6.5 times the buses of today.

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
  D --> R[Five methods]
  N --> R
  R --> M[Error, DTW, coverage,<br/>Wilcoxon, Cliff's delta]
  TR --> M
  M --> F[(Files in the repository,<br/>checked by tests)]
  F -->|seeder| P[(PostgreSQL + PostGIS<br/>row-level security)]
  P --> W[Pages: cube, plans, tables]
  G[Your GPS file: GPX, GeoJSON,<br/>CSV or Excel, read in the browser] --> L
  PH[Your phone records: CDR or MPD] --> PW[Homes, flows, hidden hours,<br/>uniqueness: a web worker,<br/>nothing is sent]
  P --> L[Lab: the same code<br/>in a web worker]
  L -->|only the setup| V[Server calculates again] --> P
  P --> A[Activities:<br/>stays, places, modes]
  GL[Geolife, 34 people] -->|counts| A
  A --> K[Ways and landmarks<br/>as facts]
  K -->|names, sides, distances| GE[Gemini] -->|each sentence checked| K
  P --> X[Privacy sandbox:<br/>noise, attacker, usefulness]
  P --> C[Space-time cube:<br/>deck.gl over MapLibre]
  A -->|stays and trips| C
  PS[Published elasticities,<br/>mode shares, CO2 factors] --> Y[What if:<br/>2,000 draws in the browser]
  M --> B[Research brief]
  X --> B
  Y --> B
```

**Nothing is typed in.** The results are calculated by `npm run dataset` from the same code the site uses. A test runs it again and fails when the files in the repository are not what it makes.

**The travellers are simulated, the streets are not.** Every route is real OpenStreetMap geometry. On it, walkers slow down uphill by Tobler's function, cars wait at lights, and the tram keeps to its timetable. A recorded track would be better, but recordings of named people's days do not belong in a public repository.

## The methods

A gap is what lies between two points that were seen, $a$ at time $t_a$ and $b$ at $t_b$. For a hidden time $t$, let $s = (t - t_a) / (t_b - t_a)$.

| Method | Position at $t$ |
|---|---|
| Straight line | $a + s\,(b - a)$ |
| Nearest point | $a$ if $t - t_a \le t_b - t$, else $b$ |
| ACGI (2026) | The straight line if $t_b - t_a \le \tau$, else the nearest point. $\tau$ is the median gap |
| Map matching | The point at the share $s$ of the shortest path in the network between $a$ and $b$. None when one of them is more than 60 m from a street |
| ACGI-2 | The geometric median of up to four journeys, see below |

**ACGI** is the method the author [published at ICITEE 2026](https://doi.org/10.1109/ICITEE71123.2026.11831745). It asks how long a gap is, and then takes one of two answers whole.

**ACGI-2** asks which journeys fit what was seen, and takes the place closest to all of them. Let $L = t_b - t_a$ and let $x_1(t), \dots, x_n(t)$ be the positions on those journeys at time $t$. Then

$$\hat x(t) = \arg\min_x \sum_i \lVert x - x_i(t) \rVert$$

If each journey is equally likely, no other place has a smaller expected error in metres. That is the definition of the geometric median, and it is why the method aims at the measure it is judged by. The journeys are two ways, each with two timings:

1. **Ways.** The straight line, and the shortest way along the streets if both ends are within 60 m of one and the way is at most 2.5 times as long as the line plus 100 m.
2. **Even speed.** The share of the way is the share of the time.
3. **Speeds from both sides.** Let $v_a$ and $v_b$ be the speeds seen next to the gap and $\bar v$ the mean speed needed in it. Someone who moves before the gap, stands after it and has $v_a > \bar v$ arrived early and waited. The other way round, they left late. If one speed is above $\bar v$ and the other below it, the speed changes once. Otherwise it is even.
4. **Heading.** On the journeys with timing 3, what is left of the speed and heading next to the gap, $u_a$ and $u_b$, fades with $\theta = 120$ s and is gone at the other end:

$$\theta\,(1 - e^{-r/\theta})\,(1 - r/L)^2\,u_a, \qquad r = t - t_a$$

and the same, mirrored, from $t_b$.

There is no training. The settings were chosen on the design people. Changing five of them one at a time moved the error by less than 2%. One idea was dropped: letting each person's own visible points decide how far to trust the streets. It gained 0.2% and was not worth its complexity.

**What is new, and what is not.** Straight line against nearest point by the user's habits was studied by [Hoteit et al. (2014)](https://doi.org/10.1016/j.comnet.2014.02.011), a stop followed by a move inside a gap by [Hwang et al. (2018](https://doi.org/10.1080/13658816.2018.1423685), [2022)](https://doi.org/10.4081/gh.2022.1081), speeds at both ends by [Long (2015)](https://doi.org/10.1080/13658816.2015.1081909), fading velocity by [Johnson et al. (2008)](https://doi.org/10.1890/07-1032.1), and how long a gap a straight line can bridge by [McCool et al. (2022)](https://doi.org/10.1007/s11116-022-10328-2). The step added here is to treat these as competing hypotheses about way and timing and to answer with the minimiser of the expected distance error. A first search found no earlier use of it for this purpose. That is not a systematic review.

## The lab

- **The same code everywhere.** The benchmark script, the tests, the lab in the browser and the server all call one function. The first draw of the lab at 50, 80 and 95% gives the numbers of the built-in benchmark, digit for digit, and a test checks it.
- **In a web worker.** The shape measure compares every point with every other one, about a million pairs per method. While someone drags the slider, only the latest setup is calculated.
- **Every experiment has an address.** Trajectory, rate, pattern and draw are in the URL, and the seed made from them decides which points are hidden.
- **Saved results are the server's.** The browser sends the setup, never the numbers. The server hides the same points and calculates them itself.
- **Take it along.** A LaTeX table, a GeoJSON file with one line per method, a CSV file with every error, and the track as GPX. The GeoJSON file can be uploaded again.
- **Everything answers to a click.** Points that were left, points that were hidden, and the line of every method, each with its time and its error at that spot.
- **A map without a key.** MapLibre with open tiles from [OpenFreeMap](https://openfreemap.org). When the tiles do not arrive, the tracks are still drawn. Without WebGL there is a plan instead.

**Your own tracks.** GPX, GeoJSON, CSV or Excel. For a table, the site guesses what each column holds from its name and its content, in English and in Indonesian, and you can change it. It copes with commas or semicolons, decimal commas, days or months first, seconds since 1970, and several people in one file. The file is read in the browser and never sent. Unless you say otherwise, everything within 200 m of the first and the last point is removed before the rest is stored, because that is often somebody's home. Stays are found as [Hariharan and Toyama (2004)](https://doi.org/10.1007/978-3-540-30231-5_8) describe: at least ten minutes in which no two points are more than 150 m apart. On the ten simulated days this finds every stay of ten minutes and nothing that was not a stop.

## Phone records

Call detail records (CDR) know a phone only when somebody calls, writes or goes online. Mobile positioning data (MPD) also has what the phone tells the network by itself. Both know the tower and not the place. This page opens either as CSV or Excel, with the towers in the same file or in a second one.

**Nothing leaves the browser.** Such files are personal data of people who cannot be asked. The file is read and calculated in a web worker, there is no button to save it, and no request carries any of it.

1. **Jumps.** A phone at the edge of two cells changes tower without moving. A record at another tower between two at the same one, all within five minutes, is left out.
2. **Homes and work.** Home is the tower used on the most nights (22:00 to 6:00), on three at least. Work is the tower used on the most weekdays from 9:00 to 17:00, on three at least and more than 1 km from home. With fewer days, none is named. [Vanhoof et al. (2018)](https://doi.org/10.2478/jos-2018-0046) show how much such rules decide: other criteria move the home of up to about 40% of the users.
3. **Flows.** Trips between squares of 2, 5 or 10 km, from one stay of ten minutes or more to the next. Homes and flows of fewer than five people are held back, unless you choose otherwise.
4. **Hours without a record.** Six ways to fill them: the last tower, the nearest in time, the straight line, ACGI, the person's usual place at this hour, and *ACGI-2 with habits*.
5. **A test on your own file.** Half of all stretches of 1, 4 or 12 hours are hidden, habits are learned from the rest, and each way has to say which tower was used. So the ranking is the one of your file and not of this one.
6. **How few moments give somebody away.** The question of [de Montjoye et al. (2013)](https://doi.org/10.1038/srep01376), who found that four moments, by the hour and the cell, single out about 95% of 1.5 million people.

**ACGI-2 with habits is an experiment.** It takes the idea of ACGI-2 to gaps of hours. The hypotheses are the towers before and after the gap, a place on the way between them at 15 km/h from door to door, and the places this person usually is at that hour, on weekdays or at weekends. The answer is the weighted geometric median. Habits count more the longer the gap $L$ is, with weight $L / (L + 6\,\mathrm{h})$. The six hours and the speed are choices, not results. It was designed on the simulated files below and **has never been tried on real phone records**.

**The example files are simulated**: people, towers and records that do not exist, around Yogyakarta. What comes out of them shows that the code does what it should, and nothing about real people. The mean distance to the hidden tower:

| Stretches of four hours hidden | CDR, 180 people, 14 days | MPD, 60 people, 7 days |
|---|---|---|
| Last tower | 2,900 m | 2,306 m |
| Nearest in time | 2,664 m | 1,665 m |
| Straight line | 2,562 m | 1,758 m |
| ACGI | 2,664 m | 1,665 m |
| Usual place at this hour | 1,684 m | 1,277 m |
| ACGI-2 with habits | 1,638 m | 1,093 m |

Simulated people are creatures of habit, which flatters the last two rows. Between these two the experiment wins on average but not for most people: on the CDR file it is closer for 85 of 180. Measured against where the simulated people really were, at every hour and not only at records, the experiment is closer than the straight line on the CDR file (1,280 against 1,685 m) and not on the MPD file (726 against 709 m). Of 180 people, 131 get a home from their CDR, and 130 of those are within 1.5 km of the true one.

**Limits.** Files up to 60 MB and 500,000 rows. Old `.xls` files have to be saved again as `.xlsx`. A tower stands for its whole cell, so directions and sizes of cells are not used.

## Activities and landmarks

Everything on this page is worked out from positions and times. The mode and the home that the simulation knows are only used to say what was right.

1. **Stays.** At least ten minutes in which no two points are more than 150 m apart (Hariharan and Toyama, 2004).
2. **What for.** A stay belongs to the known place whose zone or surroundings it lies in: work or study, a station, recreation, a sight. If the day begins and ends there, and the place is residential or not known, it is called home.
3. **How.** A hidden Markov model over four features of the movement, every ten seconds: median speed, 90th percentile of speed, change of speed, straightness. The Viterbi algorithm finds the most likely sequence, and every switch has a cost.
4. **Rails.** A vehicle that stays within 25 m of a known rail line for at least 80% of its way is rail or tram. Any other is a car or motorcycle.

On the ten simulated days, 27 of 29 stays get the right place and 95% of the travelling time the right mode. That is easier than reality. The mistakes: a terrace beside ETH is taken for ETH, a viewpoint is not known, and parts of a trail run look like cycling.

**Landmarks.** People find their way by landmarks. [Raubal and Winter (2002)](https://doi.org/10.1007/3-540-45799-2_17) describe what makes one: how it looks, what it means, and where it stands in the network. Here a landmark gets the mean of three numbers between 0 and 1: how well known it is (its importance in OpenStreetMap's Nominatim), whether it stands at a turn, and how close the way passes. How it looks is not measured, because the map does not say.

**Gemini tells the way, and is checked.** It gets the plain sentences of the site, with names of places, sides, rounded distances and minutes, and says them the way a person would. It gets no coordinates and no time of day. Each sentence is then compared with its facts: the right place and no other, left and right as measured, no number, no direction and no way of travelling that was not given, and at a change the numbers after the place they start from. A sentence that fails is replaced by the plain one, and the page says so. What Gemini says about how a landmark looks comes from its own memory and is labelled as unchecked.

## Location privacy

**Planar Laplace noise** ([Andrés et al., 2013](https://doi.org/10.1145/2508859.2516735)). A position is moved in a uniformly random direction by

$$r = -\frac{1}{\varepsilon}\left(W_{-1}\!\left(\frac{p - 1}{e}\right) + 1\right), \qquad p \sim U(0, 1)$$

where $W_{-1}$ is the lower branch of the Lambert W function. Then, for any two places $d$ metres apart, any report is at most $e^{\varepsilon d}$ times as likely from one as from the other. The function is written here from its series and Halley's method, and agrees with 40-digit reference values from mpmath, also next to the branch point, where SciPy's version loses digits.

**Adaptive noise** uses ε/2 in residential quarters and 2ε at stations and campuses. In the chart it does better. But the amount of noise now depends on where someone really is, so the promise above no longer holds: a report far from everything gives away that they were in a quiet quarter. The page says so. [Chatzikokolakis et al. (2015)](https://doi.org/10.1515/popets-2015-0023) repair this by building the surroundings into the promise itself.

**One answer per place** draws the noise for a place once and sends the same moved position for the whole stay and every return. That takes away the average, and some of the use.

**The attacker** takes the reports of the first and last ten minutes of a day and looks at their geometric median. A home counts as found within 100 m. **Usefulness** is the mean of two shares: trips whose two ends still belong to the right known places, and travelling points that stay in the right square of 500 m. Both are choices of this project. A smarter attacker would find more, and another purpose would lose more or less.

## The space-time cube

The ground is the street map and height is the time of day, as Hägerstrand drew it in 1970. deck.gl draws the lines above MapLibre. The yellow plane cuts the day at one minute, and the lines can show the day so far, the last hour or all of it.

- **Together.** For every minute, everyone within 100, 250 or 500 m of somebody else belongs to one group, also through a third person. A meeting lasts as long as the group stays the same, and at least five minutes. All days are laid on top of each other by the time of day. In Zurich, two commuters share a campus for most of the day and a visitor joins them for half an hour.
- **Trips.** What lies between two stays of ten minutes or more, with the places and modes found under Activities. Trips between the same places by the same mode become one arc.
- **Without WebGL** the page shows a flat drawing of the same cube.

## The card behind every point

A click on a map, a plan, a cube or a table of hours opens a card, and all of them are made by one model, `Detail` in `src/lib/traces/detail.ts`. It has to say what it is, when, how far, and from which kind of data. A value on a card is always one from the data: a click between two points gets the closer one, never something in between. What was worked out and not measured is called so.

A place that was passed twice offers both times, and other people who came by. On the map of phone records, a tower that fewer than five people used says only that. The search is plain geometry in `src/lib/traces`, `src/lib/lab/pick.ts`, `src/lib/privacy/pick.ts` and `src/lib/phone/pick.ts`, without a map library, so the tests can click.

## What if

The simulator starts from what is observed, the shares of the modes today, and calculates only the change. Nothing in it was estimated here.

**Riders and cyclists.** With fare $f$, vehicle kilometres $q$ and their elasticities $e_f$ and $e_q$, a measure multiplies the odds of public transport, not its share:

$$k = \left(\frac{f_1}{f_0}\right)^{e_f}\left(\frac{q_1}{q_0}\right)^{e_q}, \qquad s' = \frac{k\,s}{1 - s + k\,s}$$

While few people ride, this is the published elasticity. Where a third of all trips are by tram, as in Zurich, it grows more slowly, and it can never pass 100%. A cycle lane does the same to the bicycle with $k$ = 1.11 to 1.48.

**Where they come from** is a survey's answer at one end and the city's own mode shares at the other. Some trips are new. A car-free zone takes away 10 to 20% of the motor trips, and these go to other modes, disappear, or drive somewhere else.

**CO2.** For $N$ trips a day of $d$ km, with $g_m$ grams for one person over one kilometre:

$$E = N d \left(\sum_{m \ne PT} s_m\, g_m + s^0_{PT}\, g_{PT}\, V\right), \qquad V = \max\!\left(\frac{q_1}{q_0},\ \frac{s_{PT}}{s^0_{PT}} \cdot \frac{\ell_0}{0.7}\right)$$

A bus makes its CO2 whether someone gets on or not. So public transport counts by its vehicles $V$ and not by its riders, and more vehicles are needed once 70% of the places are taken on average. $\ell_0$ is the share taken today. Trips that drive somewhere else are added.

**Doubt.** Nine numbers are not known exactly. Each of 2,000 draws picks a value for all of them, evenly between low and high. The page shows the mean, the middle 90%, and which of the nine moves the answer most.

**Which measure did it.** Measures overlap: a car that is gone cannot be left at home again. The waterfall gives each its mean effect over all six orders of adding them (the Shapley value), so the steps add up to the whole.

| Number | Value | From |
|---|---|---|
| Fare elasticity | −0.26 to −0.40 in the first year, −0.65 to −0.85 in the long run | [Paulley et al. (2006)](https://doi.org/10.1016/j.tranpol.2005.12.004), [Dunkerley et al. (2018)](https://www.rand.org/pubs/research_reports/RR2367.html) |
| Service elasticity | 0.38 to 0.55, 0.66 to 0.75 | Paulley et al., [Holmgren (2013)](https://doi.org/10.1007/s12544-013-0094-0) |
| Growth of cycling | 11 to 48% | [Kraus and Koch (2021)](https://doi.org/10.1073/pnas.2024399118), 106 European cities |
| What cyclists did before | | Dunkerley et al., [Bigazzi and Wong (2020)](https://doi.org/10.1016/j.trd.2020.102412) |
| Motor trips a zone ends | 10 to 20% | [Kuss and Nicholas (2022)](https://doi.org/10.1016/j.cstp.2022.02.001), Rome and Oslo |
| Modes in Zurich, 2021 | car 28.5%, public transport 33%, bicycle 9%, on foot 29.5% | City of Zurich, from the Swiss microcensus |
| Modes in Yogyakarta, 2020 | motorcycle 78.0%, car 20.9%, public transport 0.7%, bicycle 0.4% | [Risdiyanto et al. (2021)](https://e-journal.janabadra.ac.id/index.php/TS/article/download/1365/926), persons at four crossings, walkers not counted |
| CO2 in Zurich, life cycle | car 266 g, tram 24.5 to 42 g | mobitool 3.0, in the notes of the ZHAW |
| CO2 in Yogyakarta, fuel only | car 162 g, motorcycle 68 g, bus 130 to 148 g | [WRI Indonesia (2020)](https://wri-indonesia.org/sites/default/files/TN_Indonesia%20Zero%20Emissions%20Application%20(EMISI).pdf), with the persons per vehicle of Risdiyanto et al. |

All links and notes are in `src/lib/whatif/sources.ts` and on the page.

## The measures

- **Error:** great-circle distance between a hidden point and where a method put it. The tables show the mean over points on the move. Everyone is easy to place at a desk.
- **DTW:** dynamic time warping of the two lines, in metres per step. It compares shape and forgives being early or late.
- **Coverage:** share of the hidden points a method has an answer for.
- **TQI:** $50 \cdot 2^{-\mathrm{MAE}/50} + 30 \cdot 2^{-\mathrm{DTW}/25} + 20 \cdot \mathrm{coverage}$. A summary defined here, stored and not used for any conclusion.
- **Tests:** Wilcoxon signed-rank and Cliff's delta over gaps, with one value per gap. Points within a gap depend on each other, and testing them one by one would make almost anything significant. The code agrees with SciPy to twelve digits where the distribution is exact.

## What limits the results

- In the simulation, map matching and ACGI-2 know a network that contains every street the travellers used. Real maps have holes.
- Geolife was recorded by volunteers with GPS loggers, mostly while they were on their way. Passive phone data has more people who stay in one place. In a second version of the test, where a hole in the recording counts as a stay when it starts and ends at the same place, the order of the methods is the same.
- For the ways of travelling, the held-out test is the number to go by: cross-validation over the design people had given about 86%. A map of rails could not be tested on recorded tracks.
- The privacy results rest on five homes and on days that a simulator made. Real days are less regular, and an attacker with several days of data would do better.
- The simulator borrows effects, most of them from Europe, and applies them to two cities where nobody measured them. The study of cycle lanes is a natural experiment. The numbers for car-free zones only compare before and after. New traffic on the freed road is left out, and so is what building costs in CO2.
- The two cities of the simulator count differently, in who was counted and in what CO2 includes. Compare percentages with care and tonnes not at all.
- Landmarks come from the 29 places of the site. A way that passes none of them has little to tell.
- For Geolife, the streets were learned from the tracks of the design people and not taken from OpenStreetMap. Map matching with a full map could do better, and so could ACGI-2.
- The test copies the spacing of the points in the 2026 paper, not its data. That data is not public here.
- The network holds the streets of 19 routes, not whole cities. There are fewer ways to go wrong than in reality.
- Nothing under "Phone records" was tested on records of a real network. The page can test the ways of filling gaps on your file, but it cannot know where people really were.
- Five trajectories per city show how methods behave. They say nothing about a city.
- 60 runs with four tests each: at p < .05, a few differences appear by chance. No correction was made, and the counts above should be read with that in mind.

## The database

| Table | What it holds |
|---|---|
| `study_areas` | The two corridors, and later those of members |
| `spatial_pois` | Places with their OpenStreetMap id, a point, and for some the outline of a zone |
| `network_lines` | Streets, paths and rails |
| `trajectories` | Points as JSON, and what PostGIS works out from them |
| `benchmark_runs` | Results with the seed that says which points were hidden. They can be deleted, never edited |
| `privacy_experiments` | Settings of the privacy sandbox with the server's results |
| `ai_answers` | Texts of Gemini, kept for 90 days, in a schema that no signed-in role can read |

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
| Four methods, ACGI with slope and network | Five: ACGI as published, and ACGI-2 | The published method and its successor should not share a name |
| Upload any trajectory | Only within 60 km of the two corridors | Elsewhere the site knows no streets, and the comparison would not be fair to map matching |
| No phone records | CDR and MPD from CSV or Excel | They are what much of this research works with, and their gaps are longer than those of any GPS track |
| Upload the file | The file is read in the browser, both ends are cut off | A track says where someone lives |
| Statistics for each hidden point | One value for each gap with movement | Points within a gap depend on each other |
| Benchmark snapshots before the methods (phase 2) | The methods are already here | A result has to be calculated by something |
| Gemini 2.5 Flash | `gemini-3.5-flash-lite`, then `gemini-3.6-flash` | Google no longer offers 2.5 to new keys |
| Car as a class of its own | "Car or motorcycle" | The model was only taught "in a vehicle" |
| Landmarks by visual, structural and semantic salience | Structural and semantic, plus closeness | The map does not say how a building looks |
| Adaptive noise as the better version | Offered, with the promise it breaks | A guarantee that is lost has to be said |
| Charts with Recharts | SVG drawn by the site | A handful of small charts need no library |
| `@deck.gl/react` | deck.gl's own overlay for MapLibre | MapLibre keeps the map, and one component less has to match versions |
| "Causal" simulator | "What if", with borrowed effects | Nothing causal was measured here, and the page says which source is an experiment and which is not |
| One number for the CO2 saved | A mean with the middle 90%, and what decides it | The inputs are ranges |
| Protected e-bike corridor | A protected cycle lane, new trips from bicycle to e-bike | The studies measured cycling, and e-bikes only for what they replace |
| "ETH MIE Research Alignment Brief" | "Research brief" with related reading | It should not read like a page of the lab. Its own site names three areas: sustainable mobility, computational methods, mobility and energy. The third is not covered here |
| Scenarios in the database | In the address | They hold nothing but the setup, and the same setup always gives the same numbers |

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
| `GEMINI_API_KEY`, `GEMINI_MODEL` | no | Texts by Gemini. Without a key the site tells the way in its own words |
| `APP_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN` | no | A domain of your own, Google sign-in |

```bash
npm test            # against a throwaway database built from the real migrations
npm run dataset     # simulate and calculate everything again, example files included, about 15 seconds
python scripts/fixtures-xlsx.py   # the Excel file of the tests, written by openpyxl
python research/acgi2/evaluate.py "/path/to/Geolife Trajectories 1.3/Data"   # the test on recorded tracks
python research/modes/evaluate.py "/path/to/Geolife Trajectories 1.3/Data"   # the ways of travelling
```

## Data and credits

Streets, rails, places and zones: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, through [routing.openstreetmap.de](https://routing.openstreetmap.de), [Nominatim](https://nominatim.openstreetmap.org) and [Transitous](https://transitous.org). Tram times: [opentransportdata.swiss](https://opentransportdata.swiss). Heights: EU-DEM (Copernicus) and SRTM (NASA), through [Open Topo Data](https://www.opentopodata.org). Recorded tracks: [Geolife 1.3](https://www.microsoft.com/en-us/research/publication/geolife-gps-trajectory-dataset-user-guide/) (Microsoft Research Asia), used for the test and not included here. Map in the lab: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org), data from OpenStreetMap. The space-time cube follows Torsten Hägerstrand, "What about people in regional science?" (1970).

## Author

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app).
