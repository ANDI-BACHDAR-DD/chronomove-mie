"""Writes test/fixtures/modes.json: made-up tracks, their features and the modes that the Python code finds. The TypeScript code has to agree."""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import modes as m  # noqa: E402

with open(os.path.join(HERE, "model.json")) as f:
    model = json.load(f)
table = [np.array(model["logs"][name]) for name in m.FEATURES]
rng = np.random.default_rng(7)
cases = []
for i in range(12):
    speeds = np.concatenate([np.full(rng.integers(8, 60), s) for s in rng.choice([0, 1.3, 2.8, 4.5, 11, 16], rng.integers(1, 6))])
    speeds = np.maximum(0, speeds + rng.normal(0, 0.25 + speeds * 0.15))
    heading = np.cumsum(rng.normal(0, 0.2, len(speeds)))
    seconds = rng.integers(4, 16, len(speeds)) + (rng.random(len(speeds)) < 0.03) * 90
    east, north = np.cumsum(speeds * seconds * np.sin(heading)), np.cumsum(speeds * seconds * np.cos(heading))
    t = np.r_[0, np.cumsum(seconds)].astype(float)
    xy = np.round(np.c_[47.37 + np.r_[0, north] / 111195, 8.54 + np.r_[0, east] / (111195 * np.cos(np.radians(47.37)))], 7)
    pieces = []
    for g, p in m.ticks(t, xy):
        x = m.measure(p, model["near"], model["wide"])
        path = m.decode(m.evidence(x, table), model["weight"], model["switch"])
        pieces.append(dict(first=g[0], n=len(g), features=np.round(x[:: max(1, len(x) // 6)], 9).tolist(), path="".join("WBM"[k] for k in path)))
    cases.append(dict(t=t.tolist(), at=xy[:, ::-1].tolist(), pieces=pieces))
with open(os.path.join(HERE, "../../test/fixtures/modes.json"), "w") as f:
    json.dump(cases, f, separators=(",", ":"))
print([p["path"].count("W") for c in cases for p in c["pieces"]])
