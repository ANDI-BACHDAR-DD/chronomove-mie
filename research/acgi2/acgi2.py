"""ACGI-2 and the methods it is compared with, for one gap at a time. The app runs the same method in src/lib/lab/reconstruct.ts."""
import ctypes
import os
import subprocess

import numpy as np
from scipy.spatial import cKDTree

EARTH_M = 6371008.8
DEGREE_M = 111194.9
STILL_MS, WINDOW_S, SPAN_S, FAST_MS, MEMORY_S = 0.5, 600, 10, 60, 120
STREETS_M, SNAP_M, DETOUR, CELL_M = 100, 60, 2.5, 25.0


def haversine(a, b):
    """Metres between (lat, lng) pairs."""
    a, b = np.radians(a), np.radians(b)
    d = b - a
    h = np.sin(d[..., 0] / 2) ** 2 + np.cos(a[..., 0]) * np.cos(b[..., 0]) * np.sin(d[..., 1] / 2) ** 2
    return 2 * EARTH_M * np.arcsin(np.sqrt(np.minimum(1, h)))


def scale(lat):
    return np.array([1.0, np.cos(np.radians(lat))]) * DEGREE_M


# --- the gap: a and b are (t, lat, lng), before and after the visible fixes on both sides, pt the hidden times, px the truth ---

def share(g):
    return (g["pt"] - g["a"][0]) / (g["b"][0] - g["a"][0])


def velocity(fixes, before, seconds):
    """Velocity next to the gap (m/s, north and east) over at least SPAN_S. None when the fixes are too old or not believable."""
    fixes = fixes[::-1] if before else fixes
    oldest = min(WINDOW_S, max(60, 4 * seconds))
    for q in fixes[1:]:
        dt = abs(q[0] - fixes[0][0])
        if dt > oldest:
            return None
        if dt >= SPAN_S:
            v = (q[1:] - fixes[0][1:]) * scale(fixes[0][1]) / (q[0] - fixes[0][0])
            return None if np.hypot(*v) > FAST_MS else v
    return None


def pace(x, seconds, metres, v1, v2):
    """Share of the way done after x seconds, and the speeds along it at both ends."""
    mean = metres / seconds
    even = (x / seconds, mean, mean)
    if metres <= 0 or v1 is None or v2 is None:
        return even
    moved, moves = v1 >= STILL_MS, v2 >= STILL_MS
    if moved and not moves and v1 > mean:
        return np.minimum(x * v1 / metres, 1), v1, 0.0
    if moves and not moved and v2 > mean:
        return np.maximum(1 - (seconds - x) * v2 / metres, 0), 0.0, v2
    if moved and moves and (v1 - mean) * (v2 - mean) < 0:
        change = (metres - v2 * seconds) / (v1 - v2)
        return np.where(x < change, x * v1 / metres, (metres - (seconds - x) * v2) / metres), v1, v2
    return even


def geometric_median(places, steps=30):
    """The place with the least sum of distances to the candidates, for every hidden time."""
    y = places.mean(0)
    for _ in range(steps):
        w = 1 / np.maximum(np.hypot(places[..., 0] - y[..., 0], places[..., 1] - y[..., 1]), 1.0)
        y = np.einsum("ci,cij->ij", w / w.sum(0), places)
    return y


def acgi2(g, way=None):
    """Metres north and east of a. `way` is (points, distance from the start) in the same plane, or None without streets."""
    k = scale(g["a"][1])
    seconds, x = g["b"][0] - g["a"][0], g["pt"] - g["a"][0]
    end = (g["b"][1:] - g["a"][1:]) * k
    straight = float(np.hypot(*end))
    ahead = end / straight if straight > 0 else end * 0
    va, vb = velocity(g["before"], True, seconds), velocity(g["after"], False, seconds)
    v1, v2 = (None if v is None else float(np.hypot(*v)) for v in (va, vb))
    fade = lambda s: (MEMORY_S * (1 - np.exp(-s / MEMORY_S)) * (1 - s / seconds) ** 2)[:, None]

    def bend(out, start, stop, leave, arrive):
        if va is not None:
            out = out + fade(x) * (va - start * leave)
        if vb is not None:
            out = out - fade(seconds - x) * (vb - stop * arrive)
        return out

    done, start, stop = pace(x, seconds, straight, v1, v2)
    journeys = [(x / seconds)[:, None] * end, bend(done[:, None] * end, start, stop, ahead, ahead)]
    if way is not None:
        line, along = way
        metres = along[-1]
        done, start, stop = pace(x, seconds, metres, v1, v2)

        def heading(p, q):
            n = np.hypot(*(q - p))
            return (q - p) / n if n > 0 else ahead

        leave = heading(line[0], line[min(np.searchsorted(along, 30), len(line) - 1)])
        arrive = heading(line[max(0, np.searchsorted(along, metres - 30) - 1)], line[-1])
        journeys += [on_way(way, x / seconds * metres), bend(on_way(way, done * metres), start, stop, leave, arrive)]
    return geometric_median(np.array(journeys))


def on_way(way, metres):
    return np.c_[np.interp(metres, way[1], way[0][:, 0]), np.interp(metres, way[1], way[0][:, 1])]


# --- the methods it is compared with, as shares of the straight line ---

def nearest(g):
    return (share(g) > 0.5).astype(float)


def last_known(g):
    return np.zeros(len(g["pt"]))


