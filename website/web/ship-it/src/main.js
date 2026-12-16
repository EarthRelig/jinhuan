import RAPIER from '@dimforge/rapier2d-compat';
import { createSim, DT } from './sim.js';
import { createGame, MODES, LEVELS, AI_NAME } from './game.js';
import { createView } from './view.js';
import { createAudio } from './audio.js';
import { createDmd } from './dmd.js';
import { createOnline } from './online.js';

await RAPIER.init();
const sim = createSim(RAPIER);
const audio = createAudio();
const el = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const dmd = createDmd(el('dmd-canvas'));

const HS_KEY = 'shipit.highscore';
let highScore = 0;
try {
  highScore = Number(localStorage.getItem(HS_KEY)) || 0;
} catch {}

// The rules ask for one exact line of a voice cue (so the display can caption
// it). audio.voice() picks a line at random, so the pick is pinned for the
// length of that one call. `said` mirrors the engine's own "not the same line
// twice" memory, which would otherwise swap the line for its neighbour.
let voLines = {};
let manifest = 'loading'; // loading | ok | missing
fetch(new URL('audio/manifest.json', document.baseURI)).then((r) => r.json()).then((m) => {
  voLines = m.vo || {};
  manifest = 'ok';
}).catch(() => (manifest = 'missing'));
const said = new Map();
function speak(cue, pri, index) {
  const n = voLines[cue]?.length || 0;
  // A cue that has no recording yet stays silent. It must not reach the sound engine,
  // which would hold every other voice line back while it waits for a file that is not there.
  if (!n) return manifest === 'missing' ? audio.voice(cue, pri, index) : false;
  if (index === undefined) index = (said.get(cue) ?? -1) < 0 ? Math.floor(Math.random() * n) : (said.get(cue) + 1 + Math.floor(Math.random() * (n - 1))) % n;
  if (index >= n || (n > 1 && said.get(cue) === index)) return false;
  const random = Math.random;
  Math.random = () => (index + 0.5) / n;
  let playing = false;
  try {
    playing = audio.voice(cue, pri, index);
  } finally {
    Math.random = random;
  }
  if (playing) said.set(cue, index);
  return playing;
}

let view = null;
const game = createGame(sim, {
  // who: '' | 'ci' | 'pm' | 'reviewer' | 'mum' | 'ai' (which voice the line belongs to; the display may dress it)
  // a phone has no Space bar: the start line on the display says tap there
  say: (main, sub, seconds, pri, fx, who) => dmd.say(main, sub === 'PRESS SPACE TO START VIBING' && document.body.classList.contains('touch') ? 'TAP TO START VIBING' : sub, seconds, pri, fx, who),
  sfx: (name, value) => audio.play(name, value),
  voice: speak,
  voiceCount: (cue) => voLines[cue]?.length || 0,
  show: (name) => view?.show(name),
  gameOver(score) {
    if (score <= highScore) return false;
    highScore = score;
    try {
      localStorage.setItem(HS_KEY, String(score));
    } catch {}
    return true;
  },
});
const S = game.state;
view = createView(sim, game);

