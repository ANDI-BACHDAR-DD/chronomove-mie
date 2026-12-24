"""Runs the held-out test of ACGI-2 and writes results.json.

    python evaluate.py "/path/to/Geolife Trajectories 1.3/Data"

Needs numpy, scipy and gcc. About five minutes. Geolife is not part of this repository: https://www.microsoft.com/en-us/download/details.aspx?id=52367
"""
import glob
import json
import os
import random
import sys

import numpy as np
from scipy import stats

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import acgi2 as m  # noqa: E402

HOLE_S, PER_CLASS, PROBES, FAR_M = 300, 60, 20, 1e5
MU, SIGMA = np.log(59.0), np.sqrt(2 * np.log(2806 / 59.0))  # visible gaps: median 59 s, mean 2,806 s, Table I of the 2026 paper
CLASSES = ["up to 1 min", "1 to 5 min", "5 to 30 min", "30 min to 2 h", "over 2 h"]
METHODS = ["LAST_KNOWN", "NEAREST", "ACGI", "CPI", "LINEAR", "MAP_MATCH", "ACGI2_NO_STREETS", "ACGI2"]


def load(folder):
    rows = []
    for name in sorted(glob.glob(os.path.join(folder, "Trajectory", "*.plt"))):
        with open(name) as f:
            for line in f.read().split("\n")[6:]:
                p = line.split(",")
                if len(p) >= 7:
                    rows.append((float(p[4]), float(p[0]), float(p[1])))
    a = np.array(rows)
    a[:, 0] = np.round(a[:, 0] * 86400)
    a = a[(np.abs(a[:, 1]) <= 90) & (np.abs(a[:, 2]) <= 180) & ((a[:, 1] != 0) | (a[:, 2] != 0))]
    a = a[np.argsort(a[:, 0], kind="stable")]
    return a[np.r_[True, np.diff(a[:, 0]) > 0]]


def sparse(person, a, seed, stays):
    """A sparse copy of one record, and its gaps with what really happened in them. `stays`: a hole in the recording that starts and
    ends within 100 m and lasts up to 12 h counts as a stay. Otherwise gaps lie inside continuous recording only."""
    rng = np.random.default_rng([seed, person, int(stays)])
    t, xy = a[:, 0], a[:, 1:3]
    speed = m.haversine(xy[:-1], xy[1:]) / np.diff(t)
    glitch = np.r_[False, (speed[:-1] > 300) & (speed[1:] > 300), False]
    t, xy = t[~glitch], xy[~glitch]
    dt = np.diff(t)
    cut = dt > HOLE_S
    if stays:
        cut &= ~((m.haversine(xy[:-1], xy[1:]) < 100) & (dt <= 43200))
    part = np.r_[0, np.cumsum(cut)]
    visible = []
    for first, end in zip(np.r_[0, np.flatnonzero(cut) + 1], np.r_[np.flatnonzero(cut) + 1, len(t)]):
        i = first
        while i < end:
            visible.append(i)
            i = max(np.searchsorted(t, t[i] + max(1, rng.lognormal(MU, SIGMA))), i + 1)
    visible = np.array(visible)
    length = t[visible[1:]] - t[visible[:-1]]
    usable = (part[visible[1:]] == part[visible[:-1]]) & (np.diff(visible) > 1)
    kind = np.digitize(length, [60, 300, 1800, 7200])
    fixes = np.c_[t[visible], xy[visible]]
    gaps = []
    for c in range(5):
        chosen = np.flatnonzero(usable & (kind == c))
        if len(chosen) > PER_CLASS:
            chosen = np.sort(rng.choice(chosen, PER_CLASS, replace=False))
        for g in chosen:
            i, j = visible[g], visible[g + 1]
            want = t[i] + (np.arange(PROBES) + 0.5) / PROBES * (t[j] - t[i])
            q = np.clip(np.searchsorted(t, want), i + 1, j - 1)
            left = np.clip(q - 1, i + 1, j - 1)
            q = np.unique(np.where(np.abs(t[left] - want) < np.abs(t[q] - want), left, q))
            pt, px = t[q], xy[q]
            if stays:
                at = np.searchsorted(t, want, side="right") - 1
                inside = (t[np.minimum(at + 1, len(t) - 1)] - t[at] > HOLE_S) & (at >= i) & (at < j)
                pt, px = np.r_[pt, want[inside]], np.r_[px, xy[at[inside]]]
                order = np.argsort(pt, kind="stable")
                pt, px = pt[order], px[order]
            if m.haversine(xy[i], xy[j]) > FAR_M:
                continue
            gaps.append(dict(person=person, kind=c, a=fixes[g], b=fixes[g + 1], before=fixes[max(0, g - 6):g + 1], after=fixes[g + 1:g + 8], pt=pt, px=px))
    return gaps, length, fixes


def errors(gaps, tau, usual, streets):
    out = {k: np.empty(len(gaps)) for k in METHODS}
    ways = 0
    for i, g in enumerate(gaps):
        k = m.scale(g["a"][1])
        way = streets.way(g["a"][1:], g["b"][1:]) if m.haversine(g["a"][1:], g["b"][1:]) >= m.STREETS_M else None
        ways += way is not None
        truth, end = (g["px"] - g["a"][1:]) * k, (g["b"][1:] - g["a"][1:]) * k
        line = lambda part: part[:, None] * end
        guess = {
            "LAST_KNOWN": line(m.last_known(g)), "NEAREST": line(m.nearest(g)), "ACGI": line(m.acgi_2026(g, tau)),
            "CPI": line(m.cpi_2022(g, usual[g["person"]])), "LINEAR": line(m.share(g)),
            "MAP_MATCH": line(m.share(g)) if way is None else m.on_way(way, m.share(g) * way[1][-1]),
            "ACGI2_NO_STREETS": m.acgi2(g), "ACGI2": m.acgi2(g, way),
        }
        for name, p in guess.items():
            out[name][i] = np.hypot(*(p - truth).T).mean()
    return out, ways


