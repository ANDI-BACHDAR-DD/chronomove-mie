# How someone travels, from positions alone

`evaluate.py` trains the model, repeats the held-out test and writes `model.json` and `results.json`, which the website reads.

```bash
python evaluate.py "/path/to/Geolife Trajectories 1.3/Data"   # numpy, scipy
python parity.py                                              # the cases that keep the TypeScript code in step
```

| File | What it is |
|---|---|
| `protocol.txt` | Method, settings and test, written before the test people were looked at |
| `modes.py` | The model, without any dependency on the data |
| `data.py` | Reads Geolife and its labels |
| `evaluate.py` | Training, errors, intervals and tests |
| `model.json` | Counts learned from the 34 design people. No positions, no times, no people |
| `results.json` | What came out for the 30 others |

**The model.** A hidden Markov model with three states: on foot, bicycle, in a vehicle. Every ten seconds it looks at the median speed, the 90th percentile of the speed, the change of speed and the straightness of the way around that moment. The Viterbi algorithm then finds the most likely sequence, where every switch has a cost. A decision tree with a hidden Markov model on top was used for the same purpose by [Reddy et al. (2010)](https://doi.org/10.1145/1689239.1689243), and fuzzy rules on speeds and accelerations by Schuessler and Axhausen (2009) at ETH Zurich. This is a small relative of both, not a new idea.

**What came out.** Share of a person's time in each way of travelling that got the right name, mean over people, with 95% intervals:

| | On foot | Bicycle | In a vehicle | Mean of the three |
|---|---|---|---|---|
| This model | 87.5% | 65.8% | 79.1% | **77.5%** (70.4 to 83.7) |
| Without memory of the moments before | 86.3% | 64.1% | 75.0% | 75.1% (69.1 to 80.4) |
| Two limits on the speed | 92.0% | 64.6% | 58.5% | 71.7% (66.9 to 76.4) |

Better than two limits for 25 of 29 people, and better than without memory for 23 of 29 (Wilcoxon signed-rank, Holm-corrected, p = 0.0003 for both).

**Worse than hoped.** In cross-validation over the design people the mean was about 86%. For new people it is 77.5%, and bicycles are the hardest. That is the number to go by.

**Looked at once.** Nothing was changed after the test. The same people cannot serve as an honest test for a next version.

**Not tested here.** Whether a vehicle runs on rails is decided on the website with the map of the rails. Geolife comes without one, so this step could only be tried on simulated days.

Geolife 1.3 is available from Microsoft Research under its own licence and is not included.
