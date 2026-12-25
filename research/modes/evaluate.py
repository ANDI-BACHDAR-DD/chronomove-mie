"""Learns the counts from the design people, tries them on the test people, and writes model.json and results.json.

    python evaluate.py "/path/to/Geolife Trajectories 1.3/Data"

Needs numpy and scipy. About four minutes. Geolife is not part of this repository.
"""
import json
import os
import sys

import numpy as np
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import data  # noqa: E402
import modes as m  # noqa: E402

NEAR, WIDE, WEIGHT, SWITCH = 6, 12, 0.1, 8.0
LEAST = 60  # ticks: ten minutes


def confusion(truth, guess):
    keep = truth >= 0
    return np.bincount(3 * truth[keep] + guess[keep], minlength=9).reshape(3, 3)


def recalls(c):
    """One row per person, not a number where they have less than ten minutes of a mode."""
    total = c.sum(2)
    diagonal = np.diagonal(c, axis1=1, axis2=2)
    return np.where(total >= LEAST, diagonal / np.maximum(total, 1), np.nan)


def main(root, people=None):
    people = people or data.load(root)
    design = [i for i in people if i % 2 == 0 and people[i]]
    test = [i for i in people if i % 2 and people[i]]
    seen = {i: [(m.measure(xy, NEAR, WIDE), y) for _, xy, y in people[i]] for i in design + test}
    table = m.learn([(np.concatenate([x for x, _ in seen[i]]), np.concatenate([y for _, y in seen[i]])) for i in design])

    def score(ids, guess):
        return np.array([sum(confusion(y, guess(x)) for x, y in seen[i]) for i in ids])

    def thresholds(low, high):
        return lambda x: np.digitize(x[:, 0], [low, high])

    grid = [(low, high) for low in np.arange(1.2, 3.6, 0.2) for high in np.arange(3, 8.1, 0.5) if high > low]
    low, high = max(grid, key=lambda g: np.nanmean(recalls(score(design, thresholds(*g))), 0).mean())
    methods = {
        "MODEL": lambda x: m.decode(m.evidence(x, table), WEIGHT, SWITCH),
        "NO_MEMORY": lambda x: m.evidence(x, table).argmax(1),
        "THRESHOLDS": thresholds(low, high),
    }
    rng = np.random.default_rng(1)
    draws = rng.integers(0, len(test), (2000, len(test)))
    out, person = {}, {}
    for name, guess in methods.items():
        c = score(test, guess)
        r = recalls(c)
        boot = np.array([np.nanmean(r[d], 0) for d in draws])
        interval = lambda v: [round(float(q), 4) for q in np.nanpercentile(v, [2.5, 97.5])]
        person[name] = np.nanmean(r, 1)
        out[name] = {
            "recall": {k: {"mean": round(float(np.nanmean(r[:, j])), 4), "ci": interval(boot[:, j]), "people": int((~np.isnan(r[:, j])).sum())} for j, k in enumerate(m.MODES)},
            "mean": round(float(np.nanmean(r, 0).mean()), 4), "ci": interval(boot.mean(1)),
            "hours": (c.sum(0) / 360).round(2).tolist(),
        }
    raw = []
    for name in ("NO_MEMORY", "THRESHOLDS"):
        d = person["MODEL"] - person[name]
        d = d[~np.isnan(d)]
        raw.append((name, float(stats.wilcoxon(d).pvalue), int((d > 0).sum()), int((d < 0).sum())))
    order = sorted(raw, key=lambda x: x[1])
    holm, last = {}, 0
    for k, (name, p, _, _) in enumerate(order):
        last = max(last, min(1, p * (len(order) - k)))
        holm[name] = last
    results = {
        "designPeople": len(design), "people": len(test), "thresholds": [round(float(low), 2), round(float(high), 2)], "methods": out,
        "tests": {name: {"p": p, "holm": holm[name], "better": b, "worse": w} for name, p, b, w in raw},
    }
    model = {"step": m.STEP, "hole": m.HOLE, "near": NEAR, "wide": WIDE, "weight": WEIGHT, "switch": SWITCH, "modes": m.MODES,
             "edges": {f: [None if np.isinf(e) else round(float(e), 6) for e in m.EDGES[f]] for f in m.FEATURES},
             "logs": {f: np.round(table[k], 4).tolist() for k, f in enumerate(m.FEATURES)}}
    return results, model


if __name__ == "__main__":
    results, model = main(sys.argv[1])
    for name, content in (("results", results), ("model", model)):
        with open(os.path.join(HERE, f"{name}.json"), "w") as f:
            json.dump(content, f, indent=None if name == "model" else 1)
            f.write("\n")
    print(json.dumps(results, indent=1))
