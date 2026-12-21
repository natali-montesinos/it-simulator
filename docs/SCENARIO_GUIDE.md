# Writing scenarios

A scenario is one support ticket: a room, a client, the things in the room you can inspect, the questions you can ask, and what each action reveals and costs in time. Each scenario is a single JSON file in `scenarios/`. The game reads it and builds the room. You don't write any code.

The working example is [`scenarios/printer-wont-print.json`](../scenarios/printer-wont-print.json). Copy it to start a new scenario.

## What a scenario is for

The game teaches one habit: **look at what's in front of you and ask questions before you act on a guess.** A good scenario has:

- **A real cause that's easy to find if you look.** The fast path is open from the first minute. It doesn't depend on luck or on a trick.
- **A tempting wrong guess.** Usually it comes from the client ("I bet it needs new drivers"), the ticket wording ("PRINTER IS BROKEN") or habit ("just restart it").
- **Detours that real technicians take**, each with an honest time cost: reinstalling a driver, restarting, calling the vendor, ordering hardware.
- **A client who answers what you ask but doesn't volunteer the key fact.** Asking the right question is often the fastest way in.
- **A lesson on every detour** that names the clue the player missed.
- **A debrief** that shows the player's path next to the fast path.

## From a real job to a scenario

If you're an AI agent turning a finished job into a scenario, ask the technician these questions first. Don't make up the answers.

1. What did the ticket say, and who reported it? Give their role, not their name.
2. What was actually wrong?
3. What would have shown it quickly? What was "right in front of you"?
4. What did people assume first: you, the client, or a co-worker? What else is tempting to try?
5. Roughly how long do those wrong paths take in real life?
6. What did the client know but not mention until someone asked?
7. Was there time pressure, like a meeting, a deadline or a VIP?
8. What was in the room: devices, cables, furniture, anything new or recently moved?

Then:

