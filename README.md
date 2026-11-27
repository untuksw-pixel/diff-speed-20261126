[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/competitions/diff-speed-01-run-20261126?ref=s88hqzas)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/untuksw-pixel/diff-speed-20261126/rank.svg)](https://make.fun/c/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/untuksw-pixel/diff-speed-20261126/reward.svg)](https://make.fun/c/diff-speed-01-run-20261126)

# Diff two texts faster

A fast drop-in for make.fun's own `makefun-diff` 1.0.0, entered in the
[make.fun bounty "Diff two texts faster, 27 November 2026"](https://make.fun/competitions/diff-speed-01-run-20261126?ref=s88hqzas).

`run(input)` returns, for `{ old, new }`, exactly the answer `makefun-diff`
1.0.0 returns: make.fun's own patch of the two texts, as one JSON string.
It is written from scratch (no public diff library, no dependency): lines are
interned to small integers, and Myers's greedy search runs on packed typed
arrays with the reference's exact tie-break (furthest into the old text,
deletion wins ties), so every answer is identical to the reference while the
search avoids the reference's per-step object allocations.

## Layout

- `solve.js` — the entry: dependency-free ES module, `run(input)`.
- `main.ts` — the harness driver: reads `/input/cases.json`, answers each case
  with `run`, writes `/output/answers.json` (V8 incremental marking off, as
  the house baseline runs).

## Run

```sh
node main.ts   # Node 22.18+
```

## License

MIT — see [LICENSE](LICENSE).