def acgi_2026(g, tau):
    """ACGI as published (ICITEE 2026): straight line up to the median gap, nearest point beyond it."""
    return share(g) if g["b"][0] - g["a"][0] <= tau else nearest(g)


def beside(fixes, before):
    if len(fixes) < 2:
        return None
    p, q = (fixes[-2], fixes[-1]) if before else (fixes[0], fixes[1])
    dt = q[0] - p[0]
    return None if dt > WINDOW_S else float(haversine(p[1:], q[1:])) / dt


def cpi_2022(g, usual):
    """Conditional path interpolation, after Hwang et al. (2022): below 100 m and 1 m/s a stop, above 1 m/s a move, otherwise a stop
    and then a move. The paper gives no formula for the start of the move. Here it is the latest one possible at the speed seen after
    the gap, or at the person's usual speed when they stand there."""
    metres, seconds = float(haversine(g["a"][1:], g["b"][1:])), g["b"][0] - g["a"][0]
    mean = metres / seconds
    if seconds < 90 or mean >= 1:
        return share(g)
    if metres < 100:
        return last_known(g)
    after = beside(g["after"], False)
    speed = max(after if after is not None and after >= 1 else usual, mean)
    return np.clip(1 - (g["b"][0] - g["pt"]) * speed / metres, 0, 1)


class Streets:
    """A street network learned from tracks: cells of 25 m, joined where someone went from one to the next within 10 s."""

    def __init__(self, tracks, box=(39.4, 40.6, 115.7, 117.1)):
        self.k = scale(39.95)
        steps = []
        for a in tracks:
            xy = a[:, 1:3]
            inside = (xy[:, 0] > box[0]) & (xy[:, 0] < box[1]) & (xy[:, 1] > box[2]) & (xy[:, 1] < box[3])
            X, dt = xy * self.k, np.diff(a[:, 0])
            d = np.hypot(*np.diff(X, axis=0).T)
            ok = inside[1:] & inside[:-1] & (dt <= 10) & (d <= 300) & (d / dt <= 45)
            if not ok.any():
                continue
            A, B = X[:-1][ok], X[1:][ok]
            n = np.maximum(1, np.ceil(d[ok] / (CELL_M / 2))).astype(int)
            which = np.repeat(np.arange(len(A)), n + 1)
            part = np.concatenate([np.arange(q + 1) / q for q in n])
            cell = np.floor((A[which] + part[:, None] * (B - A)[which]) / CELL_M).astype(np.int64)
            key = cell[:, 0] * (1 << 32) + cell[:, 1]
            same = which[1:] == which[:-1]
            p, q = key[:-1][same], key[1:][same]
            steps.append(np.unique(np.c_[np.minimum(p, q)[p != q], np.maximum(p, q)[p != q]], axis=0))
        edges, people = np.unique(np.concatenate(steps), axis=0, return_counts=True)
        ids, at = np.unique(edges, return_inverse=True)
        at = at.reshape(-1, 2)
        self.cells = np.c_[ids >> 32, ids & 0xFFFFFFFF].astype(float) * CELL_M + CELL_M / 2
        d = np.hypot(*(self.cells[at[:, 0]] - self.cells[at[:, 1]]).T)
        a, b = np.r_[at[:, 0], at[:, 1]], np.r_[at[:, 1], at[:, 0]]
        order = np.argsort(a, kind="stable")
        self.to = b[order].astype(np.int32)
        # A step that few people took counts as longer, up to three times.
        self.cost = (np.r_[d, d][order].astype(np.float32) * (1 + 2 / np.r_[people, people][order])).astype(np.float32)
        self.first = np.r_[0, np.cumsum(np.bincount(a, minlength=len(ids)))].astype(np.int32)
        self.tree = cKDTree(self.cells)
        self.lib = library()
        self.lib.init(len(ids))
        self.buffer = np.zeros(200_000, np.int32)

    def way(self, a, b):
        """The way from a to b as (points in metres north and east of a, distance from the start), or None."""
        A, B = a * self.k, b * self.k
        (da, db), (i, j) = self.tree.query([A, B])
        if da > SNAP_M or db > SNAP_M:
            return None
        limit = (np.hypot(*(B - A)) * DETOUR + 100) * 3
        n = self.lib.route(self.first, self.to, self.cost, int(i), int(j), float(limit), self.buffer, len(self.buffer))
        if n == 0:
            return None
        P = self.cells[self.buffer[:n][::-1]]
        if n > 4:  # a running mean over five cells takes the stairs out of the grid
            P = np.c_[tuple(np.convolve(np.r_[P[0, c], P[0, c], P[:, c], P[-1, c], P[-1, c]], np.ones(5) / 5, "valid") for c in (0, 1))]
        P = np.r_[A[None], P[1:-1], B[None]]
        along = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        return (P / self.k - a) * scale(a[0]), along


def library():
    here = os.path.dirname(os.path.abspath(__file__))
    built = os.path.join(here, "route.so")
    if not os.path.exists(built):
        subprocess.run(["gcc", "-O3", "-shared", "-fPIC", "-o", built, os.path.join(here, "route.c")], check=True)
    lib = ctypes.CDLL(built)
    ints, floats = np.ctypeslib.ndpointer(np.int32), np.ctypeslib.ndpointer(np.float32)
    lib.route.argtypes = [ints, ints, floats, ctypes.c_int, ctypes.c_int, ctypes.c_float, ints, ctypes.c_int]
    return lib
