# IT Simulator

A browser game for training IT support staff: each scenario is a real support ticket where every action costs time, and the debrief shows how wrong assumptions wasted it. Static site, three.js, no build step and no npm dependencies. Keep it that way.

## Adding or editing a scenario

This is the most common task.

- Follow [docs/SCENARIO_GUIDE.md](docs/SCENARIO_GUIDE.md). It documents every field, and its "From a real job to a scenario" section lists the questions to ask the technician first. Don't invent the facts of a real job.
- Anonymize: no real names, emails, hostnames, IPs or asset tags.
- Start from `scenarios/printer-wont-print.json` and register the new file in `scenarios/index.json`.
- Run `node tools/validate-scenario.mjs` until it reports no errors, and read its warnings.

## Running and testing

- Serve the folder with `python3 -m http.server 8000` and open `http://localhost:8000/?scenario=<id>`. Opening `file://` doesn't work.
- The page exposes the game as `window.ITSim` for automated checks, for example `ITSim.approach('printer')`, `ITSim.run.flags`, `ITSim.run.summary()` and `ITSim.mode` (`play` when it's waiting for input).
- Headless Chromium needs `--use-gl=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist` to render WebGL.

## Code rules

- `js/scenario.js` and `js/catalog.js` must not import three.js or touch the DOM, because the Node validator imports them.
- A new prop type needs a builder in `js/props.js`, an entry in `js/catalog.js` (anchors, state keys, options) and a row in the guide's prop table.
- A new scenario field must be documented in the guide and checked in `tools/validate-scenario.mjs`.
