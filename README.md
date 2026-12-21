# IT Simulator

A small browser game for training IT support staff. Each level is a real support ticket. You walk into the client's office, inspect things, ask the client questions and fix the problem, and every action costs time on the clock. At the end, a debrief puts your path next to the fast path and shows how much time the wrong guesses cost.

The point: **look at what's in front of you and ask questions before acting on an assumption.**

**Play it:** <https://natali-montesinos.github.io/it-simulator/>, in any desktop or phone browser.

The first ticket, *The Printer Won't Print*: Linda in Accounting has a budget meeting at 9:30, her printer is dead, and she's sure it needs new drivers.

## Play it locally

It's a static site with no build step. Browsers won't load the scenario files from `file://`, so serve the folder with any web server:

```sh
cd it-simulator
python3 -m http.server 8000
```

Then open <http://localhost:8000>. To jump straight into a ticket, use `http://localhost:8000/?scenario=printer-wont-print`.

Controls:

| | |
| --- | --- |
| Click anything | Walk over and see what you can do with it |
| Click the client | Ask questions |
| `WASD` / arrow keys | Walk |
| `E` or `Enter` | Use whatever is nearest |
| `1`–`9` | Pick from the open menu |
| `Q` | Show the names of everything you can use |
| `N` | Notebook (the ticket and the clues you've found) |
| `Esc` | Pause |

## Add a scenario

Scenarios are JSON files in [`scenarios/`](scenarios/): the room, the client, what each action reveals and what it costs. No code is needed. The process:

1. Read [docs/SCENARIO_GUIDE.md](docs/SCENARIO_GUIDE.md). An AI agent can follow it to turn a finished IT job into a scenario.
2. Copy [`scenarios/printer-wont-print.json`](scenarios/printer-wont-print.json), edit it, and add the new file name to [`scenarios/index.json`](scenarios/index.json).
3. Check it:

   ```sh
   node tools/validate-scenario.mjs scenarios/your-scenario.json
   ```

   The validator catches typos and broken references, proves the ticket can be solved, and prints the fastest solution.
4. Play it in the browser.

## How it's built

- [three.js](https://threejs.org) r170 for 3D, vendored in [`vendor/`](vendor/). There are no other dependencies.
- All models are built in code from simple shapes. There are no model or texture files: screens, faces and the whiteboard are drawn on canvases, and the sound effects are synthesized.

| File | What it does |
| --- | --- |
| `js/main.js` | Startup: loads the scenario list and shows the title screen. |
| `js/game.js` | The 3D scene, camera, walking, clicking, and the flow of a ticket. |
| `js/scenario.js` | Scenario rules: flags, conditions, the clock, scoring, and the solver. No 3D, so the validator reuses it. |
| `js/catalog.js` | Every prop type, its cable sockets and the states it understands. |
| `js/props.js` | The 3D builders for those props, with their screens, lights and printer output. |
| `js/cables.js` | Cables that route themselves to the floor, plus plugs that can be pulled. |
| `js/character.js` | Blocky people with faces, walking, sitting and gestures. |
| `js/room.js` | Walls, floor, door and lighting. |
| `js/nav.js` | Path finding around furniture. |
| `js/ui.js`, `css/style.css` | HUD, menus, dialogue, ticket, notebook and debrief. |
| `js/textures.js` | Canvas-drawn textures. |
| `js/sfx.js` | Synthesized sound effects. |
| `tools/validate-scenario.mjs` | Scenario checker (Node 18 or later). |

## Hosting on GitHub Pages

The site is published with GitHub Pages from the `main` branch, root folder, so every push to `main` updates the live game within a minute or two. `.nojekyll` makes Pages serve the files untouched.

## Credits

- [three.js](https://github.com/mrdoob/three.js), MIT license ([`vendor/three.LICENSE.txt`](vendor/three.LICENSE.txt)).
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font via Google Fonts, SIL Open Font License.
