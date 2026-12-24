# ACGI-2 on recorded GPS tracks

`evaluate.py` repeats the held-out test and writes `results.json`, which the website reads.

```bash
python evaluate.py "/path/to/Geolife Trajectories 1.3/Data"   # numpy, scipy, gcc; about five minutes
python parity.py                                              # the cases that keep the TypeScript code in step
```

| File | What it is |
|---|---|
| `protocol.txt` | Method, settings and test, written before the held-out people were looked at |
| `acgi2.py` | The method, the ones it is compared with, and streets learned from tracks |
| `evaluate.py` | Sparse copies of the records, errors, intervals and tests |
| `results.json` | What came out |

**How the test works.** People with even numbers were used to design the method, those with odd numbers to test it. Each record is thinned to visible points whose spacing follows the 2026 paper: a lognormal distribution with a median of 59 s and a mean of 2,806 s. The points in between are the truth. At most 60 gaps per person and class of length are used, so that a few people with long records do not decide the result. The error of a gap is the mean distance at up to 20 evenly spread times. People are the unit of all tests.

**The settings `use`, `rad`, `tmax`, `ratio`, `wt` and `hole` in the protocol** belong to an idea that was tried and left out before the test: other days on which the same person went the same way. It improved the design set by 0.4%.

**Looked at once?** The numbers in `results.json` for seed 1 are those of the first look. Seeds 2 to 4 came after it and use the same method. This code is a tidied version of the first one and gives the same results.

Geolife 1.3 is available from Microsoft Research under its own licence and is not included.
