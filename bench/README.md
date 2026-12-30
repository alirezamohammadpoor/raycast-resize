# Dia resize benchmark

30 runs each way between `mbp14` (1512x982) and `iphone-standard` (393x852), inside Raycast, triggered by the `apply-preset` deeplink. Summaries: `baseline-summary.csv`, `native-summary.csv`. Raw data: `raw/`.

- `driver.swift` fires the deeplink and polls the window server for Dia's window, so both versions are timed from outside in the same way.
- `*-instrumentation.patch` adds the per-stage timestamps to `src/`. Apply one, run `install-local`, run the driver, then `analyze.py`. The baseline patch applies to main.
- `count-frames.py` counts frames in a 60 fps recording from the red trigger marker (`MARK=1`) to the final size. The recordings showed the whole desktop, so only the counts are kept, in `recording/`.
- `viewport-page.py` serves a page that logs its own `innerWidth`/`innerHeight`.
- `helper-only.py` times the helper without Raycast.
