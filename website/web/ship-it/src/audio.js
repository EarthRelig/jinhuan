// Sound for SHIP IT! Pinball. Plays the generated files listed in
// public/audio/manifest.json (voice lines, effects, music). Anything that has
// no file yet falls back to a small synthesized cue, so the game is never silent.
export function createAudio() {
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let voiceBus = null;
  let musicBus = null;
  let muted = false;
  let manifest = { vo: {}, sfx: {}, music: {} };
  const buffers = new Map(); // url -> AudioBuffer | Promise
  const lastPick = new Map();
  let speaking = null; // { src, pri, until }
  let musicState = '';
  let wantMusic = 'attract';
  const MUSIC_LEVEL = 0.32;
  const MUSIC_DUCKED = 0.12; // under a spoken line

  // every file is fetched relative to the page, so the game also works from a sub-folder
  const at = (file) => new URL(`audio/${file}`, document.baseURI).href;
  const ready = fetch(at('manifest.json')).then((r) => r.json()).then((m) => (manifest = m)).catch(() => {});
  let held = false; // suspend() was called (the game is paused): nothing may wake the sound until resume()
  let warned = false;

  function load(url) {
    if (!buffers.has(url)) {
      buffers.set(url, fetch(at(url)).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a))
        .then((b) => (buffers.set(url, b), b)).catch(() => (buffers.set(url, null), null)));
    }
    return buffers.get(url);
  }

  function unlock() {
    if (ctx) {
      if (ctx.state !== 'running' && !held) ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // The browser or the system may put the sound to sleep behind our back (a phone call, power saving, another
    // app taking the output). When that happens while the page is in view, the next key or click wakes it again.
    ctx.onstatechange = () => {
      if (ctx.state === 'running' || held || document.hidden) return;
      const wake = () => {
        window.removeEventListener('keydown', wake, true);
        window.removeEventListener('pointerdown', wake, true);
        if (!held && ctx.state !== 'running') ctx.resume().then(() => { if (!muted) tracks.get(musicState)?.el.play().catch(() => {}); }).catch(() => {});
      };
      window.addEventListener('keydown', wake, true);
      window.addEventListener('pointerdown', wake, true);
    };
    master = ctx.createGain();
    master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(comp);
    voiceBus = ctx.createGain(); voiceBus.gain.value = 1.15; voiceBus.connect(comp);
    musicBus = ctx.createGain(); musicBus.gain.value = MUSIC_LEVEL; musicBus.connect(comp);
    ready.then(() => {
      for (const files of Object.values(manifest.sfx)) files.forEach(load);
      music(wantMusic);
      // voice lines are fetched in the background so the first callout is not late
      const all = Object.values(manifest.vo).flat().filter(Boolean); // '' marks a line number with no recording
      let i = 0;
      const next = () => i < all.length && Promise.resolve(load(all[i++])).then(next);
      next(); next(); next();
    });
  }

  function pick(kind, name) {
    const files = manifest[kind]?.[name];
    if (!files?.length) return null;
    let i = Math.floor(Math.random() * files.length);
    if (files.length > 1 && i === lastPick.get(name)) i = (i + 1) % files.length;
    lastPick.set(name, i);
    return files[i];
  }

  // How many effect sources are sounding right now. Above SOFT_CAP the small, frequent sounds are dropped first,
  // above HARD_CAP everything but the big moments is: a busy multiball stays a mix instead of a wall of clipping.
  let active = 0;
  const SOFT_CAP = 16;
  const HARD_CAP = 24;
  const LOW = new Set(['spin', 'hit', 'lane', 'flip']);
  const MID = new Set(['bumper', 'sling', 'target', 'drop', 'eject', 'accept', 'post', 'orbit', 'rampEnter', 'combo']);
  // the same sound twice within a few milliseconds is one louder sound and nothing else: seconds between two of a name
  const GAP = { spin: 0.04, bumper: 0.05, sling: 0.05, target: 0.06, lane: 0.06, drop: 0.05, flip: 0.025, accept: 0.06, eject: 0.06, combo: 0.08, orbit: 0.08 };
  const lastAt = new Map();
  const count = (node) => { active++; node.onended = () => { active = Math.max(0, active - 1); }; };
  const room = (name) => active < SOFT_CAP || (!LOW.has(name) && (active < HARD_CAP || !MID.has(name)) && active < HARD_CAP + 8);

  function playBuffer(buf, bus, { vol = 1, rate = 1 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(bus);
    if (bus === sfxBus) count(src);
    src.start();
    return src;
  }

  // ---------- synthesized fallbacks ----------
  function tone(freq, dur, { type = 'square', vol = 0.2, slide = 0, delay = 0 } = {}) {
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(sfxBus);
    count(o);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  // one decaying burst of noise per length, made once and shared (it used to be rebuilt for every knock)
  const noiseBufs = new Map();
  function noise(dur, { vol = 0.2, freq = 1200 } = {}) {
    let buf = noiseBufs.get(dur);
    if (!buf) {
      const n = Math.floor(ctx.sampleRate * dur);
      buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      noiseBufs.set(dur, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // the shared burst starts at a random pitch so two knocks in a row do not sound like a machine gun
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(sfxBus);
    count(src);
    src.start();
  }
  const arp = (notes, step, opts) => notes.forEach((f, i) => tone(f, step * 1.6, { ...opts, delay: i * step }));
  const synth = {
    flip: () => noise(0.04, { vol: 0.25, freq: 500 }),
    bumper: (id) => tone(240 + (id || 0) * 70, 0.12, { slide: 0.5, vol: 0.25 }),
    sling: () => noise(0.05, { vol: 0.3, freq: 900 }),
    drop: (id) => tone(520 + (id || 0) * 60, 0.09, { type: 'triangle', vol: 0.3 }),
    bank: () => arp([523, 659, 784, 1047], 0.07, { vol: 0.18 }),
    lane: () => tone(880, 0.08, { type: 'triangle', vol: 0.2 }),
    target: () => arp([660, 990], 0.06, { type: 'triangle', vol: 0.2 }),
    spin: () => tone(1300, 0.03, { vol: 0.08 }),
    orbit: () => tone(300, 0.3, { type: 'sawtooth', slide: 3, vol: 0.15 }),
    rampEnter: () => tone(200, 0.9, { type: 'sawtooth', slide: 4, vol: 0.12 }),
    ramp: () => arp([784, 988, 1175], 0.06, { vol: 0.16 }),
    combo: () => arp([440, 554, 659, 880], 0.05, { vol: 0.18 }),
    scoop: () => tone(400, 0.35, { type: 'sine', slide: 0.25, vol: 0.3 }),
    eject: () => noise(0.06, { vol: 0.3, freq: 700 }),
    jackpot: () => arp([523, 659, 784, 1047, 1319, 1568], 0.06, { vol: 0.2 }),
    superJackpot: () => arp([523, 659, 784, 1047, 1319, 1568, 2093], 0.07, { vol: 0.22 }),
    multiball: () => arp([262, 330, 392, 523, 659, 784, 1047], 0.08, { type: 'sawtooth', vol: 0.16 }),
    modeStart: () => arp([330, 415, 494, 659], 0.09, { type: 'sawtooth', vol: 0.18 }),
    modeDone: () => arp([659, 784, 988, 1319], 0.08, { vol: 0.18 }),
    modeFail: () => arp([400, 300, 220], 0.12, { type: 'triangle', vol: 0.2 }),
    extraBall: () => arp([784, 1047, 784, 1047, 1319], 0.07, { vol: 0.18 }),
    ballSave: () => arp([600, 900], 0.07, { vol: 0.18 }),
    outlane: () => tone(300, 0.4, { type: 'sawtooth', slide: 0.3, vol: 0.2 }),
    drain: () => tone(220, 0.7, { type: 'sawtooth', slide: 0.2, vol: 0.25 }),
    bonus: () => arp([392, 440, 494, 523, 587, 659], 0.09, { type: 'triangle', vol: 0.2 }),
    nudge: () => noise(0.08, { vol: 0.3, freq: 200 }),
    tilt: () => arp([200, 150, 110, 80], 0.18, { type: 'sawtooth', vol: 0.3 }),
    plunge: () => tone(120, 0.25, { type: 'sawtooth', slide: 5, vol: 0.2 }),
    start: () => arp([262, 392, 523, 784], 0.08, { vol: 0.2 }),
    gameOver: () => arp([523, 494, 440, 392, 330, 262], 0.16, { type: 'triangle', vol: 0.22 }),
    // the vibe-coder rules' effects (the recorded files take over once loaded)
    user: () => arp([659, 784, 988, 1319, 1568, 2093], 0.07, { type: 'triangle', vol: 0.22 }),
    accept: () => arp([880, 1175], 0.05, { type: 'triangle', vol: 0.18 }),
    hammock: () => tone(180, 0.35, { type: 'sine', slide: 0.6, vol: 0.3 }),
    night: () => arp([784, 659, 523, 392, 330], 0.16, { type: 'sine', vol: 0.2 }),
    morning: () => arp([330, 392, 523, 659, 784, 1047], 0.1, { type: 'triangle', vol: 0.2 }),
    post: () => tone(140, 0.2, { type: 'square', slide: 2.5, vol: 0.2 }),
    kickback: () => tone(150, 0.3, { type: 'sawtooth', slide: 6, vol: 0.25 }),
    mystery: () => arp([400, 500, 400, 500, 400, 500, 800], 0.08, { vol: 0.15 }),
    highScore: () => arp([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.09, { vol: 0.2 }),
  };

  let lastHit = 0;
  function play(name, value) {
    // music changes are remembered even while muted, so unmuting never brings back an old track
    if (name === 'music') return music(value);
    if (!ctx || muted) return;
    if (name === 'hit') {
      // soft ball knocks, synthesized and scaled by impact, at most 30 per second
      if (value < 5 || ctx.currentTime - lastHit < 0.033 || !room('hit')) return;
      lastHit = ctx.currentTime;
      return noise(0.035, { vol: Math.min(0.3, value / 90), freq: 1800 + value * 40 });
    }
    const gap = GAP[name];
    if (gap) {
      if (ctx.currentTime - (lastAt.get(name) ?? -1) < gap) return;
      lastAt.set(name, ctx.currentTime);
    }
    if (!room(name)) return;
    const url = pick('sfx', name);
    const buf = url && buffers.get(url);
    if (buf && !(buf instanceof Promise)) {
      const many = name === 'spin' || name === 'bumper' || name === 'flip';
      return playBuffer(buf, sfxBus, { vol: name === 'flip' ? 0.55 : 1, rate: many ? 0.94 + Math.random() * 0.12 : 1 });
    }
    synth[name]?.(value);
  }

  // One voice at a time. A new line replaces a running one only with higher priority.
  function voice(cue, pri = 1) {
    if (!ctx || muted) return false;
    const now = ctx.currentTime;
    if (speaking && now < speaking.until && pri <= speaking.pri) return false;
    const url = pick('vo', cue);
    if (!url) return false; // no recording for this cue: say so, so nobody captions a silent line
    const known = buffers.get(url);
    if (known === null) return false; // the file is listed but could not be loaded or decoded
    const token = {};
    const prev = speaking;
    const start = (buf) => {
      try { prev?.src?.stop(); } catch {}
      speaking.src = playBuffer(buf, voiceBus);
      speaking.until = ctx.currentTime + buf.duration + 0.25;
      musicBus.gain.cancelScheduledValues(ctx.currentTime);
      musicBus.gain.setTargetAtTime(MUSIC_DUCKED, ctx.currentTime, 0.05);
      musicBus.gain.setTargetAtTime(MUSIC_LEVEL, ctx.currentTime + buf.duration, 0.3);
    };
    if (known && !(known instanceof Promise)) {
      speaking = { pri, until: now, token };
      start(known);
      return true;
    }
    // Still downloading. The line holds the floor only for a short while; if the file turns out
    // to be missing the floor goes back to whoever had it, instead of six seconds of silence.
    speaking = { pri, until: now + 1.5, token };
    Promise.resolve(load(url)).then((buf) => {
      if (speaking?.token !== token) return;
      if (!buf) {
        speaking = prev && ctx.currentTime < prev.until ? prev : null;
        return;
      }
      start(buf);
    });
    return true;
  }

  // One looping element and one gain per track, made the first time the track is wanted and then kept.
  // A change of state crossfades the gains; a track that has faded out is paused where it is, so the
  // main theme carries on from the same bar after a mode or a multiball instead of starting over.
  const tracks = new Map(); // url -> { el, g, timer }
  function fadeOut(tr, tau = 0.25) {
    tr.g.gain.cancelScheduledValues(ctx.currentTime);
    tr.g.gain.setTargetAtTime(0, ctx.currentTime, tau);
    clearTimeout(tr.timer);
    tr.timer = setTimeout(() => tr.el.pause(), tau * 5000 + 200);
  }
  function music(state) {
    wantMusic = state;
    if (!ctx || muted) return;
    const url = state === 'none' ? '' : manifest.music[state] || manifest.music.main || '';
    if (url === musicState) return;
    const old = tracks.get(musicState);
    if (old) fadeOut(old, state === 'none' ? 0.2 : 0.25);
    musicState = url;
    if (!url) return;
    let tr = tracks.get(url);
    if (!tr) {
      const el = new Audio(at(url));
      el.loop = true;
      // a track that will not load: say so once and play the main theme in its place, instead of silence
      el.onerror = () => {
        if (!warned) { warned = true; console.warn(`music track missing: ${url}`); }
        const main = manifest.music.main;
        if (musicState === url && main && main !== url) { musicState = ''; manifest.music[state] = main; music(wantMusic); }
      };
      const g = ctx.createGain();
      g.gain.value = 0;
      ctx.createMediaElementSource(el).connect(g).connect(musicBus);
      tr = { el, g, timer: 0 };
      tracks.set(url, tr);
    }
    clearTimeout(tr.timer);
    tr.g.gain.cancelScheduledValues(ctx.currentTime);
    tr.g.gain.setTargetAtTime(1, ctx.currentTime, 0.4);
    if (!held) tr.el.play().catch(() => {});
  }

  return {
    unlock, play, voice,
    get active() { return active; },
    isSpeaking: () => !!(ctx && speaking && ctx.currentTime < speaking.until - 0.2),
    get muted() { return muted; },
    // Pause: everything stops where it is (the voice line in mid-word, the music in mid-bar) and goes on from there.
    suspend() {
      held = true;
      if (!ctx) return;
      ctx.suspend().catch(() => {});
      for (const tr of tracks.values()) tr.el.pause();
    },
    resume() {
      held = false;
      if (!ctx) return;
      ctx.resume().catch(() => {});
      if (!muted) tracks.get(musicState)?.el.play().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      // tell the page, so the switch never flips without anything to see
      window.dispatchEvent(new CustomEvent('pin-sound', { detail: { muted } }));
      if (master) master.gain.value = muted ? 0 : 1;
      if (muted) {
        // stop the track instead of letting it run silently; it resumes from the same place
        try { speaking?.src?.stop(); } catch {}
        speaking = null;
        if (ctx) for (const tr of tracks.values()) { clearTimeout(tr.timer); tr.g.gain.cancelScheduledValues(ctx.currentTime); tr.g.gain.setValueAtTime(0, ctx.currentTime); tr.el.pause(); }
        musicState = '';
      } else if (ctx) {
        musicBus.gain.cancelScheduledValues(ctx.currentTime);
        musicBus.gain.setValueAtTime(MUSIC_LEVEL, ctx.currentTime);
        music(wantMusic);
      }
      return muted;
    },
  };
}
