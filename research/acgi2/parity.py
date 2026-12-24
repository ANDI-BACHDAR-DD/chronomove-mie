"""Writes test/fixtures/acgi2.json: made-up gaps, and where the Python code puts the hidden points. The TypeScript code has to agree."""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import acgi2 as m  # noqa: E402

HOME = np.array([-7.77, 110.377])
rng = np.random.default_rng(3)
cases = []
for i in range(40):
    k = m.scale(HOME[0])
    seconds = float(np.exp(rng.uniform(np.log(20), np.log(7200))))
    # Three straight pieces of more than 60 m, so the first and last 30 m have one heading.
    street = np.r_[[[0, 0]], np.cumsum([(lambda a, d: (d * np.sin(a), d * np.cos(a)))(rng.uniform(0, 2 * np.pi), rng.uniform(60, 900)) for _ in range(3)], axis=0)]
    speeds = rng.choice([0, 0.2, 1.3, 5, 14], 2)
    angle = rng.uniform(0, 2 * np.pi, 2)
    side = [s * np.array([np.sin(a), np.cos(a)]) for s, a in zip(speeds, angle)]
    dt = rng.uniform(5, 300, (2, 2)).cumsum(1)
    before = [np.r_[-dt[0, j], street[0] - side[0] * dt[0, j]] for j in (1, 0)]
    after = [np.r_[seconds + dt[1, j], street[-1] + side[1] * dt[1, j]] for j in (0, 1)]
    fixes = np.array(before + [np.r_[0, street[0]], np.r_[seconds, street[-1]]] + after)
    fixes[:, 1:] = np.round(HOME + fixes[:, 1:] / k, 7)
    line = np.round(HOME + street / k, 7)
    line[0], line[-1] = fixes[2, 1:], fixes[3, 1:]
    hidden = np.sort(rng.uniform(0, seconds, 6)).round(2)
    g = dict(a=fixes[2], b=fixes[3], before=fixes[:3], after=fixes[3:], pt=hidden)
    metres = (line - g["a"][1:]) * m.scale(g["a"][1])
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(metres, axis=0).T))]
    straight = np.hypot(*metres[-1])
    streets = i % 4 != 0
    way = (metres, along) if streets and straight >= m.STREETS_M and along[-1] <= straight * m.DETOUR + 100 else None
    expected = g["a"][1:] + m.acgi2(g, way) / m.scale(g["a"][1])
    swap = lambda a: np.round(a[:, ::-1], 7).tolist()
    cases.append(dict(seen=[[round(f[0], 3), f[2], f[1]] for f in fixes], streets=swap(line) if streets else [], hidden=hidden.tolist(), expected=swap(expected)))
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../test/fixtures/acgi2.json"), "w") as f:
    json.dump(cases, f, separators=(",", ":"))
print(len(cases), "cases,", sum(bool(c["streets"]) for c in cases), "with streets")
