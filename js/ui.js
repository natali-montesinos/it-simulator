// Everything drawn in HTML on top of the 3D view: HUD, action menu, dialog
// box, notebook, ticket, ending and debrief screens.
import { formatDuration, parseTime } from './scenario.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TAG_LABEL = { key: 'Key step', check: 'Good check', detour: 'Detour', bonus: 'Bonus', neutral: '' };
const SCREENS = ['s-title', 's-ticket', 's-notes', 's-pause', 's-end', 's-debrief'];

function costClass(min) {
  return min >= 60 ? 'huge' : min >= 10 ? 'big' : '';
}

export class UI {
  constructor(sfx) {
    this.sfx = sfx;
    this.handlers = {};
    this.labels = [];
    this.menuOpen = false;
    this.prompt = null;
    $('btn-notes').onclick = () => this.handlers.notes?.();
    $('btn-look').onclick = () => this.handlers.look?.();
    $('btn-menu').onclick = () => this.handlers.pause?.();
    $('hud-ticket').onclick = () => this.handlers.ticket?.();
    $('am-close').onclick = () => {
      this.sfx.click();
      this.closeMenu();
    };
    for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => this.hide(b.closest('.screen').id);
    $('dialog').onclick = () => this.dialogAdvance?.();
    $('dialog-catch').onclick = () => this.dialogAdvance?.();
    for (const id of ['t-sound', 'p-sound']) {
      $(id).onclick = () => {
        this.sfx.unlock();
        this.sfx.setMuted(!this.sfx.muted);
        this.syncSound();
        this.sfx.click();
      };
    }
    this.syncSound();
  }

  on(name, fn) {
    this.handlers[name] = fn;
  }

  show(id) {
    $(id).classList.remove('hidden');
  }

  hide(id) {
    $(id).classList.add('hidden');
  }

  isOpen(id) {
    return !$(id).classList.contains('hidden');
  }

  hideAll() {
    for (const id of SCREENS) this.hide(id);
    this.hide('hud');
    this.closeMenu(true);
    this.clearLabels();
    this.tip(null);
    this.kbdPrompt(null);
    $('toasts').innerHTML = '';
  }

  syncSound() {
    const t = `Sound: ${this.sfx.muted ? 'Off' : 'On'}`;
    $('t-sound').textContent = this.sfx.muted ? '🔇 Sound off' : '🔊 Sound on';
    $('p-sound').textContent = t;
  }

  error(msg) {
    const e = $('error');
    e.innerHTML = `<b>Something went wrong.</b><br>${esc(msg)}`;
    e.classList.remove('hidden');
  }

