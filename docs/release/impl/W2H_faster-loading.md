# W2H: faster loading (Wave 2, last change)

Measurements and background: `docs/release/03_optimising.md`, section "Loading (measured 2026-12-11)". Loading stages are
marked in `main.ts` (`boot:script`, `boot:physics`, `boot:sdk`, `boot:world`, `boot:frame`) and listed in the `?perf`
report's "Loading" line. Baseline (release build, 4G 9 Mbps / 60 ms + CPU 4x): first picture at 4.07 s; slow 4G
(1.6 Mbps / 150 ms) 12.5 s. The game file is 1.85 MB gzip, of which 1.60 MB is the Rapier WASM inlined as base64
(`@dimforge/rapier3d-compat` 0.21.0; the WASM is 3.08 MB, 1.18 MB gzip as its own file).

## The four fixes

1. **Physics as its own .wasm file.** Load Rapier's WASM from a separate file (hashed name, relative path, works in
   `dist-crazygames/` on CrazyGames and on GitHub Pages) instead of base64 inside the JS. Compiled while downloading
   (`instantiateStreaming`) where possible. Keep the **same Rapier version and the same physics results**: prove it with a
   seeded, stepped test that compares car positions after N ticks before and after (must be identical).
   Options to evaluate: `@dimforge/rapier3d` (non-compat, needs a Vite WASM setup and works with top-level await), or
   keeping the compat package's JS glue with its WASM extracted to a file at build time. Pick the one with less risk;
   explain why. Also no fallback break: the dev server and `npm run build` must still work.
2. **Start downloads with the page.** The physics WASM and, only where the game will actually use it, the CrazyGames SDK
   script, start downloading in parallel with the game file (`<link rel="preload">` / `modulepreload` or equivalent in
   `index.html`, per build). The SDK must not be loaded where `src/platform/platform.ts` would not load it (the GitHub
   Pages copy and the normal build use "none"); keep that decision in one place.
3. **Don't wait for the SDK before building the world.** Build the scene once physics is ready; wait for the SDK (same
   3 s limit as today) only before the first frame / the menu. CrazyGames rules still hold: `loadingStart` as early as
   today, `loadingStop` when the first picture is on screen, no SDK call before the SDK is ready.
4. **Shaders in parallel.** Compile the scene's shaders without blocking one by one (`renderer.compileAsync`, which uses
   `KHR_parallel_shader_compile` where available), including what `warmUp()` compiles today, so the first picture comes
   sooner. No hitch may come back at round start (the W2F wheel blur freeze): hidden effects must still be compiled
   before play.

## Rules

- No change to gameplay, physics results, looks or the loading order the player sees (LOADING text, then the menu).
- The release build keeps relative paths. First download stays well under 20 MB.
- Measure every fix on its own with the loading script (below), before/after, in the three network cases. Report the
  stage times and the downloaded sizes.

## Measuring

`C:\Users\syedr\AppData\Local\Temp\claude\s\907634916104\scratchpad\p4\load.mjs`:
`node --experimental-websocket load.mjs <url> <downKbps|0> <latencyMs> <cpuSlowdown> [repeat]` against
`npx vite preview --outDir dist-crazygames --port <free port>`. Cases: no throttle (2 loads: cold + cached),
`9000 60 4`, `1600 150 4`. Run each case 3 times and use the median (headless timings are noisy). The script reads the
`boot:*` marks; update it if a mark moves.

## Done when

- Physics results identical (seeded test), all four fixes measured, total time to first picture lower in all cases
  (numbers in a "Built in W2H" section of `03_optimising.md`, updating the loading section's "order today").
- Release build on GitHub Pages works (relative paths, no SDK there); `?sdk=crazygames` local mode still works on the
  dev server; CrazyGames build loads the SDK.
- tsc, `npm run build`, `npm run build:crazygames` pass.
