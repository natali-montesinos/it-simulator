#!/usr/bin/env node
// Checks scenario files for mistakes and proves they can be solved.
//
//   node tools/validate-scenario.mjs                       (every scenario in scenarios/index.json)
//   node tools/validate-scenario.mjs scenarios/my-file.json
//
// Uses the game's own scenario engine (js/scenario.js), so "solvable here"
// means solvable in the game. Exits with code 1 if anything is an error.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCondition, asList, parseTime, solve, formatDuration, TAGS } from '../js/scenario.js';
import { PROP_TYPES, CABLE_TYPES, ANIMS, FACES, SOUNDS } from '../js/catalog.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CABLE_KEYS = ['plugged', 'to', 'loose', 'looseAngle'];

function validate(def) {
  const errors = [], warnings = [];
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);

  // ---- basics
  if (!def.id || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(def.id)) err('"id" must be lowercase words joined by dashes, like "printer-wont-print".');
  if (!def.title) err('Missing "title".');
  if (!def.ticket || !def.ticket.subject || !def.ticket.body) err('"ticket" needs at least "subject" and "body".');
  if (!def.client || !def.client.name) err('"client" needs a "name".');
  if (def.startTime && parseTime(def.startTime, null) == null) err(`"startTime" should look like "09:00", not "${def.startTime}".`);
  if (def.deadline && parseTime(def.deadline.time, null) == null) err('"deadline.time" should look like "09:30".');

  const room = def.room || {};
  const W = room.width ?? 6.5, D = room.depth ?? 5;
  if (room.door && !['left', 'right'].includes(room.door.wall ?? 'left')) err('"room.door.wall" must be "left" or "right".');
  if (room.door && (room.door.at < 0.6 || room.door.at > D - 0.6)) err(`"room.door.at" must be between 0.6 and ${D - 0.6}.`);

  // ---- props
  const props = new Map();
  (def.props || []).forEach((p, i) => {
    const where = `prop "${p.id ?? `#${i + 1}`}"`;
    if (!p.id) return err(`Prop #${i + 1} has no "id".`);
    if (props.has(p.id)) err(`Two props are called "${p.id}".`);
    if (p.id === 'client') err('"client" is reserved for the client; pick another prop id.');
    const info = PROP_TYPES[p.type];
    if (!info) return err(`${where}: unknown type "${p.type}". Known types: ${Object.keys(PROP_TYPES).join(', ')}.`);
    if (info.wall || p.wall) {
      if (!['back', 'left', 'right'].includes(p.wall)) err(`${where}: wall props need "wall": "back" | "left" | "right".`);
      const len = p.wall === 'back' ? W : D;
      if (typeof p.at !== 'number' || p.at < 0 || p.at > len) err(`${where}: "at" must be a number from 0 to ${len} (meters along the wall).`);
    } else if (!Array.isArray(p.pos) || p.pos.length !== 2) err(`${where}: needs "pos": [x, z].`);
    else if (p.pos[0] < 0 || p.pos[0] > W || p.pos[1] < 0 || p.pos[1] > D) err(`${where}: pos [${p.pos}] is outside the ${W} x ${D} m room.`);
    if (p.on) {
      const base = props.get(p.on);
      if (!base) err(`${where}: "on": "${p.on}" must name a prop listed before it.`);
      else if (!PROP_TYPES[base.type]?.surface) warn(`${where} sits on "${p.on}" (a ${base.type}), which isn't marked as a surface.`);
    }
    for (const k of Object.keys(p.state || {})) if (!(info.state || []).includes(k)) warn(`${where}: state "${k}" isn't one ${p.type} understands (${(info.state || []).join(', ') || 'none'}).`);
    props.set(p.id, p);
  });
  for (const p of props.values()) if (p.partOf && !props.has(p.partOf)) err(`Prop "${p.id}": "partOf": "${p.partOf}" isn't a prop.`);

  const anchorOk = (spec, where) => {
    const [pid, anchor] = String(spec).split('.');
    const p = props.get(pid);
    if (!p) return err(`${where}: "${spec}" names no prop.`);
    const anchors = PROP_TYPES[p.type].anchors || [];
    if (!anchors.includes(anchor)) err(`${where}: a ${p.type} has no anchor "${anchor}" (it has: ${anchors.join(', ') || 'none'}).`);
  };

  // ---- cables
  const cables = new Map();
  for (const c of def.cables || []) {
    const where = `cable "${c.id}"`;
    if (!c.id) err('A cable has no "id".');
    if (cables.has(c.id)) err(`Two cables are called "${c.id}".`);
    cables.set(c.id, c);
    if (c.type && !CABLE_TYPES.includes(c.type)) err(`${where}: type must be one of ${CABLE_TYPES.join(', ')}.`);
    anchorOk(c.from, where);
    anchorOk(c.to, where);
    if (c.plugged === false && (!Array.isArray(c.loose) || c.loose.length !== 2)) warn(`${where} starts unplugged but has no "loose": [x, z] for where its plug lies.`);
  }

  // ---- client
  const cl = def.client || {};
  if (cl.seat) {
    const s = props.get(cl.seat);
    if (!s) err(`client "seat": "${cl.seat}" isn't a prop.`);
    else if (s.type !== 'chair') warn(`client sits on "${cl.seat}", a ${s.type} (expected a chair).`);
  } else if (!Array.isArray(cl.pos)) warn('client has no "seat" and no "pos"; they will stand in the middle of the room.');
  if (cl.mood && !FACES.includes(cl.mood)) err(`client "mood" must be one of ${FACES.join(', ')}.`);

  // ---- interactions
  const endings = def.endings || {};
  if (!Object.values(endings).some((e) => e.type === 'success')) err('No ending has "type": "success".');
  for (const [id, e] of Object.entries(endings)) if (!['success', 'fail'].includes(e.type)) err(`ending "${id}": "type" must be "success" or "fail".`);

  const actionIds = new Set();
  const all = [];
  for (const [target, list] of Object.entries(def.interactions || {})) {
    if (target !== 'client' && !props.has(target)) err(`interactions."${target}": there's no prop with that id.`);
    if (!Array.isArray(list)) {
      err(`interactions."${target}" must be a list of actions.`);
      continue;
    }
    for (const a of list) {
      if (!a.id) err(`An action on "${target}" has no "id".`);
      else if (actionIds.has(a.id)) err(`Action id "${a.id}" is used twice. Ids must be unique across the scenario.`);
      actionIds.add(a.id);
      all.push({ target, a });
    }
  }
  if (!all.length) err('No interactions: nothing in the room does anything.');

  const declared = new Set(Object.keys(def.flags || {}));
  const setSomewhere = new Set();
  const usedFlags = new Map(); // flag -> where
  const effectChecks = (o, where, target) => {
    if (o.minutes != null && !(typeof o.minutes === 'number' && o.minutes >= 0)) err(`${where}: "minutes" must be a number of minutes (0 or more).`);
    if (o.tag && !TAGS.includes(o.tag)) err(`${where}: "tag" must be one of ${TAGS.join(', ')}.`);
    if (o.anim && !ANIMS.includes(o.anim)) err(`${where}: "anim" must be one of ${ANIMS.join(', ')}.`);
    if (o.face && !FACES.includes(o.face)) err(`${where}: "face" must be one of ${FACES.join(', ')}.`);
    if (o.sound && !SOUNDS.includes(o.sound)) err(`${where}: "sound" must be one of ${SOUNDS.join(', ')}.`);
    if (o.end && !endings[o.end]) err(`${where}: "end": "${o.end}" isn't in "endings".`);
    if (o.tag === 'detour' && !o.lesson) warn(`${where}: detours should have a "lesson" for the debrief.`);
    for (const k of Object.keys(o.set || {})) setSomewhere.add(k);
    if (o.focus != null && o.focus !== false) {
      const f = typeof o.focus === 'string' ? o.focus : o.focus.target;
      if (!props.has(f)) err(`${where}: "focus" target "${f}" isn't a prop.`);
    }
    for (const [pid, patch] of Object.entries(o.props || {})) {
      const p = props.get(pid);
      if (!p) {
        err(`${where}: "props" changes "${pid}", which isn't a prop.`);
        continue;
      }
      const ok = PROP_TYPES[p.type].state || [];
      for (const k of Object.keys(patch)) if (!ok.includes(k)) warn(`${where}: a ${p.type} doesn't understand state "${k}" (it knows: ${ok.join(', ') || 'none'}).`);
    }
    for (const [cid, patch] of Object.entries(o.cables || {})) {
      if (!cables.has(cid)) {
        err(`${where}: "cables" changes "${cid}", which isn't a cable.`);
        continue;
      }
      for (const k of Object.keys(patch)) if (!CABLE_KEYS.includes(k)) err(`${where}: cable change "${k}" isn't one of ${CABLE_KEYS.join(', ')}.`);
      if (patch.to) anchorOk(patch.to, where);
    }
    if (!o.result && !o.say && !o.outcomes) warn(`${where}: shows no "result" or "say" text.`);
    void target;
  };
  const condChecks = (cond, where) => {
    for (const c of asList(cond)) {
      try {
        const p = parseCondition(c);
        if (p.name.startsWith('done:')) {
          if (!actionIds.has(p.name.slice(5))) err(`${where}: condition "${c}" names no action.`);
        } else if (p.name !== 'minutes') usedFlags.set(p.name, where);
      } catch (e) {
        err(`${where}: ${e.message}`);
      }
    }
  };
  for (const { target, a } of all) {
    const where = `action "${a.id}" (${target})`;
    if (!a.label && !a.ask) err(`${where}: needs a "label" (or "ask" for a question to the client).`);
    if (a.ask && target !== 'client') warn(`${where}: "ask" is meant for client questions.`);
    condChecks(a.if, where);
    effectChecks(a, where, target);
    const outs = a.outcomes || [];
    outs.forEach((o, i) => {
      const w = `${where} outcome ${i + 1}`;
      condChecks(o.if, w);
      effectChecks({ ...o, outcomes: undefined }, w, target);
      if (!o.result && !o.say && !a.result && !a.say) warn(`${w}: shows no "result" or "say" text.`);
    });
    if (outs.length && outs[outs.length - 1].if != null) warn(`${where}: the last outcome has an "if", so sometimes no outcome matches. Make the last one the default (no "if").`);
  }
  for (const [f, where] of usedFlags) {
    if (!declared.has(f) && !setSomewhere.has(f)) err(`${where}: flag "${f}" is never declared in "flags" or set by any action.`);
    else if (!declared.has(f)) warn(`Flag "${f}" isn't declared in "flags" (it starts out unset, which counts as false).`);
  }
  for (const f of declared) if (!usedFlags.has(f)) warn(`Flag "${f}" is declared but no condition reads it.`);

  // ---- debrief
  const db = def.debrief || {};
  if (db.par != null && typeof db.par !== 'number') err('"debrief.par" must be a number of minutes.');
  if (!db.expertPath?.length) warn('No "debrief.expertPath": players won\'t see the fast way to solve it.');
  if (!db.takeaways?.length) warn('No "debrief.takeaways".');
  const expertSum = (db.expertPath || []).reduce((s, st) => s + (typeof st === 'object' && st.minutes ? st.minutes : 0), 0);
  if (db.par != null && expertSum && expertSum !== db.par) warn(`The expert path adds up to ${expertSum} min but "par" is ${db.par}.`);

  return { errors, warnings };
}

