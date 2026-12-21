// Scenario runtime: flags, the in-game clock, conditions, outcomes and the
// debrief. Pure logic with no three.js or DOM, so tools/validate-scenario.mjs
// runs this same code in Node to check that a scenario can be solved.
//
// The scenario file format is documented in docs/SCENARIO_GUIDE.md.

export const TAGS = ['key', 'check', 'detour', 'bonus', 'neutral'];

// ---------------------------------------------------------------- conditions
// A condition is a string, or an array of strings that must all be true:
//   "flag"          flag is truthy          "!flag"        flag is falsy
//   "flag = value"  equals (also "==")      "flag != value"
//   "flag > 3"      also >=, <, <=          "done:actionId" that action was performed
//   "minutes >= 30" minutes spent on the ticket so far

const OPS = ['>=', '<=', '!=', '==', '=', '>', '<'];
const NAME = /^[\w:.-]+$/;

function parseValue(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  const q = raw.match(/^(['"])(.*)\1$/);
  return q ? q[2] : raw;
}

export function parseCondition(str) {
  const s = String(str).trim();
  if (!s) throw new Error('empty condition');
  for (const op of OPS) {
    const i = s.indexOf(op);
    if (i > 0) {
      const name = s.slice(0, i).trim();
      const raw = s.slice(i + op.length).trim();
      if (!NAME.test(name) || raw === '') throw new Error(`can't read condition "${s}"`);
      return { name, op: op === '==' ? '=' : op, value: parseValue(raw) };
    }
  }
  const neg = s.startsWith('!');
  const name = (neg ? s.slice(1) : s).trim();
  if (!NAME.test(name)) throw new Error(`can't read condition "${s}"`);
  return { name, op: neg ? 'falsy' : 'truthy' };
}

export const asList = (cond) => (cond == null ? [] : Array.isArray(cond) ? cond : [cond]);

// ---------------------------------------------------------------- time

export function parseTime(s, fallback = 540) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
}

// totalMin: minutes since midnight of the day the ticket was opened.
export function formatClock(totalMin) {
  const day = Math.floor(totalMin / 1440);
  const t = ((Math.floor(totalMin) % 1440) + 1440) % 1440;
  let h = Math.floor(t / 60);
  const m = t % 60;
  const ampm = h < 12 ? 'AM' : 'PM';
  h = h % 12 || 12;
  return { day, text: `${h}:${String(m).padStart(2, '0')} ${ampm}` };
}

export function formatDuration(min) {
  min = Math.round(min);
  if (min < 60) return `${min} min`;
  if (min < 1440) {
    const h = Math.floor(min / 60), m = min % 60;
    return m ? `${h} hr ${m} min` : `${h} hr`;
  }
  const d = Math.round((min / 1440) * 10) / 10;
  return `${d} day${d === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------- actions

const minutesOf = (d) => (Number.isFinite(d.minutes) ? d.minutes : 1);
const clueOf = (c) => (typeof c === 'string' ? c : c && c.text ? c.text : null);

function mergeOutcome(action, outcome) {
  const m = { ...action, ...outcome };
  delete m.outcomes;
  delete m.if;
  if (action.set && outcome.set) m.set = { ...action.set, ...outcome.set };
  for (const k of ['props', 'cables']) {
    if (!action[k] || !outcome[k]) continue;
    m[k] = { ...action[k] };
    for (const [id, patch] of Object.entries(outcome[k])) m[k][id] = { ...(action[k][id] || {}), ...patch };
  }
  return m;
}

// All actions by id, and by the thing they belong to ("printer", "client", ...).
export function indexActions(def) {
  const byId = new Map(), byTarget = new Map();
  for (const [target, list] of Object.entries(def.interactions || {})) {
    const arr = [];
    for (const a of list || []) {
      const entry = { ...a, target };
      byId.set(a.id, entry);
      arr.push(entry);
    }
    byTarget.set(target, arr);
  }
  return { byId, byTarget };
}

// Action ids that some condition refers to with "done:".
export function doneRefs(def) {
  const out = new Set();
  const scan = (cond) => {
    for (const c of asList(cond)) {
      const m = /^\s*!?\s*done:([\w.-]+)/.exec(String(c));
      if (m) out.add(m[1]);
    }
  };
  for (const list of Object.values(def.interactions || {})) {
    for (const a of list || []) {
      scan(a.if);
      for (const o of a.outcomes || []) scan(o.if);
    }
  }
  return out;
}

// ---------------------------------------------------------------- the run

export class ScenarioRun {
  constructor(def) {
    this.def = def;
    this.flags = { ...(def.flags || {}) };
    this.minutes = 0;
    this.last = {}; // actionId -> index of the outcome last applied (-1: action has no outcomes)
    this.log = [];
    this.clues = [];
    this.ending = null;
    this.index = indexActions(def);
    this.start = parseTime(def.startTime);
    this._parsed = new Map();
  }

  clone() {
    const r = Object.create(ScenarioRun.prototype);
    Object.assign(r, this);
    r.flags = { ...this.flags };
    r.last = { ...this.last };
    r.log = this.log.slice();
    r.clues = this.clues.slice();
    return r;
  }

  value(name) {
    if (name.startsWith('done:')) return name.slice(5) in this.last;
    if (name === 'minutes') return this.minutes;
    return this.flags[name];
  }

  test(cond) {
    for (const c of asList(cond)) {
      let p = this._parsed.get(c);
      if (!p) {
        p = parseCondition(c);
        this._parsed.set(c, p);
      }
      const v = this.value(p.name);
      let ok;
      switch (p.op) {
        case 'truthy': ok = !!v; break;
        case 'falsy': ok = !v; break;
        case '=': ok = typeof p.value === 'boolean' ? !!v === p.value : v === p.value; break;
        case '!=': ok = typeof p.value === 'boolean' ? !!v !== p.value : v !== p.value; break;
        case '>': ok = Number(v ?? 0) > p.value; break;
        case '>=': ok = Number(v ?? 0) >= p.value; break;
        case '<': ok = Number(v ?? 0) < p.value; break;
        case '<=': ok = Number(v ?? 0) <= p.value; break;
        default: ok = false;
      }
      if (!ok) return false;
    }
    return true;
  }

  // What an action would do right now: the action's own fields merged with the
  // first outcome whose "if" passes. index identifies which outcome that was.
  resolve(action) {
    const outs = action.outcomes;
    if (!outs || !outs.length) return { index: -1, data: action };
    for (let i = 0; i < outs.length; i++) {
      if (outs[i].if == null || this.test(outs[i].if)) return { index: i, data: mergeOutcome(action, outs[i]) };
    }
    return { index: -2, data: action };
  }

  // Doing the same thing twice with the same result costs nothing and changes nothing
  // (it just shows the result again), unless the action says "repeat": true.
  repeats(action, index) {
    return !action.repeat && action.id in this.last && this.last[action.id] === index;
  }

  available(target) {
    const out = [];
    for (const a of this.index.byTarget.get(target) || []) {
      if (a.if != null && !this.test(a.if)) continue;
      const { index, data } = this.resolve(a);
      out.push({ id: a.id, label: a.ask || a.label, ask: !!a.ask, minutes: minutesOf(data), done: this.repeats(a, index) });
    }
    return out;
  }

  hasActions(target) {
    return (this.index.byTarget.get(target) || []).length > 0;
  }

  perform(target, actionId) {
    const a = this.index.byId.get(actionId);
    if (!a || a.target !== target) throw new Error(`No action "${actionId}" on "${target}"`);
    if (this.ending || (a.if != null && !this.test(a.if))) return null;
    const { index, data } = this.resolve(a);
    const repeated = this.repeats(a, index);
    const plan = {
      id: a.id,
      target,
      label: a.ask || a.label,
      ask: a.ask || null,
      repeated,
      minutes: repeated ? 0 : minutesOf(data),
      result: data.result || null,
      say: data.say || null,
      clue: null,
      anim: data.anim || null,
      focus: data.focus ?? null,
      face: data.face || null,
      sound: data.sound || null,
      props: repeated ? null : data.props || null,
      cables: repeated ? null : data.cables || null,
      tag: data.tag || 'neutral',
      lesson: data.lesson || null,
      end: repeated ? null : data.end || null,
    };
    if (repeated) return plan;
    const at = this.minutes;
    this.minutes += plan.minutes;
    if (data.set) Object.assign(this.flags, data.set);
    this.last[a.id] = index;
    const clue = clueOf(data.clue);
    if (clue && !this.clues.some((c) => c.text === clue)) {
      this.clues.push({ text: clue, at: this.minutes });
      plan.clue = clue;
    }
    this.log.push({ id: a.id, target, label: plan.label, ask: !!a.ask, minutes: plan.minutes, tag: plan.tag, lesson: plan.lesson, at });
    if (plan.end) this.ending = { id: plan.end, ...((this.def.endings || {})[plan.end] || {}) };
    return plan;
  }

  // Clock text for a number of minutes into the ticket (default: now).
  clock(minutes = this.minutes) {
    const { day, text } = formatClock(this.start + minutes);
    return { day, text, days: day };
  }

  summary() {
    const db = this.def.debrief || {};
    const par = Number.isFinite(db.par) ? db.par : null;
    const type = (this.ending && this.ending.type) || 'unfinished';
    const success = type === 'success';
    let detourMinutes = 0;
    for (const e of this.log) if (e.tag === 'detour') detourMinutes += e.minutes;
    let stars = 0;
    if (success) {
      const [three, two] = db.stars || (par ? [par * 2, par * 4] : [Infinity, Infinity]);
      stars = this.minutes <= three ? 3 : this.minutes <= two ? 2 : 1;
    }
    const labels = { 3: 'Sharp eye', 2: 'Got there', 1: 'Scenic route', 0: 'Ticket failed', ...(db.ratings || {}) };
    let deadline = null;
    if (this.def.deadline) {
      const allowed = parseTime(this.def.deadline.time, Infinity) - this.start;
      const met = success && this.minutes <= allowed;
      deadline = { met, text: met ? this.def.deadline.met : this.def.deadline.missed };
    }
    return {
      ending: this.ending,
      type,
      success,
      minutes: this.minutes,
      par,
      stars,
      rating: labels[stars],
      detourMinutes,
      log: this.log,
      clues: this.clues,
      deadline,
    };
  }
}

// ---------------------------------------------------------------- solver
// Fastest-time search (Dijkstra) over the scenario's flag states. Actions that
// set no new flag value, end nothing and aren't named by a "done:" condition
// can't change what is possible, so they're skipped. Returns every ending that
// can be reached, each with its fastest time and the steps that get there.
export function solve(def, { limit = 20000 } = {}) {
  const start = new ScenarioRun(def);
  const relevant = doneRefs(def);
  const keyOf = (r) => {
    const flags = Object.keys(r.flags).sort().map((k) => [k, r.flags[k]]);
    const done = [...relevant].filter((id) => id in r.last).sort().map((id) => [id, r.last[id]]);
    return JSON.stringify([flags, done, r.ending ? r.ending.id : null]);
  };
  const best = new Map([[keyOf(start), 0]]);
  const queue = [{ run: start, path: [] }];
  const endings = new Map();
  let explored = 0;
  while (queue.length && explored < limit) {
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].run.minutes < queue[bi].run.minutes) bi = i;
    const { run, path } = queue.splice(bi, 1)[0];
    explored++;
    if (run.ending) {
      if (!endings.has(run.ending.id)) endings.set(run.ending.id, { type: run.ending.type, minutes: run.minutes, path });
      continue;
    }
    for (const [target, list] of run.index.byTarget) {
      for (const a of list) {
        if (a.if != null && !run.test(a.if)) continue;
        const { index, data } = run.resolve(a);
        if (run.repeats(a, index)) continue;
        const changes = data.set && Object.entries(data.set).some(([k, v]) => run.flags[k] !== v);
        if (!changes && !data.end && !relevant.has(a.id)) continue;
        const next = run.clone();
        next.perform(target, a.id);
        const k = keyOf(next);
        if (best.has(k) && best.get(k) <= next.minutes) continue;
        best.set(k, next.minutes);
        queue.push({ run: next, path: [...path, { target, id: a.id, label: a.ask || a.label, minutes: next.minutes - run.minutes }] });
      }
    }
  }
  return { endings, explored, complete: queue.length === 0 };
}