// The page (index.html) is drawn by someone else and may still show the older
// layout. Everything below finds its element by id and skips what is not there,
// and adds the rows the rules need (rank, apps shipped, users) when the page has none.
function hudRow(id, label, afterEl) {
  if (el(id) || !afterEl) return el(id)?.parentElement;
  const row = document.createElement('div');
  row.innerHTML = `${label} <b id="${id}"></b>`;
  afterEl.after(row);
  return row;
}
{
  const ballRow = el('ball')?.parentElement;
  hudRow('users', 'Users', hudRow('apps', 'Apps shipped', hudRow('level', 'Rank', ballRow)));
  // one line per mode, named after the modes the rules actually have
  const modes = el('modes');
  MODES.forEach((mo, i) => {
    let span = el(`mode-${i}`);
    if (!span && modes) {
      span = document.createElement('span');
      span.id = `mode-${i}`;
      modes.append(' ', span);
    }
    if (span) span.textContent = mo.name;
  });
  // the meter under the session numbers fills towards bedtime (it used to be about coffee)
  const meterTitle = el('coffee')?.previousElementSibling;
  if (meterTitle && /caffeine/i.test(meterTitle.textContent)) meterTitle.textContent = 'BEDTIME';
  // the how-to text: replaced only while the page still explains the older rules
  const help = el('help');
  const howTo = help && [...help.querySelectorAll('h4')].at(-1);
  if (howTo && /rubber duck|caffeine/i.test(help.textContent)) {
    while (howTo.nextSibling) howTo.nextSibling.remove();
    howTo.after(...[
      'Every shot ships an app. Nothing brings a user.',
      'When somebody clicks your link, shoot either orbit (the sign-up page), then hit the REAL USER target before they leave. Hit it again to keep them.',
      'Spell SHIP IT, then shoot the Prompt Box and type something. Three modes and the AI does something big.',
      'PUBLISH ramp three times and you go ULTRA (multiball). Every agent burns tokens. LAUNCH ramp up the middle for hype.',
      'Spin the spinners until bedtime, shoot the hammock, and let the agents work overnight.',
      'F-I-X and Y-E-S on the walls: "fix it" and "yes to all".',
    ].flatMap((text) => [text, document.createElement('br')]));
  }
}
// Round 3: TODAY'S LAUNCH (three small goals per ball) and the shot chain get a place in the side panel.
// The page may bring its own elements with these ids (launch-list, chain); otherwise they are added under Agents.
{
  const anchor = el('agents')?.parentElement || el('ball')?.parentElement;
  if (!el('chain')) hudRow('chain', 'Chain', anchor);
  // round 6: the reviews of the anti-AI crowd, as one more plain row (the page may bring its own #reviews;
  // the label 'MOSTLY NEGATIVE (NOBODY HAS PLAYED IT)' is S.reviewsLabel, shown as the row's tooltip here)
  if (!el('reviews')) hudRow('reviews', 'Reviews', el('chain')?.parentElement || anchor);
  if (!el('launch-list') && anchor) {
    const box = document.createElement('div');
    box.style.display = 'block';
    box.innerHTML = '<div id="launch-title" style="display:block;margin-top:8px;opacity:.7;letter-spacing:.08em">TODAY\'S LAUNCH</div><div id="launch-list" style="display:block"></div><div id="launch-hint" style="display:block;opacity:.75;font-size:.85em;min-height:2.6em"></div>';
    (el('chain')?.parentElement || anchor).after(box);
  }
}
// Round 5: what an app is worth (it falls while nobody uses them) sits right under the apps-per-user line,
// and the one headline objective replaces the launch hint. The page may bring its own #app-value and #headline.
if (!el('app-value') && el('ratio')) {
  const row = document.createElement('div');
  row.id = 'app-value-row';
  row.innerHTML = 'APP VALUE <b id="app-value">100%</b>';
  (el('rush-bar') || el('ratio').parentElement).after(row);
}
// writes only when the text changed, so the page is not touched every frame for nothing
const shown = new Map();
const set = (id, text) => {
  if (shown.get(id) === text) return;
  shown.set(id, text);
  if (el(id)) el(id).textContent = text;
};
let launchKey = '';
function updateLaunch() {
  const list = S.launchList;
  const key = S.phase === 'attract' ? '' : list.items.map((it) => `${it.done ? 'x' : ' '}${it.text}`).join('|');
  if (key !== launchKey && el('launch-list')) {
    launchKey = key;
    el('launch-list').replaceChildren(...list.items.filter(() => key).map((it) => {
      const row = document.createElement('div');
      row.className = it.done ? 'done' : '';
      row.textContent = `${it.done ? '[x]' : '[ ]'} ${it.text}`;
      row.style.cssText = `display:block;font-size:.85em;${it.done ? 'opacity:.55;text-decoration:line-through' : ''}`;
      return row;
    }));
  }
  // ONE objective: the headline of the rules (S.guide), whatever kind it is
  const head = S.paused ? 'PAUSED: P OR ESC TO GO ON' : S.phase === 'play' && S.guide ? (S.guide.kind === 'list' ? `NEXT: ${S.guide.hint}` : `NOW: ${S.headline}`) : '';
  set(el('headline') ? 'headline' : 'launch-hint', head);
  if (el('headline')) set('launch-hint', '');
  const sat = S.saturation;
  set('app-value', S.phase === 'attract' ? '100%' : sat.text);
  const valueRow = el('app-value')?.parentElement;
  if (valueRow) {
    const cls = S.phase !== 'attract' && sat.low ? 'low' : '';
    if (shown.get('app-value-class') !== cls) {
      shown.set('app-value-class', cls);
      valueRow.classList.toggle('low', !!cls);
      // red as it falls; the page may style .low itself, this is the fallback
      el('app-value').style.color = cls ? '#ff5a6e' : '';
      if (el('ratio')) el('ratio').style.color = cls ? '#ff5a6e' : '';
    }
  }
  // the score multiplier chip says so when it is as high as it goes (the picture writes X5.25 there otherwise)
  if (S.multMax && el('mult')) el('mult').textContent = `MAX X${S.multCap}`;
  const ch = S.chain;
  set('chain', S.again > 0 && ch.left <= 0 ? `DOUBLE PAY: ${S.again} SHOTS` : ch.left > 0 ? `X${ch.count}  ${'#'.repeat(Math.ceil((ch.left / ch.time) * 8)).padEnd(8, '.')}` : '-');
}

