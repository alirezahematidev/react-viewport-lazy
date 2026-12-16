# Benchmark results

1000 sections, 15 rounds, production React. Median, with the middle half of the rounds in
parentheses. Chrome 159.0.8154.59, Apple M4, 2026-12-16. Reproduce with `pnpm build && pnpm bench`.

| | Hand-written shared observer | One observer per component | react-viewport-lazy |
| --- | --- | --- | --- |
| Observers created | 1 | 1000 | 1 |
| Mount, ms | 3.4 (3.4–3.5) | 4.0 (4.0–4.1) | 5.7 (5.6–5.8) |
| JS heap after mount, KB | 1246.9 (1246.9–1246.9) | 1256.3 (1256.2–1256.3) | 3462.6 (3462.5–3462.6) |
| JavaScript while scrolling through all, ms | 43.7 (38.9–55.3) | 48.2 (40.4–51.7) | 51.6 (39.0–54.8) |
| All main-thread work while scrolling, ms | 194.4 (178.9–249.8) | 254.5 (206.6–283.3) | 223.7 (172.4–233.2) |
| Activation latency, ms | 13.8 (13.6–14.2) | 13.9 (13.7–14.2) | 14.3 (14.1–14.5) |
| Renders per section | 2 | 2 | 2 |

The hand-written version is the floor: it shares one observer with a fixed config, and supports no
options, no repeat activation and no SSR state. Latency includes waiting for the next frame, which
is when browsers report intersections, so it is the same for every approach. JS heap excludes the memory
browsers hold for observers outside the JavaScript heap.

## Bundle size

Minified and brotlied, without React.

| Import | Size |
| --- | --- |
| everything in react-viewport-lazy | 2.56 kB |
| useViewportActivation only | 1.47 kB |
| react-viewport-lazy/query | 2.21 kB |
| react-viewport-lazy/dom | 2 kB |