def usual_speed(fixes):
    dt = np.diff(fixes[:, 0])
    s = m.haversine(fixes[:-1, 1:], fixes[1:, 1:]) / dt
    ok = (dt >= 5) & (dt <= 300) & (s >= 0.5) & (s <= 70)
    return float(np.median(s[ok])) if ok.sum() >= 5 else 1.4


def by_person(gaps, e):
    who = np.array([g["person"] for g in gaps])
    return np.array([e[who == p].mean() for p in np.unique(who)])


def compare(own, other):
    """Mean over people, a 95% interval from 10,000 resamples of people, and the signed-rank test."""
    pick = np.random.default_rng(7).integers(0, len(own), (10_000, len(own)))
    d = own - other
    low, high = np.quantile(100 * d[pick].mean(1) / other[pick].mean(1), [0.025, 0.975])
    return dict(metres=d.mean(), percent=100 * d.mean() / other.mean(), low=low, high=high, p=float(stats.wilcoxon(own, other).pvalue), closer=int((d < 0).sum()), further=int((d > 0).sum()))


def holm(tests):
    order = sorted(tests, key=lambda k: tests[k]["p"])
    worst = 0
    for rank, k in enumerate(order):
        worst = max(worst, min(1, tests[k]["p"] * (len(order) - rank)))
        tests[k]["pHolm"] = worst
    return tests


def leave_out(fixes, tau, usual, streets):
    """The protocol of the 2026 paper: a fifth of each person's inner fixes is hidden, seed 42, with the direct neighbours as ends."""
    rng = random.Random(42)
    gaps = []
    for person, v in fixes.items():
        if len(v) < 3:
            continue
        for j in sorted(rng.sample(range(1, len(v) - 1), max(1, round(0.2 * (len(v) - 2))))):
            if m.haversine(v[j - 1, 1:], v[j + 1, 1:]) <= FAR_M:
                gaps.append(dict(person=person, a=v[j - 1], b=v[j + 1], before=v[max(0, j - 7):j], after=v[j + 1:j + 8], pt=v[j:j + 1, 0], px=v[j:j + 1, 1:]))
    e, _ = errors(gaps, tau, usual, streets)
    long = np.array([g["b"][0] - g["a"][0] > tau for g in gaps])
    # Straight line and ACGI agree on short gaps, so their difference over all points is the share of long gaps times the difference there.
    assert abs((e["LINEAR"] - e["ACGI"]).mean() - long.mean() * (e["LINEAR"] - e["ACGI"])[long].mean()) < 1e-6
    return dict(points=len(gaps), tau=tau, longShare=long.mean(), mae={k: e[k].mean() for k in METHODS}, median={k: np.median(e[k]) for k in METHODS})


def main(root):
    people = sorted(int(p) for p in os.listdir(root) if p.isdigit())
    record = {p: load(os.path.join(root, f"{p:03d}")) for p in people}
    design, held = [p for p in people if p % 2 == 0], [p for p in people if p % 2 == 1]
    streets = m.Streets([record[p] for p in design])
    result = dict(data="Geolife 1.3", people=len(held), designPeople=len(design), classes=CLASSES, sets={}, repeats=[])
    for name, stays in (("recorded", False), ("withStays", True)):
        made = {p: sparse(p, record[p], 1, stays) for p in held}
        gaps = [g for p in held for g in made[p][0]]
        tau = float(np.median(np.concatenate([made[p][1] for p in held])))
        fixes = {p: made[p][2] for p in held}
        usual = {p: usual_speed(v) for p, v in fixes.items()}
        e, ways = errors(gaps, tau, usual, streets)
        kind = np.array([g["kind"] for g in gaps])
        own = {k: by_person(gaps, e[k]) for k in METHODS}
        result["sets"][name] = dict(
            gaps=len(gaps), onStreets=ways, tau=tau, gapsByClass=np.bincount(kind, minlength=5).tolist(),
            byClass={k: [e[k][kind == c].mean() for c in range(5)] for k in METHODS}, byPerson={k: own[k].mean() for k in METHODS},
            tests=holm({k: compare(own["ACGI2"], own[k]) for k in METHODS if not k.startswith("ACGI2")}),
        )
        if stays:
            result["leaveOut"] = leave_out(fixes, tau, usual, streets)
        print(name, {k: round(v, 1) for k, v in result["sets"][name]["byPerson"].items()}, flush=True)
    for seed in (2, 3, 4):
        made = {p: sparse(p, record[p], seed, False) for p in held}
        gaps = [g for p in held for g in made[p][0]]
        e, _ = errors(gaps, float(np.median(np.concatenate([made[p][1] for p in held]))), {p: 1.4 for p in held}, streets)
        result["repeats"].append(dict(seed=seed, gaps=len(gaps), byPerson={k: by_person(gaps, e[k]).mean() for k in ("LINEAR", "MAP_MATCH", "ACGI2")}))
        print("seed", seed, result["repeats"][-1], flush=True)
    tidy = json.loads(json.dumps(result, default=float), parse_float=lambda s: float(f"{float(s):.5g}"))
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json"), "w") as f:
        json.dump(tidy, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1])
