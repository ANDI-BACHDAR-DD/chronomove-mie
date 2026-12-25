"""Reference values for test/lab.test.ts, from SciPy, mpmath and a second, independent implementation of each measure.
Run: python3 scripts/reference.py > test/fixtures/reference.json"""
import json, math, random
from mpmath import lambertw, mp
from scipy.stats import wilcoxon, norm

from scipy.stats import rankdata

def rank_biserial(diffs):
    ranks = rankdata([abs(d) for d in diffs])
    return float(sum(k if d > 0 else -k for k, d in zip(ranks, diffs)) / sum(ranks))

random.seed(20261225)
mp.dps = 40  # SciPy's own lambertw loses digits right beside the branch point
cases = []
for n, ties in ((8, False), (23, False), (50, False), (51, False), (140, False), (40, True), (300, True)):
    a = [round(random.expovariate(1 / 40), 1 if ties else 6) for _ in range(n)]
    b = [round(x * random.uniform(0.6, 1.7) + random.gauss(4, 9), 1 if ties else 6) for x in a]
    if ties:
        b[:3] = a[:3]
    diffs = [round(x - y, 9) for x, y in zip(a, b)]
    kept = [d for d in diffs if d != 0]
    exact = n <= 50 and len({abs(d) for d in kept}) == len(kept)
    r = wilcoxon(diffs, zero_method="wilcox", correction=False, method="exact" if exact else "approx")
    delta = sum((x > y) - (x < y) for x in a for y in b) / (len(a) * len(b))
    cases.append(dict(a=a, b=b, n=len(kept), w=float(r.statistic), p=float(r.pvalue), exact=exact, delta=delta, r=rank_biserial(kept)))

R = 6371008.8
def hav(p, q):
    f = math.radians
    h = math.sin(f(q[1] - p[1]) / 2) ** 2 + math.cos(f(p[1])) * math.cos(f(q[1])) * math.sin(f(q[0] - p[0]) / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))
walk = lambda n: [[8.54 + 0.0002 * i + random.gauss(0, 1e-4), 47.37 + 0.0001 * i + random.gauss(0, 1e-4)] for i in range(n)]
p, q = walk(30), walk(22)
inf = float("inf")
D = [[inf] * (len(q) + 1) for _ in range(len(p) + 1)]
D[0][0] = 0
for i in range(1, len(p) + 1):
    for j in range(1, len(q) + 1):
        D[i][j] = hav(p[i - 1], q[j - 1]) + min(D[i - 1][j - 1], D[i - 1][j], D[i][j - 1])
print(json.dumps(dict(wilcoxon=cases, normal=[[z, float(norm.cdf(z))] for z in (-6, -2.5, -1, 0, 0.3, 1.96, 4)], dtw=dict(p=p, q=q, total=D[-1][-1]),
    lambert=[[x, float(lambertw(x, -1).real)] for x in [-1 / math.e + d for d in (1e-15, 1e-12, 1e-9, 1e-6, 1e-3, 0.05)] + [-0.3, -0.27, -0.26, -0.2, -0.1, -0.01, -1e-4, -1e-10, -1e-100, -1e-300]])))
