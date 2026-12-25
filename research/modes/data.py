"""Labelled tracks of Geolife, read once and kept as ticks."""
import glob
import os
import pickle
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import modes as m  # noqa: E402

LABEL = {"walk": 0, "bike": 1, "bus": 2, "car": 2, "taxi": 2, "subway": 2, "train": 2, "motorcycle": 2}
EPOCH = np.datetime64("1899-12-30T00:00:00")


def seconds(day, clock):
    return (np.datetime64(f"{day.replace('/', '-')}T{clock}") - EPOCH).astype("timedelta64[s]").astype(float)


def person(folder):
    rows = []
    for name in sorted(glob.glob(os.path.join(folder, "Trajectory", "*.plt"))):
        with open(name) as f:
            for line in f.read().split("\n")[6:]:
                p = line.split(",")
                if len(p) >= 7:
                    rows.append((float(p[4]) * 86400, float(p[0]), float(p[1])))
    a = np.array(rows)
    a[:, 0] = np.round(a[:, 0])
    a = a[(np.abs(a[:, 1]) <= 90) & (np.abs(a[:, 2]) <= 180)]
    a = a[np.argsort(a[:, 0], kind="stable")]
    a = a[np.r_[True, np.diff(a[:, 0]) > 0]]
    labels = []
    with open(os.path.join(folder, "labels.txt")) as f:
        for line in f.read().splitlines()[1:]:
            start, end, mode = line.strip().split("\t")
            labels.append((seconds(*start.split()), seconds(*end.split()), LABEL.get(mode, -1)))
    pieces = []
    for t, xy in m.ticks(a[:, 0], a[:, 1:3]):
        y = np.full(len(t), -1)
        clash = np.zeros(len(t), bool)
        for s, e, mode in labels:
            i, j = np.searchsorted(t, [s, e])
            clash[i:j] |= (y[i:j] >= 0) & (y[i:j] != mode) if mode >= 0 else True
            y[i:j] = mode
        y[clash] = -1  # two labels that contradict each other, or a mode that is none of the three
        if (y >= 0).any():
            pieces.append((t, xy, y))
    return pieces


def load(root):
    out = {}
    for folder in sorted(glob.glob(os.path.join(root, "*"))):
        if os.path.exists(os.path.join(folder, "labels.txt")):
            out[int(os.path.basename(folder))] = person(folder)
    return out


if __name__ == "__main__":
    with open(sys.argv[2], "wb") as f:
        pickle.dump(load(sys.argv[1]), f)