function updateHud(dt) {
  const sleeping = S.overnight > 0;
  dmd.update(dt, {
    phase: S.phase, score: S.score, ball: Math.min(S.ball, 3), bonusX: S.bonusX, status: game.status(), highScore,
    progress: S.choosing ? Math.min(1, S.choosing.left / S.choosing.time) : S.mode ? Math.max(0, S.mode.left / S.mode.time) : S.takeover ? Math.max(0, Math.min(1, S.takeover.left / S.takeover.time)) : S.rush ? S.ratio.rush : sleeping ? S.overnight / game.NIGHT : S.userLit ? S.userLeft / S.userWindow : 0,
    level: S.level, levelName: S.levelName, levelNext: S.levelNext, levelProgress: S.levelProgress,
    apps: S.apps, users: S.users, usersLabel: game.usersLabel(), lastApp: S.lastApp, userLit: S.userLit,
    sleepy: S.sleepy, bedLit: S.bedLit, overnight: S.overnight, clock: S.clock,
    jackpot: S.multiball ? S.jackpot : 0, superLit: S.superLit, lit: S.lit, choosing: S.choosing,
    // round 2: the finale countdown, the sign-up page, the credits meter, the money and who is talking
    wizardLeft: S.wizardLeft, wizardAt: S.wizardAt, played: S.played.size, signupLit: S.signupLit, userBack: S.userBack?.who || '',
    credits: S.credits, planName: S.planName, spent: S.spent, revenue: S.revenue, leak: S.leak, mult: S.mult, speaker: S.speaker.who, apology: S.apology,
    // round 3: the shot chain (count 0..5, left/time seconds), double-pay shots, the launch list and its next shot, the post's one save, the game's quirk
    chain: S.chain, again: S.again, againLit: S.againLit, againHold: S.againHold, launchList: S.launchList, guide: S.guide, postUsed: S.postUsed, quirk: S.quirk,
    // round 4: apps per user as the rules see it, the rush, the takeover, rewritten rules and broken shots
    ratio: S.ratio, rush: S.rush, takeover: S.takeover, rewrites: S.rewrites, broken: S.broken,
    // round 6: the token meter of ULTRA MODE, the news ticker, the crowd, downloads, a second go at a mode, the AI tag
    tokens: S.tokens, ultra: S.ultra, news: S.news, reviews: S.reviews, reviewsLabel: S.reviewsLabel, downloads: S.downloads, retry: S.retry, tag: S.tag,
  });
  updateLaunch();
  updateTouch();
  set('level', S.levelName);
  set('apps', fmt(S.apps));
  set('users', S.users ? game.usersLabel().replace('USERS: ', '') : '0');
  set('reviews', S.phase === 'attract' || !S.reviews ? '-' : `${fmt(S.reviews)} (0 PLAYED IT)`.replace('(0 ', S.users ? `(${S.users} ` : '(0 '));
  if (el('reviews') && el('reviews').title !== S.reviewsLabel) el('reviews').title = S.reviewsLabel;
  set('score', fmt(S.score));
  set('ball', S.phase === 'attract' ? '-' : `${Math.min(S.ball, 3)} / 3`);
  set('bonusx', `X${S.bonusX}`);
  set('high', fmt(highScore));
  set('agents', S.ultra ? `ULTRA: TOKENS ${Math.max(0, Math.ceil(S.tokens))}%` : S.multiball ? 'RUNNING' : `${S.locks} / 3`);
  set('undo', S.undo ? 'READY' : 'USED');
  if (el('undo')) el('undo').className = S.undo ? 'on' : '';
  const meter = el('sleep') || el('coffee');
  if (meter) {
    meter.firstElementChild.style.width = `${sleeping ? (S.overnight / game.NIGHT) * 100 : S.bedLit ? 100 : S.sleepy}%`;
    meter.className = sleeping || S.bedLit ? 'bar hot' : 'bar';
  }
  if (el('extra')) el('extra').style.visibility = S.extraBall ? 'visible' : 'hidden';
  MODES.forEach((mo, i) => {
    if (el(`mode-${i}`)) el(`mode-${i}`).className = S.mode?.id === mo.id ? 'now' : S.played.has(mo.id) ? 'done' : '';
  });
  if (el('power')) {
    el('power').firstElementChild.style.height = `${Math.round(charge * 100)}%`;
    el('power').style.opacity = charging ? 1 : 0.25;
  }
}