function check(file) {
  const path = resolve(file);
  let def;
  try {
    def = JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    console.log(`\n✖ ${file}\n  Can't read it as JSON: ${e.message}`);
    return false;
  }
  console.log(`\n${def.title || file}  (${file})`);
  const { errors, warnings } = validate(def);
  for (const e of errors) console.log(`  ✖ ${e}`);
  for (const w of warnings) console.log(`  ⚠ ${w}`);
  if (errors.length) {
    console.log(`  ${errors.length} error(s). Fix those and run this again.`);
    return false;
  }
  // can it be solved?
  const { endings, explored, complete } = solve(def);
  const wins = [...endings.entries()].filter(([, e]) => e.type === 'success');
  if (!wins.length) {
    console.log(`  ✖ No way to reach a success ending (searched ${explored} states${complete ? '' : ', search stopped early'}).`);
    return false;
  }
  for (const id of Object.keys(def.endings || {})) if (!endings.has(id)) console.log(`  ⚠ Ending "${id}" can never happen.`);
  const [id, best] = wins.sort((a, b) => a[1].minutes - b[1].minutes)[0];
  console.log(`  ✔ Solvable. Fastest possible success ("${id}"): ${formatDuration(best.minutes)}`);
  console.log(`    ${best.path.map((s) => `${s.label} (${formatDuration(s.minutes)})`).join(' → ')}`);
  const par = def.debrief?.par;
  if (par != null && par < best.minutes) console.log(`  ⚠ "par" is ${par} min, but the fastest possible solve takes ${best.minutes}.`);
  for (const [eid, e] of endings) if (e.type !== 'success') console.log(`  • Fail ending "${eid}" is reachable (fastest: ${formatDuration(e.minutes)}).`);
  console.log(errors.length || warnings.length ? `  ${warnings.length} warning(s).` : '  No problems found.');
  return true;
}

let files = process.argv.slice(2);
if (!files.length) {
  const index = JSON.parse(readFileSync(join(root, 'scenarios/index.json'), 'utf8'));
  files = (index.scenarios || []).map((f) => join('scenarios', f));
}
let ok = true;
for (const f of files) ok = check(f) && ok;
process.exit(ok ? 0 : 1);
