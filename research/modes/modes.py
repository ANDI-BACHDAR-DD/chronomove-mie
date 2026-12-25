"""How people travelled, from positions and times alone: a hidden Markov model with three states.

Every ten seconds, four things are measured in the minute or so around it. How often each value occurs on foot, on a bicycle and
in a vehicle was counted on labelled tracks (`learn`). `decode` finds the sequence of modes that explains a whole track best.
src/lib/semantics/modes.ts does the same in TypeScript and reads the same counts (model.json).
"""
import numpy as np

MODES = ["WALK", "BIKE", "MOTOR"]
STEP, HOLE = 10, 60  # seconds between ticks, and the longest pause that is bridged
EDGES = {
    "speed": np.r_[0, np.geomspace(0.25, 32, 22), np.inf],       # median speed in the window, m/s
    "top": np.r_[0, np.geomspace(0.5, 45, 20), np.inf],          # 90th percentile of speed in the wide window, m/s
    "change": np.r_[0, np.geomspace(0.01, 1.5, 14), np.inf],     # mean absolute change of speed, m/s²
    "straight": np.r_[np.linspace(0, 1, 11)[:-1], np.inf],       # way as the crow flies over way travelled
}
FEATURES = list(EDGES)


def haversine(a, b):
    a, b = np.radians(a), np.radians(b)
    h = np.sin((b[..., 0] - a[..., 0]) / 2) ** 2 + np.cos(a[..., 0]) * np.cos(b[..., 0]) * np.sin((b[..., 1] - a[..., 1]) / 2) ** 2
    return 2 * 6371008.8 * np.arcsin(np.sqrt(np.minimum(1, h)))


def ticks(t, xy):
    """Positions every ten seconds, on the straight line between the points on both sides. One piece for each stretch without a long pause."""
    pieces = []
    for part in np.split(np.arange(len(t)), np.flatnonzero(np.diff(t) > HOLE) + 1):
        if t[part[-1]] - t[part[0]] < 6 * STEP:
            continue
        g = np.arange(t[part[0]], t[part[-1]] + 0.5, STEP)
        pieces.append((g, np.c_[np.interp(g, t[part], xy[part, 0]), np.interp(g, t[part], xy[part, 1])]))
    return pieces


def windows(x, before, after):
    """Every value with its neighbours, one row each. What lies beyond the ends is not a number."""
    padded = np.r_[np.full(before, np.nan), x, np.full(after, np.nan)]
    return np.lib.stride_tricks.sliding_window_view(padded, before + after + 1)


def quantile(rows, share):
    """Of the numbers in each row, between the two closest ones, as numpy.percentile does. Zero where there is none."""
    s = np.sort(rows, 1)  # nan sorts last
    n = np.count_nonzero(~np.isnan(rows), 1)
    at = share * np.maximum(n - 1, 0)
    lo = np.floor(at).astype(int)
    r = np.arange(len(s))
    low, high = s[r, lo], s[r, np.minimum(lo + 1, np.maximum(n - 1, 0))]
    return np.where(n > 0, np.nan_to_num(low + (at - lo) * (high - low)), 0)


def measure(xy, near, wide):
    """The four features at every tick. `near` and `wide` are half-widths of the windows, in ticks. Windows are cut at the ends."""
    n = len(xy)
    step = haversine(xy[:-1], xy[1:])
    v = step / STEP
    a = np.abs(np.diff(v)) / STEP
    lo, hi = np.maximum(0, np.arange(n) - near), np.minimum(n - 1, np.arange(n) + near)
    # Step k lies between ticks k and k + 1, so a window from tick lo to tick hi holds the steps lo to hi - 1.
    steps = windows(np.r_[v, np.nan], near, near - 1)
    broad = windows(np.r_[v, np.nan], wide, wide - 1)
    sums = np.r_[0, np.cumsum(step)]
    jumps = np.r_[0, np.cumsum(a)]
    way = sums[hi] - sums[lo]
    count = np.maximum(0, hi - lo - 1)
    change = np.where(count > 0, (jumps[np.maximum(lo, hi - 1)] - jumps[lo]) / np.maximum(1, count), 0)
    straight = np.where(way > 5, np.minimum(1, haversine(xy[lo], xy[hi]) / np.maximum(way, 1e-9)), 0)
    return np.c_[quantile(steps, 0.5), quantile(broad, 0.9), change, straight]


def bins(x):
    return np.stack([np.clip(np.searchsorted(EDGES[f], x[:, k], side="right") - 1, 0, len(EDGES[f]) - 2) for k, f in enumerate(FEATURES)], 1)


def learn(people):
    """log P(feature | mode). `people`: one list per person of (features, mode) arrays. Every person counts at most as much as two hours of
    each mode, or a few people with years of records would decide what cycling looks like."""
    table = [np.zeros((3, len(EDGES[f]) - 1)) for f in FEATURES]
    for x, y in people:
        b = bins(x)
        for m in range(3):
            own = b[y == m]
            if len(own) == 0:
                continue
            weight = min(1, 720 / len(own))
            for k in range(4):
                table[k][m] += weight * np.bincount(own[:, k], minlength=table[k].shape[1])
    out = []
    for c in table:
        c = c + 0.25 * np.c_[c[:, 1:], c[:, -1]] + 0.25 * np.c_[c[:, 0], c[:, :-1]] + 1.0
        out.append(np.log(c / c.sum(1, keepdims=True)))
    return out


def evidence(x, table, use=(0, 1, 2, 3)):
    b = bins(x)
    return sum(table[k][:, b[:, k]] for k in use).T


def decode(e, weight, switch):
    """Viterbi. `weight` below one, because neighbouring windows overlap and are not independent. `switch` is what a change of mode costs.
    Someone who changes between a bicycle and a vehicle walks in between, so that costs twice."""
    n = len(e)
    cost = np.array([[0, switch, switch], [switch, 0, 2 * switch], [switch, 2 * switch, 0]])
    score, back = weight * e[0], np.zeros((n, 3), int)
    for i in range(1, n):
        total = score[:, None] - cost
        back[i] = total.argmax(0)
        score = total.max(0) + weight * e[i]
    path = np.empty(n, int)
    path[-1] = score.argmax()
    for i in range(n - 1, 0, -1):
        path[i - 1] = back[i, path[i]]
    return path