// ---------- pause ----------
// The game stops when the tab is hidden or the window loses focus during a ball, and on P or Esc.
// Nothing moves and nothing is heard until the player comes back and presses P, Esc or Space.
let paused = false;
let muted = false; // the player's own sound switch (S)
let heldMute = false; // the pause muted the sound itself (when the sound engine has no suspend of its own)
function setPaused(on) {
  if (paused === on) return;
  paused = S.paused = on;
  input.left = input.right = false;
  charging = false;
  charge = 0;
  mouseHeld = false;
  touches.clear();
  if (on) {
    if (audio.suspend) audio.suspend();
    else if (!muted) {
      audio.toggleMute();
      heldMute = true;
    }
    dmd.say('PAUSED', 'THE AI IS WAITING. IT HAS NOTHING ELSE TO DO.', 1e9, 9);
  } else {
    if (audio.resume) audio.resume();
    else if (heldMute) audio.toggleMute();
    heldMute = false;
    last = performance.now(); // no jump in time when play goes on
    syncHeld(); // flipper keys still held through the pause hold their flippers again
    dmd.say('WHERE WERE WE?', 'THE AI HAS FORGOTTEN TOO. CARRY ON.', 1.2, 9);
  }
}
// automated runs (the bot, the screenshot tool) never pause by themselves
const autoPause = !new URLSearchParams(location.search).has('bot') && !navigator.webdriver;
const midGame = () => S.phase === 'play' || S.phase === 'bonus';
let hiddenPause = false; // paused only because the tab was hidden outside a ball: comes back by itself
document.addEventListener('visibilitychange', () => {
  if (!autoPause) return;
  if (document.hidden) {
    if (!paused) hiddenPause = !midGame();
    setPaused(true);
  } else if (hiddenPause) {
    hiddenPause = false;
    setPaused(false);
  }
});

// ---------- input ----------
const input = { left: false, right: false };
let charging = false;
let charge = 0;
const LEFT = new Set(['ShiftLeft', 'ArrowLeft', 'KeyZ']);
const RIGHT = new Set(['ShiftRight', 'ArrowRight', 'Slash', 'KeyM']);
const ACTION = new Set(['Space', 'Enter', 'ArrowDown']);
// The flipper keys that are physically held right now. Pausing and looking away let the flippers go, but a key
// that is still down when play goes on must still hold its flipper (SHIP ON FRIDAY asks for both, held).
const down = new Set();
function syncHeld() {
  input.left = [...down].some((k) => LEFT.has(k)) || [...touches.values()].includes('left');
  input.right = [...down].some((k) => RIGHT.has(k)) || [...touches.values()].includes('right');
}

// mayNudge: Space also nudges, but only when a ball is free on the table (never around a launch, where there is
// nothing to nudge and a few excited presses would tilt the game); a mouse click or a touch never does
function actionDown(mayNudge = true) {
  audio.unlock();
  if (S.phase === 'attract') return game.startGame();
  // a press during the game-over recap skips it (once the result has been up for 3 seconds); the next press starts a game
  if (S.phase === 'over') return void game.skipRecap();
  if (S.phase !== 'play') return;
  if (sim.ballOnPlunger()) {
    if (!charging) {
      charging = true;
      charge = 0;
    }
  } else if (mayNudge && sim.balls.some((b) => !b.held && !b.inLane)) game.nudge(Math.random() < 0.5 ? -1 : 1);
}
function actionUp() {
  if (charging) sim.plunge(charge);
  charging = false;
  charge = 0;
}

