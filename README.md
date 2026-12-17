[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) [![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/taufanriztiananwari/fastest-top10-word-frequency/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) [![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/taufanriztiananwari/fastest-top10-word-frequency/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

# Fastest Top-10 Word Frequency Sprint in Node

Entry for the make.fun bounty:
https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636

`main.ts` (the entrypoint the grader runs; `main.mjs` is an identical
copy for the brief's sample command) reads lowercase ASCII words
(a-z, whitespace separated) and
writes the top 10 most frequent words as `<word> <count>`, sorted by
count descending, then word lexicographically ascending. Fewer than 10
distinct words: all of them are output.

## Usage
```sh
node main.mjs < sample.txt        # stdin -> stdout
# or, when /input/<id>.in exists, writes /output/<id>.out automatically
node main.mjs in.txt out.txt      # explicit paths
```

## How it is fast
Standard library only (`node:fs`), no string allocation per word:
- Streams input in 8 MiB Buffer chunks; scans raw bytes (per the brief,
  input is only a-z + whitespace, so byte > 32 is a letter).
- Each word becomes one base-26 integer code + length; state carries
  across chunk boundaries, memory stays constant for huge inputs.
- Length 1-4: direct-indexed `Uint32Array` counting.
- Length 5-10: custom open-addressing hash table over typed arrays.
- Length 11+: string `Map` fallback (rare).
- Top-10 extraction decodes a word only when its count can still rank.

## QA
`node qa/run-qa.mjs` — 42 checks (sample, edge cases, chunk-boundary,
randomized differential tests vs `qa/reference.mjs`), 0 failures.
`node qa/bench.mjs` — large-input benchmarks (generates ~600 MiB of
test data under `qa/bench-data/`; delete it afterwards).

## License
MIT — see `LICENSE`.