- **Anonymize everything.** Change the names, departments and ticket numbers. Never include real names, email addresses, hostnames, IP addresses, asset tags, passwords or anything else that identifies a real person or system.
- **Design the clues before the room.** Pick the true cause and 2–4 clues that point at it: at least one you find by looking and one you get by asking. Then add 3–6 detours, an expensive fail ending if one fits (replacing hardware, escalating), and maybe a bonus for good practice.
- **Build the room, write the interactions, then run the validator** (see [Check your scenario](#check-your-scenario)).

## The file at a glance

```jsonc
{
  "id": "printer-wont-print",          // lowercase-with-dashes; used in links (?scenario=id) and saved scores
  "title": "The Printer Won't Print",
  "icon": "🖨️",                         // emoji on the title-screen card
  "difficulty": 1,                      // 1-3 dots on the card
  "summary": "One line for the title-screen card.",
  "goal": "One or two sentences shown on the ticket.",
  "startTime": "09:00",                 // clock when the player walks in (24-hour)
  "deadline": { ... },                  // optional
  "ticket": { ... },
  "client": { ... },
  "player": { "look": { ... } },        // optional: the technician's look
  "room": { ... },
  "props": [ ... ],
  "cables": [ ... ],
  "flags": { ... },
  "interactions": { ... },
  "endings": { ... },
  "debrief": { ... }
}
```

The real file must be plain JSON: no comments and no trailing commas.

### ticket

```json
"ticket": {
  "number": "INC-20417",
  "priority": "High",
  "from": "Linda Okafor, Accounting",
  "opened": "Thursday, 8:52 AM",
  "subject": "PRINTER IS BROKEN",
  "body": "My printer stopped working. ...",
  "button": "Head to Linda's desk →"
}
```

`subject` and `body` are required. `priority` can be anything; High, Urgent and Critical show red and Medium shows amber. Write the body in the client's voice: their words, their guess, their urgency.

### deadline (optional)

```json
"deadline": {
  "time": "09:30",
  "label": "⏰ Linda's meeting: 9:30",
  "lateLabel": "⏰ Meeting already started",
  "met": "Linda made her 9:30 meeting with copies in hand.",
  "missed": "Linda missed the start of her 9:30 budget meeting."
}
```

The HUD shows `label` under the clock and switches to `lateLabel` once the time passes. The deadline counts as met only if the ticket ends in success by `time`.

### client

```json
"client": {
  "name": "Linda",
  "title": "Accounting",
  "seat": "chair",
  "rot": 180,
  "mood": "worried",
  "voice": 1.3,
  "look": { "skin": "#9c6644", "hair": "#2b1d14", "hairStyle": "bun", "shirt": "#7b4fa0", "inner": "#f1e3d3", "pants": "#34364a", "shoes": "#2b2b2b", "glasses": true },
  "greeting": "Oh, thank goodness you're here! My printer's dead. I bet it needs new drivers."
}
```

| Field | Meaning |
| --- | --- |
| `seat` | Id of a `chair` prop. The client sits in it, and the chair swivels when they turn to talk. |
| `pos` | `[x, z]` where the client stands, if they have no seat. |
| `rot` | Direction they face, in degrees (see [Coordinates](#coordinates)). The default, 180, faces the back wall, which is right for someone sitting at a desk against it. |
| `mood` | Starting expression: `neutral`, `happy`, `worried`, `annoyed` or `surprised`. |
| `voice` | Pitch of their speech blips. 0.8 is low, 1.3 is high. |
| `greeting` | What they say when you walk in. Put their wrong guess here. |
| `look` | Colours are hex strings. `hairStyle`: `none`, `buzz`, `short`, `bob`, `long`, `bun`, `curly`. Optional parts: `inner` (a cardigan over a shirt of this colour), `collar`, `badge: true` (lanyard), `belt`, `sleeve`, `glasses: true`. |

`player.look` takes the same keys. The default technician wears a navy shirt and khakis with a badge.

### room

```json
"room": { "width": 6.5, "depth": 5, "wallColor": "#dde3ea", "floor": "carpet", "floorColor": "#5f6f80", "door": { "wall": "left", "at": 4.0 } }
```

`floor` is `carpet`, `wood` or `tile`. The door goes on the `left` or `right` wall, `at` metres from the back wall, and the player walks in through it. Keep rooms between about 5×4 m and 8×6 m so the whole room fits on screen.

## Coordinates

Everything is in metres. Looking at the room the way the game shows it:

```
            back wall (z = 0)
   x = 0 ┌──────────────────────┐ x = width
         │                      │
 left    │        room          │   right
 wall    │                      │   wall
         │                      │
         └──────────────────────┘
            z = depth (open side, where the camera is)
```

- `pos: [x, z]` is the centre of a prop on the floor. x runs left to right and z runs from the back wall toward the camera.
- `rot` is in degrees. With `0` a prop faces the camera (+z), with `180` it faces the back wall, with `90` it faces right (+x) and with `-90` it faces left.
- Heights (`y`) are metres above the floor. A desk is 0.75 m high and a person is about 1.6 m tall.

## props

```json
{ "id": "desk", "type": "desk", "pos": [3.4, 0.495] },
{ "id": "monitor", "type": "monitor", "name": "Computer", "on": "desk", "pos": [3.3, 0.22] },
{ "id": "keyboard", "type": "keyboard", "on": "desk", "pos": [3.3, 0.6], "partOf": "monitor" },
{ "id": "outlet", "type": "outlet", "wall": "back", "at": 3.6 },
{ "id": "printer", "type": "printer", "on": "cabinet", "pos": [4.68, 0.4], "state": { "power": "off" } }
```

| Field | Meaning |
| --- | --- |
| `id` | Unique name. `interactions` and `cables` use it. `client` is reserved. |
| `type` | One of the types in the table below. |
| `name` | Name shown in menus and labels. Defaults to the type's name. |
| `pos` | `[x, z]` on the floor, or on the prop it sits on (still in room coordinates). |
| `rot` | Facing in degrees. |
| `on` | Id of a prop listed **earlier** to sit on top of, such as a desk, cabinet or filecabinet. |
| `y` | Extra height. Without `on`, it's the height above the floor, like the sticky note at 0.95. |
| `wall`, `at` | Wall-mounted props: `"wall": "back" \| "left" \| "right"`. `at` is the distance along that wall: x for the back wall, z for the side walls. `y` overrides the mounting height. |
| `state` | Starting state (see the table below). |
| `partOf` | Clicking this prop opens another prop's menu. The keyboard and mouse use it to mean "use the computer". |
| `stand` | `[x, z]` where the player stands to use it. It's found automatically; set this only if the automatic spot looks wrong. |
| `blocks`, `footprint` | Whether the prop blocks walking. Floor props do by default; props on surfaces and wall props don't. `footprint: [w, d]` overrides the blocked rectangle. |

Prop types (the same list as [`js/catalog.js`](../js/catalog.js)):

| Type | Cable anchors | State | Options |
| --- | --- | --- | --- |
| `desk` | | | `width` (1.6), `depth` (0.75), `color`, `bodyColor`. Drawer pedestal on the left, open knee space. |
| `chair` | | | `color` |
| `cabinet` | | | `width`, `height`, `depth`, `color`. A low cabinet, good under a printer. |
| `filecabinet` | | | `height`, `drawers`, `color` |
| `bookshelf` | | | `width`, `height`, `color` |
| `pc` | `power`, `usb`, `net` | `on` (power LED) | `color` |
| `monitor` | `power` | `screen` | |
| `keyboard`, `mouse` | | | decoration; use `partOf` |
| `printer` | `power`, `usb`, `net` | `power`, `display`, `print`, `pages` | `color`, `warmup` (seconds) |
| `powerstrip` | `s1`…`s5`, `cord` | `on` (switch light) | `color` |
| `outlet` (wall) | `s1` (top), `s2` (bottom) | | |
| `jack` (wall) | `port` | | network jack |
| `heater` | `cord` | `on` (glow) | `color` |
| `lamp` | `cord` | `on` | `color` |
| `phone` | | | `color` |
| `plant` | | | `leaves` |
| `trash` | | | `color` |
| `mug` | | | `color` |
| `papers` | | | `count` |
| `sticky` | | | `text` (use `\n` for line breaks), `color` |
| `clock` (wall) | | | shows the in-game time |
| `whiteboard` (wall) | | | `width`, `height`, `lines`: strings or `{ "text", "color", "size" }` |
| `poster` (wall) | | | `title`, `text`, `bg: [color, color]`, `fg`, `art: "mountain" \| "none"` |
| `window` (wall) | | | `width`, `height` |

**Monitor screen.** `screen` is `{ "mode": "desktop" | "window" | "off", "title", "lines", "toast", "toastColor", "toastIcon", "wallpaper" }`. `window` mode draws a window titled `title` that shows `lines`, which are strings or `{ "text", "color" }`. `toast` is a notification in the corner: a string, or `{ "title", "text" }`. A state change replaces the whole `screen` object, so include every part you want to see.

**Printer.** `power` is `"on"` or `"off"`, and switching it on plays a warm-up. `display` is the text on its little screen when idle (default "Ready"). `print: N` prints N jobs now, one after another into the tray. `pages: N` starts with N jobs already in the tray.

Layout tips:

- Leave walkways of at least 0.6 m. The player is about 0.45 m wide, and anything they must inspect needs open floor within about a metre of it.
- Put furniture along the back and side walls. The camera looks from the open front side, so tall things near the front hide the room.
- A desk against the back wall sits at about `z = depth/2 + 0.1`, which is 0.47 for the default desk. Things under the desk, like a tower or power strip, go inside its footprint, where the open knee space shows them.
- Wall outlets and jacks sit 0.3 m up the wall. Put them where cables can reach without crossing a walkway.

## cables

```json
{ "id": "printer-power", "type": "power", "from": "printer.power", "to": "strip.s5", "plugged": false, "loose": [3.98, 0.58], "looseAngle": 200 }
```

| Field | Meaning |
| --- | --- |
| `type` | `power`, `usb`, `ethernet` or `hdmi`. Sets the thickness, colour and plug shape. |
| `from` | `"propId.anchor"`. The device end, which stays attached. |
| `to` | `"propId.anchor"`. The plug end, which can be unplugged or moved. |
| `color` | Optional cable colour. |
| `plugged` | `false` leaves the plug end lying on the floor. |
| `loose` | `[x, z]` where the unplugged plug lies. Put it somewhere the player will see it when looking in the right place. |
| `looseAngle` | Which way the loose plug points, in degrees. |

Cables run down to the floor and along it on their own. Interactions can change a cable with `"cables": { "id": { "plugged": true } }`, or move its plug with `{ "to": "outlet.s2" }`.

## flags

```json
"flags": { "printerOn": false, "foundPlug": false, "knowsMove": false }
```

Flags are the scenario's memory: what's true in the world and what the player has found out. Values can be true/false, numbers or strings. Declare every flag here with its starting value. An undeclared flag starts out unset, which counts as false.

## interactions

`interactions` maps a prop id, or `"client"`, to the list of actions offered when the player clicks it.

```json
"strip": [
  {
    "id": "plug-printer",
    "label": "Plug the printer back in",
    "minutes": 1,
    "if": ["foundPlug", "!printerOn"],
    "anim": "crouch",
    "focus": "printer",
    "cables": { "printer-power": { "plugged": true } },
    "props": { "printer": { "power": "on", "print": 5 } },
    "set": { "printerOn": true, "printed": true },
    "result": "Click. The printer wakes up, whirs... and prints all five copies.",
    "say": "It's working! Wait. Why is it printing five copies?",
    "face": "surprised",
    "tag": "key",
    "lesson": "Tip: cancel duplicate jobs before you bring a printer back."
  }
]
```

| Field | Meaning |
| --- | --- |
| `id` | Unique across the whole scenario. |
| `label` | Menu text. For the client, use `ask` instead: the question, shown in quotes. |
| `minutes` | Time it costs (default 1). See [Time costs](#time-costs). |
| `if` | Condition(s) for the action to appear in the menu. |
| `result` | Narration of what the player sees or does. One or two sentences. |
| `say` | What the client says afterwards, in their voice. |
| `clue` | A short fact added to the player's notebook. The same text is only noted once. |
| `set` | Flags to change: `{ "foundPlug": true }`. |
| `props` | State changes: `{ "printer": { "power": "on" } }`. |
| `cables` | Cable changes: `{ "printer-power": { "plugged": true } }`. Keys: `plugged`, `to`, `loose`, `looseAngle`. |
| `focus` | What the camera shows: a prop id, `{ "target", "dist", "height", "yaw", "lookY" }` for a custom shot, or `false` to stay on the room view. Defaults to the clicked prop, or a two-shot for the client. |
| `anim` | What the technician does: `use`, `crouch`, `type`, `phone`, `look`, `point`, `think`, `talk`. The default is `talk` for the client, `crouch` for low props and `use` for everything else. |
| `face` | Client's expression afterwards: `neutral`, `happy`, `worried`, `annoyed`, `surprised`. |
| `sound` | `chime`, `fail`, `buzz`, `plug`, `whir`, `feed`, `phone`, `typing`, `rummage`, `door`, `note`, `click`. A sensible one plays by default. |
| `tag` | How the debrief labels this step (see below). |
| `lesson` | Shown under this step in the debrief. Every detour needs one. |
| `end` | Id of an ending. The ticket ends once this action finishes. |
| `repeat` | `true` lets the action be done again for full cost. Normally repeating an action that gives the same outcome is free and changes nothing (see below). |
| `outcomes` | Variants of the action (see below). |

### Tags

| Tag | Debrief label | Use it for |
| --- | --- | --- |
| `key` | Key step | Steps on, or equal to, the fast path: finding the real cause, fixing it, confirming it. |
| `check` | Good check | Sensible diagnosis that rules something out. |
| `detour` | Detour | Acting on an assumption: a fix for a problem that isn't there. Its minutes count as "lost to detours". |
| `bonus` | Bonus | Good practice beyond the fix. |
| `neutral` | (none) | Small talk and repeats. This is the default. |

### Outcomes

When an action has `outcomes`, the game uses the **first** outcome whose `if` passes and lays it over the action's own fields. `set`, `props` and `cables` merge key by key; everything else replaces. The last outcome should have no `if`, so there's always a default.

```json
{
  "id": "look-printer", "label": "Look at the printer", "minutes": 1,
  "outcomes": [
    { "if": "printerOn", "result": "The display says Ready.", "tag": "check" },
    { "result": "It's completely dark. No display, no lights.", "clue": "The printer is completely dark.", "tag": "key" }
  ]
}
```

**Repeats are free.** If the player does an action again and gets the same outcome as last time, it costs 0 minutes, shows the text again marked "Again", and changes nothing. If a different outcome applies because something changed, it counts as a new action. Use `"repeat": true` for actions that really should cost time every time.

### Conditions

Used in `if`. A condition is a string, or a list of strings that must all be true.

| Condition | True when |
| --- | --- |
| `"flag"` | the flag is truthy |
| `"!flag"` | the flag is falsy or unset |
| `"flag = value"`, `"flag != value"` | equals / doesn't equal (`==` also works). Values: `true`, `false`, numbers, text. |
| `"flag > 2"`, `>=`, `<`, `<=` | number comparisons |
| `"done:actionId"` | that action has been performed |
| `"minutes >= 30"` | time spent on the ticket so far |

### Client questions

Client actions use `ask` (the player's question) and `say` (the answer), and usually cost 1 minute. Write answers the way real clients talk. They describe symptoms, offer their own theory, and leave out the important part unless asked the right question. Put the key fact behind a question a good technician would ask, like "When did it last work?" or "Has anything changed?", and set a flag so later dialogue can change.

Give the client a "close the ticket" action with a success `end` once the fix is confirmed. Give it a costly default outcome too, such as a callback detour, so closing early teaches "confirm the fix first".

## Endings

```json
"endings": {
  "fixed":    { "type": "success", "title": "Ticket resolved", "text": "What was really going on, in two sentences." },
  "replaced": { "type": "fail", "title": "Ticket closed... expensively", "text": "What happened because of the wrong call." }
}
```

At least one ending needs `"type": "success"`. Fail endings are for choices that end the ticket badly, like ordering hardware, escalating or wiping a machine. Use the `text` to reveal the real cause.

## Debrief

```json
"debrief": {
  "par": 6,
  "expertPath": [
    { "step": "Ask Linda when it last worked", "minutes": 1, "why": "\"Facilities moved my desk yesterday\" points at a cable." },
    { "step": "Look under the desk", "minutes": 2, "why": "The printer's plug is on the floor." }
  ],
  "takeaways": ["Look before you fix.", "Ask what changed."]
}
```

- `par` is the minutes an experienced technician needs. It should equal the sum of `expertPath`, and the validator warns if not. Stars for a success: 3 stars at up to 2× par, 2 stars at up to 4× par, otherwise 1 star. A fail ending gets 0 stars. To override, use `"stars": [threeStarMax, twoStarMax]` in minutes, and `"ratings": { "3": "...", "2": "...", "1": "...", "0": "..." }` for the rank names.
- `expertPath` is shown next to the player's path. It doesn't have to be the absolute fastest route the validator finds. Show the path a good technician would take, including the question that makes the rest obvious.
- `takeaways` are 3–5 short, general lessons that apply beyond this ticket.

## Time costs

Use honest real-world times. The point of the game is to feel what a wrong guess costs.

| Action | Minutes |
| --- | --- |
| Look at something, read a screen, ask a question | 1 |
| Look under or behind furniture, check a cable at the back of a PC | 2 |
| Check a setting or a queue on the computer | 2–5 |
| Restart a computer | 5 |
| Reinstall a driver or app, re-image settings | 15–30 |
| Call a vendor's support line | 30–60 |
| Order replacement hardware | 1440–4320 (1–3 days) |
| Callback after closing a ticket too early | 10 |

## Check your scenario

1. Add the file name to [`scenarios/index.json`](../scenarios/index.json). The order there is the order on the title screen.
2. Run the validator:

   ```sh
   node tools/validate-scenario.mjs scenarios/your-scenario.json
   ```

   It checks every id, reference, condition, anchor and option. It also runs the scenario's own logic to prove a success ending can be reached, and prints the fastest route. Fix every `✖`. Read every `⚠`; warnings point at things that are usually mistakes.
3. Play it. From the project folder run `python3 -m http.server 8000` and open `http://localhost:8000/?scenario=your-id`. Check that:
   - everything the player needs is visible and reachable,
   - the close-ups show what the text describes (adjust `focus`),
   - unplugged plugs lie where the player will see them,
   - both the fast path and the tempting detours play through to the debrief.

## Checklist

- [ ] No real names or identifying details.
- [ ] The real cause can be found in the first few minutes by looking, and also by asking.
- [ ] The client's greeting or the ticket suggests a plausible wrong fix.
- [ ] 3–6 detours with honest times, and a `lesson` on each.
- [ ] Every action has `result` or `say` text, at most two sentences.
- [ ] A close-ticket action: success after the fix, a callback detour before it.
- [ ] `par` matches the expert path, and the validator passes.
- [ ] Played through in a browser: the fast path, a detour path and a fail ending.