const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...ACTION, 'ArrowUp', 'KeyN', 'KeyS']);
window.addEventListener('keydown', (e) => {
  // browser and system shortcuts (reload, new tab, zoom...) are not ours
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // which keys are physically down is remembered through repeats and pauses (see syncHeld)
  if (LEFT.has(e.code) || RIGHT.has(e.code)) down.add(e.code);
  if (e.repeat && !paused && down.has(e.code)) syncHeld(); // still held after the window came back
  if (e.repeat) return GAME_KEYS.has(e.code) || e.code === 'KeyP' || e.code === 'Escape' ? e.preventDefault() : undefined;
  // P or Esc pauses and goes on; while paused Space and Enter go on too, and every other key waits
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (paused || S.phase !== 'attract') setPaused(!paused);
    return e.preventDefault();
  }
  if (paused) {
    if (ACTION.has(e.code)) setPaused(false);
    return GAME_KEYS.has(e.code) ? e.preventDefault() : undefined;
  }
  audio.unlock();
  if (LEFT.has(e.code)) input.left = true;
  else if (RIGHT.has(e.code)) input.right = true;
  else if (ACTION.has(e.code)) actionDown();
  else if (e.code === 'ArrowUp' || e.code === 'KeyN') game.nudge(Math.random() < 0.5 ? -1 : 1);
  else if (e.code === 'KeyS') {
    muted = audio.toggleMute();
    if (el('sound')) el('sound').textContent = muted ? 'off' : 'on';
  }
  else return;
  e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  down.delete(e.code);
  // two keys work each flipper: letting one go does not drop a flipper the other key still holds
  if (LEFT.has(e.code) || RIGHT.has(e.code)) {
    if (!paused) syncHeld();
  } else if (ACTION.has(e.code)) actionUp();
});
// coming back to the window: a flipper key that is still held (the browser keeps repeating it) works again at once
window.addEventListener('focus', () => !paused && syncHeld());
window.addEventListener('blur', () => {
  // a key let go while the window is away never reports its keyup: forget them all, the repeats bring back what is still held
  down.clear();
  input.left = input.right = false;
  charging = false;
  mouseHeld = false;
  touches.clear();
  // looking away in the middle of a ball must not cost the ball
  if (autoPause && midGame()) setPaused(true);
});
window.addEventListener('pointerdown', () => !paused && audio.unlock());

// touch: left half / right half of the screen are the flippers; a touch also
// starts the game and works the plunger while a ball waits on it
const touches = new Map();
// A phone or a tablet gets the touch hints (index.html, #touch) and the touch wording. So does any screen
// the moment it is touched; a desktop that is never touched looks exactly as before.
const useTouch = () => document.body.classList.add('touch');
if (matchMedia('(pointer: coarse)').matches) useTouch();
// how often each flipper has been tapped: the "this half" hints go once both have been used a few times
const tapped = { left: 0, right: 0 };
const TAPS_LEARNED = 3;
// A long press is a held flipper (cradling the ball), not a request for the browser's context menu,
// which would also cancel the touch and drop the flipper.
window.addEventListener('contextmenu', (e) => {
  if (touches.size) e.preventDefault();
});
// On a phone the browser lets sound start only when a finger is lifted, not when it comes down: try again then.
window.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && !paused && audio.unlock());
let touchShown = '';
function updateTouch() {
  if (!document.body.classList.contains('touch')) return;
  const playing = S.phase === 'play' && !paused;
  const waiting = playing && sim.ballOnPlunger();
  const learned = tapped.left >= TAPS_LEARNED && tapped.right >= TAPS_LEARNED;
  const on = {
    't-start': S.phase === 'attract' && !online.typing,
    't-launch': !!waiting && !waiting.auto,
    't-split': playing && (!learned || !!waiting),
    't-left': playing && (!learned || !!waiting),
    't-right': playing && (!learned || !!waiting),
  };
  const full = charging && charge >= 1;
  const key = `${Object.values(on).join()}${charging}${full}`;
  if (key === touchShown) return;
  touchShown = key;
  for (const [id, show] of Object.entries(on)) el(id)?.classList.toggle('on', show);
  set('t-launch-main', full ? 'FULL POWER. LET GO.' : charging ? 'LET GO TO LAUNCH' : 'HOLD ANYWHERE');
  set('t-launch-sub', full ? 'NOBODY KNOWS WHERE IT GOES. SHIP IT ANYWAY.' : charging ? 'KEEP HOLDING FOR MORE POWER.' : 'LET GO TO LAUNCH. HOLD LONGER, SHOOT HARDER.');
}
function syncTouch() {
  const sides = [...touches.values()];
  input.left = sides.includes('left');
  input.right = sides.includes('right');
}
let mouseHeld = false;
view.canvas.addEventListener('pointerdown', (e) => {
  // a click or a touch on the table while paused only means: go on
  if (paused) return setPaused(false);
  if (e.pointerType === 'mouse') {
    // a click starts the game, skips the recap and works the plunger. It is never a flipper.
    if (e.button !== 0) return;
    mouseHeld = true;
    return actionDown(false);
  }
  useTouch();
  const side = e.clientX < window.innerWidth / 2 ? 'left' : 'right';
  touches.set(e.pointerId, side);
  syncTouch();
  if (S.phase === 'play' && !sim.ballOnPlunger()) tapped[side]++;
  if (S.phase === 'attract' || S.phase === 'over' || sim.ballOnPlunger()) actionDown(false);
});
for (const type of ['pointerup', 'pointercancel']) {
  window.addEventListener(type, (e) => {
    if (e.pointerType === 'mouse') {
      if (mouseHeld) actionUp();
      mouseHeld = false;
      return;
    }
    if (!touches.delete(e.pointerId)) return;
    syncTouch();
    if (touches.size === 0) actionUp();
  });
}

