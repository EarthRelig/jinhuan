// The online side of the game: the shared high score lists, name entry after a game, and a few
// anonymous numbers about how people play. Everything here is optional: without the server
// (the local dev page, a blocked request) the game simply plays as before.
//
// Nothing is stored in the browser for this and no cookie is set. "returning" is taken from the
// local high score the game keeps anyway.

const API = new URL('api/', document.baseURI).href;
const NAME_MAX = 8;
const fmt = (n) => Math.round(n).toLocaleString('en-US');

// Only the build that is put on the web talks to the server (npm run build:online). The plain build and
// the dev page have no server behind them and must not ask for one.
const ENABLED = import.meta.env.VITE_ONLINE === '1';

async function call(path, body) {
  if (!ENABLED) return null;
  try {
    const res = await fetch(API + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true } : undefined);
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const CSS = `
#board { left: 232px; top: 12px; width: 214px; padding: 10px 12px 11px; font-size: 11.5px; line-height: 1.5; opacity: 0; transition: opacity 0.4s; pointer-events: none; z-index: 2; }
body.hero #board.on { opacity: 1; }
#board h4, #entry h4 { margin: 0 0 4px; font-size: 10px; letter-spacing: 0.16em; color: #ffb454; font-weight: 700; }
#board h4.m { margin-top: 9px; color: #f0f; }
#board ol { list-style: none; margin: 0; padding: 0; }
#board li { display: flex; gap: 6px; white-space: nowrap; }
#board li i { font-style: normal; opacity: 0.5; width: 15px; text-align: right; }
#board li span { flex: 1; overflow: hidden; text-overflow: ellipsis; color: #fff; }
#board li b { color: #7dffb0; font-weight: 600; }
#board .m + ol li b { color: #ff9cf5; }
#board small { display: block; opacity: 0.55; font-size: 10px; margin-top: 2px; }
#board small.tot { opacity: 0.8; margin-top: 9px; padding-top: 7px; border-top: 1px solid rgba(120, 110, 180, 0.25); letter-spacing: 0.05em; line-height: 1.6; }
#board small.tot b { color: #fff; }
@media (max-width: 1180px), (max-height: 520px) { #board { display: none; } }
#entry { left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(340px, calc(100vw - 32px)); box-sizing: border-box; padding: 16px 18px 15px; z-index: 8; text-align: center;
  background: linear-gradient(180deg, rgba(14, 11, 30, 0.96), rgba(8, 7, 18, 0.94)); border: 1px solid rgba(255, 180, 84, 0.5); box-shadow: 0 18px 60px rgba(0, 0, 0, 0.7), 0 0 40px rgba(255, 150, 40, 0.2); display: none; }
#entry.on { display: block; pointer-events: auto; }
#entry input { user-select: text; -webkit-user-select: text; }
#entry .score { font-size: 26px; font-weight: 800; color: #fff; margin: 2px 0 2px; }
#entry p { margin: 4px 0 10px; font-size: 12px; line-height: 1.4; opacity: 0.85; }
#entry input { width: 9.5em; box-sizing: border-box; font: inherit; font-size: 22px; font-weight: 800; letter-spacing: 0.14em; text-align: center; text-transform: uppercase; color: #ffb454;
  background: #05040c; border: 2px solid #3a3550; border-radius: 6px; padding: 7px 6px; outline: none; }
#entry input:focus { border-color: #ffb454; }
#entry .keys { font-size: 10.5px; opacity: 0.6; margin-top: 9px; letter-spacing: 0.04em; }
#entry button { font: inherit; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; margin: 10px 4px 0; padding: 7px 14px; border-radius: 6px; border: 1px solid #5a4a2a; background: #2a1c08; color: #ffb454; cursor: pointer; }
#entry button.quiet { background: none; border-color: #3a3550; color: #b9b4d6; }
`;

export function createOnline({ highScore, isBot, say }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const host = document.getElementById('hud') || document.body;
  const board = document.createElement('div');
  board.id = 'board';
  board.className = 'panel';
  const entry = document.createElement('div');
  entry.id = 'entry';
  entry.className = 'panel';
  host.append(board, entry);

  let online = false;      // the server answered at least once
  let phase = 'attract';
  let startedAt = 0;
  let flips = 0;
  let pending = null;      // the game that may still get a name: {id, token, kind, rank, of, score}
  let entryOpen = false;

  function drawBoard(data) {
    if (!data) return;
    online = true;
    const rows = (list) => list.map((r, i) => `<li><i>${i + 1}</i><span>${r.name}</span><b>${fmt(r.score)}</b></li>`).join('');
    let html = '<h4>HIGH SCORES</h4>';
    html += data.human.length ? `<ol>${rows(data.human.slice(0, 10))}</ol>` : '<small>NOBODY YET. LIKE THE USERS.</small>';
    // the machines get a list of their own, and only once there really are some
    if (data.machine?.length) html += `<h4 class="m">AGENTS &amp; MACHINES</h4><ol>${rows(data.machine.slice(0, 5))}</ol><small>NO HUMANS WERE INVOLVED</small>`;
    const t = data.totals;
    // real numbers, read out by a game that did not expect to have any
    if (t) {
      const now = t.players24 === 0 ? 'NOT EVEN YOU.' : t.players24 === 1 ? 'ONE PERSON. ON PURPOSE.' : t.players24 < 5 ? 'IN ONE DAY. WE CHECKED TWICE.' : 'THIS WAS NOT THE PLAN. NOBODY PANIC.';
      const all = t.games === 0 ? 'WE ARE NOT WORRIED.' : t.players < 10 ? 'ONE OF THEM IS PROBABLY A MUM.' : t.players < 100 ? 'REAL ONES. NOBODY KNOWS HOW THEY FOUND IT.' : 'THE BOARD HAS BEEN INFORMED.';
      html += `<small class="tot">PLAYERS LAST 24 HOURS <b>${fmt(t.players24)}</b><br>${now}<br>GAMES PLAYED <b>${fmt(t.games)}</b> &middot; PLAYERS <b>${fmt(t.players)}</b><br>${all}</small>`;
    }
    board.innerHTML = html;
    board.classList.add('on');
  }
  const refresh = () => call('scores').then(drawBoard);

  function closeEntry() {
    entryOpen = false;
    entry.classList.remove('on');
    entry.innerHTML = '';
    refresh();
  }

  function openEntry(game) {
    pending = game;
    entryOpen = true;
    const machine = game.kind === 'machine';
    entry.innerHTML = `<h4>${machine ? 'AGENTS &amp; MACHINES LIST' : 'HIGH SCORES'}</h4><div class="score">${fmt(game.score)}</div>`
      + `<p>${machine ? 'THAT WAS NOT PLAYED BY A PERSON. RESPECT.<br>IT GOES ON THE MACHINE LIST.' : `PLACE ${game.rank} OF ${game.of}. SIGN YOUR WORK.`}</p>`
      + `<input id="entry-name" maxlength="${NAME_MAX}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="NAME">`
      + '<div><button id="entry-ok">SHIP IT</button><button id="entry-skip" class="quiet">STAY ANONYMOUS</button></div>'
      + `<div class="keys">UP TO ${NAME_MAX} LETTERS &middot; ENTER SAVES &middot; ESC SKIPS</div>`;
    entry.classList.add('on');
    const input = entry.querySelector('#entry-name');
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9 .!?_-]/g, ''); });
    entry.querySelector('#entry-ok').addEventListener('click', submit);
    entry.querySelector('#entry-skip').addEventListener('click', closeEntry);
    setTimeout(() => input.focus(), 50);
  }

  async function submit() {
    const input = entry.querySelector('#entry-name');
    const name = (input?.value || '').trim();
    if (!name || !pending) return closeEntry();
    const game = pending;
    pending = null;
    entry.innerHTML = '<h4>SAVING</h4><p>PUBLISHING. NOBODY WAS NOTIFIED.</p>';
    const res = await call('name', { id: game.id, token: game.token, name });
    if (res?.ok) drawBoard(res);
    entry.innerHTML = res?.ok ? `<h4>SAVED</h4><div class="score">${res.name}</div><p>${fmt(game.score)} IS ON THE LIST.</p>` : '<h4>NOT SAVED</h4><p>THE SERVER SAID NO. IT DID NOT SAY WHY.</p>';
    setTimeout(() => { if (!pending) closeEntry(); }, 1800);
  }

  // While the name box is open the keyboard belongs to it: the game must not see Space, Shift or Enter.
  const FLIP_KEYS = new Set(['ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'KeyZ', 'KeyM']);
  for (const type of ['keydown', 'keyup']) {
    window.addEventListener(type, (e) => {
      if (!entryOpen) {
        if (type === 'keydown' && !e.repeat && FLIP_KEYS.has(e.code)) flips++;
        return;
      }
      e.stopImmediatePropagation();
      if (type !== 'keydown') return;
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeEntry(); }
    }, true);
  }
  window.addEventListener('pointerdown', (e) => { if (!entryOpen && e.pointerType !== 'mouse') flips++; }, true);

  let last = null;         // the game state, as of the latest frame
  let run = '';            // names this one game, so a report sent when the tab was hidden can be replaced later

  const statsOf = (S) => {
    const st = S.stats || {};
    return {
      apps: S.apps || 0, users: S.users || 0, rank: S.level || 0, reviews: S.reviews || 0, ball: S.ball || 0,
      modes: (st.modesWon || 0) + (st.modesFailed || 0), modesWon: st.modesWon || 0, jackpots: st.jackpots || 0, nights: st.nights || 0, tilts: st.tilts || 0, finale: st.wizards || 0, upgrades: st.upgrades || 0,
      flips, bot: isBot() ? 1 : 0, webdriver: navigator.webdriver ? 1 : 0,
      touch: matchMedia('(pointer: coarse)').matches ? 1 : 0, w: innerWidth, h: innerHeight,
      returning: highScore() > S.score ? 1 : 0,
    };
  };
  // Most people close the tab in the middle of a game. Say how far they got, so the numbers on
  // how people play are not only about the few who lose their last ball. If they come back and
  // play on, a later report for the same game replaces this one.
  const leave = () => {
    if (!last || !run || !startedAt) return;
    call('quit', { run, score: last.score || 0, duration: (performance.now() - startedAt) / 1000, stats: statsOf(last) });
  };
  window.addEventListener('pagehide', () => { if (phase === 'play') leave(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && phase === 'play') leave(); });

  call('visit', { returning: highScore() > 0 }).then((r) => { online = online || !!r; });
  refresh();
  setInterval(() => { if (phase === 'attract' && !document.hidden) refresh(); }, 60000);

  return {
    get typing() { return entryOpen; },
    // called every frame with the game state; acts on the moment a game starts or ends
    update(S) {
      last = S;
      if (S.phase === phase) return;
      const was = phase;
      phase = S.phase;
      if (phase === 'play' && (was === 'attract' || was === 'over')) {
        startedAt = performance.now();
        flips = 0;
        run = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now();
        closeEntry();
        pending = null;
        // other people playing in the last day is news: say so on the display a few seconds into the ball
        call('start', { returning: highScore() > 0 }).then(() => call('scores')).then((data) => {
          const others = (data?.totals?.players24 || 1) - 1;
          if (!say || others < 1 || phase !== 'play') return;
          const lines = others === 1
            ? ['ONE OTHER PERSON PLAYED THIS TODAY', 'A REAL ONE. WE DO NOT KNOW WHY EITHER.']
            : [`${others} OTHER PEOPLE PLAYED THIS IN THE LAST DAY`, others < 5 ? 'THAT IS MORE USERS THAN ALL YOUR APPS HAVE.' : 'SOMETHING HAS GONE WRONG. OR RIGHT. HARD TO SAY.'];
          setTimeout(() => phase === 'play' && say(lines[0], lines[1], 4, 2), 6000);
        });
      }
      if (was === 'play' && phase === 'attract') leave();
      if (phase === 'over') {
        const stats = statsOf(S);
        const score = S.score;
        call('end', { run, score, duration: (performance.now() - startedAt) / 1000, stats }).then((res) => {
          if (!res?.token) return;
          online = true;
          // the autopilot does not type; a person gets the name box if the game is still on the result
          if (!isBot() && score > 0 && (phase === 'over' || phase === 'attract')) openEntry({ ...res, score });
          else refresh();
        });
      }
    },
  };
}
