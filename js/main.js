// Boot: read scenarios/index.json, show the title screen with the room behind
// it, and start whichever scenario is picked. Link straight to one with
// ?scenario=<id> (for example index.html?scenario=printer-wont-print).
import { Game } from './game.js';
import { UI } from './ui.js';
import { Sfx } from './sfx.js';

const sfx = new Sfx();
const ui = new UI(sfx);

function best(id) {
  try {
    return JSON.parse(localStorage.getItem(`itsim-best:${id}`));
  } catch (_) {
    return null;
  }
}

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Couldn't load ${url} (HTTP ${res.status}).`);
  try {
    return await res.json();
  } catch (e) {
    throw new Error(`${url} isn't valid JSON: ${e.message}`);
  }
}

async function boot() {
  if (location.protocol === 'file:') {
    ui.error('Open this through a web server, not as a file. In this folder run:  python3 -m http.server 8000  then visit http://localhost:8000');
    return;
  }
  const game = new Game({ canvas: document.getElementById('view'), ui, sfx });
  window.ITSim = game; // handy for debugging and automated checks

  const index = await getJSON('scenarios/index.json');
  const list = [];
  for (const file of index.scenarios || []) {
    const def = await getJSON(`scenarios/${file}`);
    list.push({ ...def, file });
  }
  if (!list.length) throw new Error('scenarios/index.json lists no scenarios.');

  let current = null;
  const play = async (s) => {
    if (current !== s.file) {
      await game.load(`scenarios/${s.file}`);
      current = s.file;
    }
    history.replaceState(null, '', `?scenario=${encodeURIComponent(s.id)}`);
    game.start();
  };
  const showTitle = () => {
    history.replaceState(null, '', location.pathname);
    ui.title(list, { onPick: (s) => play(s), best });
  };
  game.onQuit = showTitle;

  const wanted = new URLSearchParams(location.search).get('scenario');
  const direct = wanted && list.find((s) => s.id === wanted);
  await game.load(`scenarios/${(direct || list[0]).file}`);
  current = (direct || list[0]).file;
  if (direct) {
    game.attract();
    play(direct);
  } else {
    game.attract();
    showTitle();
  }
}

boot().catch((e) => {
  console.error(e);
  ui.error(e.message || String(e));
});