// ---------- optional bot (?bot in the address), used for testing and demos ----------
const bot = new URLSearchParams(location.search).has('bot');
let botAim = 0.5;
function botPlay() {
  if (S.phase === 'attract') game.startGame();
  if (sim.ballOnPlunger() && !sim.ballOnPlunger().auto) sim.plunge(Math.random());
  input.left = input.right = false;
  if (Math.random() < 0.005) botAim = Math.random();
  for (const b of sim.balls) {
    if (b.held) continue;
    const p = b.body.translation();
    const v = b.body.linvel();
    const near = p.y < 1.95 && p.y > 0.9 && v.y < 3;
    const reach = 0.25 + botAim * 0.7;
    if (near && p.x < 0.05 && p.x > -reach) input.left = true;
    if (near && p.x > -0.05 && p.x < reach) input.right = true;
  }
}

// ---------- loop ----------
let acc = 0;
let last = performance.now();

// advance physics and rules by dt seconds
function tick(dt, useBot) {
  acc += dt;
  while (acc >= DT) {
    if (useBot) botPlay();
    sim.step(input);
    acc -= DT;
  }
  for (const ev of sim.takeEvents()) view.onEvent(ev, game.handle(ev));
  game.update(dt);
}

// shared high scores and anonymous play numbers (does nothing when there is no server behind the page)
const online = createOnline({ highScore: () => highScore, isBot: () => bot, say: (main, sub, seconds, pri) => dmd.say(main, sub, seconds, pri) });

let reportedPlaying = false;
function reportPresence() {
  if (window.parent === window) return;
  const playing = midGame() && !paused && !document.hidden;
  if (playing === reportedPlaying) return;
  reportedPlaying = playing;
  window.parent.postMessage({ type: 'ship-it', playing }, window.location.origin);
}

function frame(now) {
  // at most a thirtieth of a second per frame (16 physics steps): a slow frame must not buy itself an even slower one
  const dt = Math.max(0, Math.min(1 / 30, (now - last) / 1000));
  last = now;
  // paused: physics, rules and timers stand still; the picture and the display keep drawing so PAUSED can be read
  if (!paused) {
    tick(dt, bot);
    if (charging) charge = Math.min(1, charge + dt / 1.35);
  }
  online.update(S);
  reportPresence();
  updateHud(dt);
  view.render(dt, charge, !paused && audio.isSpeaking());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// test hook for automated play checks
window.__pin = {
  sim, game, input, audio, view, dmd, LEVELS, MODES, AI_NAME,
  pause: setPaused,
  keys: down, // flipper keys physically held (for the checks)
  get paused() { return paused; },
  // fast-forward with the bot playing, without drawing
  advance(seconds) {
    for (let i = 0; i < seconds * 60; i++) tick(1 / 60, true);
  },
};