  // Returns true when the UI used the key (so the game should ignore it).
  handleKey(e) {
    const k = e.key;
    if (this.isOpen('dialog')) {
      if (k === 'Enter' || k === ' ' || k === 'e' || k === 'E' || k === 'Escape') {
        e.preventDefault();
        this.dialogAdvance?.();
      }
      return true;
    }
    if (this.isOpen('s-ticket')) {
      if (k === 'Enter' || k === ' ' || k === 'Escape') {
        e.preventDefault();
        $('tk-go').click();
      }
      return true;
    }
    if (this.isOpen('s-notes')) {
      if (k === 'Escape' || k === 'n' || k === 'N') this.hide('s-notes');
      return true;
    }
    if (this.isOpen('s-pause')) {
      if (k === 'Escape') $('p-resume').click();
      return true;
    }
    if (SCREENS.some((id) => this.isOpen(id))) return true;
    if (this.menuOpen) {
      if (k === 'Escape') {
        this.closeMenu();
        return true;
      }
      const n = parseInt(k, 10);
      const items = $('am-list').querySelectorAll('button');
      if (n >= 1 && n <= items.length) {
        items[n - 1].click();
        return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------ title

  title(list, { onPick, best }) {
    const box = $('scenario-list');
    box.innerHTML = '';
    for (const s of list) {
      const b = document.createElement('button');
      b.className = 'scenario';
      const rec = best(s.id);
      const diff = Math.max(1, Math.min(3, s.difficulty || 1));
      b.innerHTML = `<div class="sc-icon">${esc(s.icon || '🛠️')}</div>
        <div class="sc-body">
          <div class="sc-title">${esc(s.title)}</div>
          <div class="sc-sum">${esc(s.summary || '')}</div>
          <div class="sc-meta"><span class="diff" title="Difficulty">${'●'.repeat(diff)}${'○'.repeat(3 - diff)}</span>${
            rec ? `<span class="best">Best: <span class="gold">${'★'.repeat(rec.stars)}</span>${'☆'.repeat(3 - rec.stars)} · ${formatDuration(rec.minutes)}</span>` : ''
          }</div>
        </div>
        <div class="sc-go">Start</div>`;
      b.onclick = () => {
        this.sfx.unlock();
        this.sfx.click();
        onPick(s);
      };
      box.appendChild(b);
    }
    this.show('s-title');
  }

  // ------------------------------------------------------------ ticket

  fillTicket(def) {
    const t = def.ticket || {};
    $('tk-num').textContent = t.number || '';
    const pri = t.priority || 'Normal';
    $('tk-pri').textContent = pri;
    $('tk-pri').className = `pill pri-${pri.toLowerCase()}`;
    $('tk-from').textContent = t.from || def.client?.name || '';
    $('tk-opened').textContent = t.opened || '';
    $('tk-subject').textContent = t.subject || def.title || '';
    $('tk-body').textContent = t.body || '';
    $('tk-goal').textContent = def.goal || 'Find out what is really wrong and fix it. Everything you do costs time on the clock.';
  }

  ticket(def) {
    this.fillTicket(def);
    $('tk-go').textContent = def.ticket?.button || 'Head over →';
    $('s-ticket').classList.remove('reread');
    this.show('s-ticket');
    return new Promise((res) => {
      $('tk-go').onclick = () => {
        this.sfx.unlock();
        this.sfx.click();
        this.hide('s-ticket');
        res();
      };
    });
  }

  showTicket(def) {
    this.closeMenu();
    this.fillTicket(def);
    $('tk-go').textContent = 'Back to work';
    $('s-ticket').classList.add('reread');
    $('tk-go').onclick = () => {
      this.sfx.click();
      this.hide('s-ticket');
    };
    this.show('s-ticket');
  }

  // ------------------------------------------------------------ HUD

  hud(def, run) {
    $('hud-ticket-text').textContent = [def.ticket?.number, def.ticket?.subject || def.title].filter(Boolean).join(' · ');
    this.deadline = def.deadline ? parseTime(def.deadline.time, null) : null;
    $('clock-due').classList.toggle('hidden', this.deadline == null);
    $('clock-due').textContent = def.deadline?.label || '';
    this.setClock(run, run.minutes);
    this.setNotes(0);
    this.show('hud');
  }

  setClock(run, m) {
    const c = run.clock(m);
    $('clock-time').textContent = c.text;
    $('clock-day').textContent = c.day ? `+${c.day} day${c.day > 1 ? 's' : ''}` : '';
    $('clock-sub').textContent = `${formatDuration(Math.round(m))} on this ticket`;
    if (this.deadline != null) {
      const late = run.start + m > this.deadline;
      $('clock-due').classList.toggle('late', late);
      if (late) $('clock-due').textContent = run.def.deadline?.lateLabel || 'Deadline missed';
    }
  }

  advanceClock(run, minutes, onTick) {
    const to = run.minutes, from = to - minutes;
    const pop = $('clock-pop');
    pop.textContent = `+${formatDuration(minutes)}`;
    pop.className = '';
    void pop.offsetWidth;
    pop.className = `show ${costClass(minutes)}`;
    const dur = Math.min(1900, 350 + Math.log2(1 + minutes) * 230);
    const t0 = performance.now();
    return new Promise((res) => {
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / dur);
        const m = from + (to - from) * (1 - Math.pow(1 - k, 3));
        this.setClock(run, m);
        onTick?.(m);
        if (k < 1) requestAnimationFrame(step);
        else res();
      };
      step();
    });
  }

  setNotes(n) {
    const b = $('notes-badge');
    b.textContent = n;
    b.classList.toggle('hidden', !n);
  }

  clue(text, count) {
    this.setNotes(count);
    const b = $('btn-notes');
    b.classList.remove('bump');
    void b.offsetWidth;
    b.classList.add('bump');
    this.toast(`<span class="ico">📝</span> <span><b>Noted:</b> ${esc(text)}</span>`, { kind: 'clue', ms: 3600 });
  }

  openNotes(run, def) {
    if (!run) return;
    this.closeMenu();
    $('notes-ticket').innerHTML = `<b>${esc(def.ticket?.subject || def.title)}</b><br>${esc(def.ticket?.body || '')}`;
    const ol = $('notes-list');
    ol.innerHTML = '';
    for (const c of run.clues) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="t">${run.clock(c.at).text}</span><span>${esc(c.text)}</span>`;
      ol.appendChild(li);
    }
    $('notes-empty').classList.toggle('hidden', run.clues.length > 0);
    this.show('s-notes');
  }

  pause({ onRestart, onQuit }) {
    this.syncSound();
    $('p-resume').onclick = () => {
      this.sfx.click();
      this.hide('s-pause');
    };
    $('p-restart').onclick = () => {
      this.sfx.click();
      this.hide('s-pause');
      onRestart();
    };
    $('p-quit').onclick = () => {
      this.sfx.click();
      this.hide('s-pause');
      onQuit();
    };
    this.show('s-pause');
  }

  // ------------------------------------------------------------ action menu

  openMenu({ title, subtitle, items, onPick, onClose, side = null }) {
    this.menuOnClose = onClose;
    $('action-menu').classList.toggle('side-left', side === 'left');
    $('action-menu').classList.toggle('side-right', side === 'right');
    $('am-title').textContent = title;
    $('am-sub').textContent = subtitle || '';
    $('am-sub').classList.toggle('hidden', !subtitle);
    const list = $('am-list');
    list.innerHTML = '';
    items.forEach((it, i) => {
      const b = document.createElement('button');
      b.className = `am-item${it.done ? ' done' : ''}${it.ask ? ' ask' : ''}`;
      const cost = it.done ? '<span class="cost done" title="Already done: looking again is free">✓ done</span>' : `<span class="cost ${costClass(it.minutes)}">${formatDuration(it.minutes)}</span>`;
      b.innerHTML = `<span class="k">${i + 1}</span><span class="lbl">${it.ask ? '<span class="q">“</span>' : ''}${esc(it.label)}${it.ask ? '<span class="q">”</span>' : ''}</span>${cost}`;
      b.onclick = () => {
        this.sfx.click();
        onPick(it.id);
      };
      list.appendChild(b);
    });
    if (!items.length) list.innerHTML = '<div class="am-empty">Nothing to do here right now.</div>';
    $('action-menu').classList.toggle('talk', /^Talk/.test(title));
    this.show('action-menu');
    this.menuOpen = true;
  }

  closeMenu(silent = false) {
    if (!this.menuOpen) return;
    this.hide('action-menu');
    this.menuOpen = false;
    const cb = this.menuOnClose;
    this.menuOnClose = null;
    if (cb) cb(silent);
  }

  // ------------------------------------------------------------ dialog

  dialog({ kind = 'narration', name = '', text = '', prompt = null, voice = 1, repeated = false }) {
    return new Promise((resolve) => {
      const d = $('dialog');
      d.className = `dialog ${kind}${repeated ? ' repeated' : ''}`;
      $('dlg-name').textContent = kind === 'speech' ? name : repeated ? 'Again' : '';
      $('dlg-name').classList.toggle('hidden', !(kind === 'speech' || repeated));
      $('dlg-prompt').textContent = prompt ? `You: “${prompt}”` : '';
      $('dlg-prompt').classList.toggle('hidden', !prompt);
      const span = $('dlg-text');
      span.textContent = '';
      $('dlg-hint').classList.remove('ready');
      this.show('dialog');
      this.show('dialog-catch');
      const speed = kind === 'speech' ? 48 : 60;
      const t0 = performance.now();
      let shown = 0, typing = true, raf = 0;
      const finish = () => {
        typing = false;
        cancelAnimationFrame(raf);
        span.textContent = text;
        $('dlg-hint').classList.add('ready');
      };
      const tick = () => {
        const n = Math.min(text.length, Math.floor(((performance.now() - t0) / 1000) * speed));
        if (n !== shown) {
          if (kind === 'speech' && Math.floor(n / 3) !== Math.floor(shown / 3) && text[n - 1] !== ' ') this.sfx.blip(voice);
          shown = n;
          span.textContent = text.slice(0, n);
        }
        if (n >= text.length) finish();
        else raf = requestAnimationFrame(tick);
      };
      this.dialogAdvance = () => {
        if (typing) {
          finish();
          return;
        }
        this.dialogAdvance = null;
        this.hide('dialog');
        this.hide('dialog-catch');
        resolve();
      };
      tick();
    });
  }

  // ------------------------------------------------------------ small bits

  toast(html, { kind = '', ms = 2600 } = {}) {
    const d = document.createElement('div');
    d.className = `toast ${kind}`;
    d.innerHTML = html;
    $('toasts').appendChild(d);
    requestAnimationFrame(() => d.classList.add('show'));
    setTimeout(() => {
      d.classList.remove('show');
      setTimeout(() => d.remove(), 400);
    }, ms);
  }

  tip(text, x = 0, y = 0) {
    const t = $('tip');
    if (!text) {
      if (!t.classList.contains('hidden')) t.classList.add('hidden');
      return;
    }
    if (t.textContent !== text) t.textContent = text;
    t.style.transform = `translate(${Math.round(x + 16)}px, ${Math.round(y + 18)}px)`;
    t.classList.remove('hidden');
  }

  kbdPrompt(html) {
    if (html === this.prompt) return;
    this.prompt = html;
    const p = $('kbd-prompt');
    p.innerHTML = html || '';
    p.classList.toggle('hidden', !html);
  }

  showLabels(items, ms = 3000) {
    this.clearLabels();
    const box = $('labels');
    this.labels = items.map((it) => {
      const el = document.createElement('div');
      el.className = 'label';
      el.textContent = it.text;
      box.appendChild(el);
      return { el, pos: it.pos };
    });
    document.body.classList.add('labelled');
    clearTimeout(this.labelT);
    this.labelT = setTimeout(() => this.clearLabels(), ms);
  }

  clearLabels() {
    for (const l of this.labels) l.el.remove();
    this.labels = [];
    document.body.classList.remove('labelled');
  }

  updateLabels(camera, w, h) {
    for (const l of this.labels) {
      const v = l.pos.clone().project(camera);
      l.el.style.display = v.z < 1 ? '' : 'none';
      l.el.style.transform = `translate(${Math.round((v.x * 0.5 + 0.5) * w)}px, ${Math.round((-v.y * 0.5 + 0.5) * h)}px) translate(-50%, -100%)`;
    }
  }

  // ------------------------------------------------------------ ending + debrief

  ending(sum) {
    const e = sum.ending || {};
    $('s-end').classList.toggle('win', sum.success);
    $('s-end').classList.toggle('lose', !sum.success);
    $('end-icon').textContent = sum.success ? '✓' : '✕';
    $('end-title').textContent = e.title || (sum.success ? 'Ticket resolved' : 'Ticket closed');
    $('end-text').textContent = e.text || '';
    const dl = $('end-deadline');
    dl.textContent = sum.deadline?.text || '';
    dl.className = `deadline ${sum.deadline ? (sum.deadline.met ? 'met' : 'missed') : 'hidden'}`;
    this.hide('hud');
    this.show('s-end');
    return new Promise((res) => {
      $('end-go').onclick = () => {
        this.sfx.click();
        this.hide('s-end');
        res();
      };
    });
  }

  debrief(sum, def, run, { onReplay, onMenu }) {
    const db = def.debrief || {};
    $('db-title').textContent = sum.success ? sum.rating : 'Ticket failed';
    $('db-stars').innerHTML = [1, 2, 3].map((i) => `<span class="${i <= sum.stars ? 'on' : ''}">★</span>`).join('');
    $('db-time').textContent = formatDuration(sum.minutes);
    $('db-par').textContent = sum.par != null ? formatDuration(sum.par) : '–';
    $('db-detour').textContent = formatDuration(sum.detourMinutes);
    $('db-detour').parentElement.classList.toggle('bad', sum.detourMinutes > 0);
    const dl = $('db-deadline');
    dl.textContent = sum.deadline?.text || '';
    dl.className = `deadline ${sum.deadline ? (sum.deadline.met ? 'met' : 'missed') : 'hidden'}`;

    const path = $('db-path');
    path.innerHTML = '';
    for (const e of sum.log) {
      const li = document.createElement('li');
      li.className = `tag-${e.tag}`;
      li.innerHTML = `<div class="row"><span class="time">${run.clock(e.at).text}</span><span class="what">${e.ask ? '💬 ' : ''}${esc(e.label)}</span><span class="cost ${costClass(e.minutes)}">+${formatDuration(e.minutes)}</span></div>${
        TAG_LABEL[e.tag] ? `<span class="tag">${TAG_LABEL[e.tag]}</span>` : ''
      }${e.lesson ? `<div class="lesson">${esc(e.lesson)}</div>` : ''}`;
      path.appendChild(li);
    }
    if (!sum.log.length) path.innerHTML = '<li class="muted">You didn\'t do anything.</li>';

    const expert = $('db-expert');
    expert.innerHTML = '';
    for (const step of db.expertPath || []) {
      const s = typeof step === 'string' ? { step } : step;
      const li = document.createElement('li');
      li.innerHTML = `<div class="row"><span class="what">${esc(s.step)}</span>${s.minutes != null ? `<span class="cost">${formatDuration(s.minutes)}</span>` : ''}</div>${s.why ? `<div class="why">${esc(s.why)}</div>` : ''}`;
      expert.appendChild(li);
    }
    $('db-expert-wrap').classList.toggle('hidden', !(db.expertPath || []).length);
    const tk = $('db-takeaways');
    tk.innerHTML = (db.takeaways || []).map((t) => `<li>${esc(t)}</li>`).join('');
    $('db-takeaways-wrap').classList.toggle('hidden', !(db.takeaways || []).length);

    $('db-replay').onclick = () => {
      this.sfx.click();
      this.hide('s-debrief');
      onReplay();
    };
    $('db-menu').onclick = () => {
      this.sfx.click();
      this.hide('s-debrief');
      onMenu();
    };
    this.show('s-debrief');
    $('s-debrief').scrollTop = 0;
  }
}
