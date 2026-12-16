// A dot-matrix display drawn into a canvas: 192 x 48 dots, amber, with a few
// animations (slide-in, typewriter, slot-machine roll, starburst, alarm frame).
// The dots are drawn as brightness; a second small canvas says which colour each
// region glows in (amber by default, green for apps, red for users, one colour per speaker).
import { readSeconds } from './reading.js';
import { translate } from './zh-cn.js';

const W = 192;
const H = 48;
const SCALE = 4;
const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", monospace';
const GLYPHS = '0123456789#$%&@?!<>/{}[]';
const AMBER = '#ffab3d';
const GREEN = '#58f08c';
const RED = '#ff5470';
const MINT = '#7df9e3';
const GOLD = '#ffe14a';
// who is talking: the line is dressed in that voice's colour and gets a name plate
const VOICES = {
  ci: { name: '报告机器人', col: '#62dcff' },
  pm: { name: '产品经理', col: '#ff78f2' },
  reviewer: { name: '读代码的人', col: '#8dffae' },
  ai: { name: 'YESBOT', col: '#7df9e3' },
  mum: { name: '妈妈', col: '#ffc0d4' },
  // the rival who placed every pixel by hand: warm paper white, the colour of a sketchbook
  handmade: { name: '手工开发者', col: '#ffe9c4' },
  // not a voice: the weekly model news gets a plate of its own
  news: { name: '本周上新', col: '#62dcff' },
};

// options (all optional): title, the big line between games; attract(info), the lines that take turns
// under it between games (an array of strings). Without them the display shows SHIP IT!'s own.
export function createDmd(canvas, options = {}) {
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const out = canvas.getContext('2d');
  const lo = document.createElement('canvas');
  lo.width = W;
  lo.height = H;
  const g = lo.getContext('2d');
  const tintCv = document.createElement('canvas');
  tintCv.width = W;
  tintCv.height = H;
  const tg = tintCv.getContext('2d');
  const paint = (x, y, w, h, col) => { tg.fillStyle = col; tg.fillRect(x, y, w, h); };

  // black sheet with a round hole for every dot
  const mask = document.createElement('canvas');
  mask.width = canvas.width;
  mask.height = canvas.height;
  const mg = mask.getContext('2d');
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, mask.width, mask.height);
  mg.globalCompositeOperation = 'destination-out';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      mg.beginPath();
      mg.arc(x * SCALE + SCALE / 2, y * SCALE + SCALE / 2, SCALE * 0.42, 0, Math.PI * 2);
      mg.fill();
    }
  }

  // the glass in front of the dots catches a little light
  const glare = out.createLinearGradient(0, 0, canvas.width * 0.5, canvas.height * 1.6);
  glare.addColorStop(0, 'rgba(255,255,255,0.09)');
  glare.addColorStop(0.45, 'rgba(255,255,255,0.02)');
  glare.addColorStop(0.5, 'rgba(255,255,255,0)');

  const msg = { main: '', sub: '', left: 0, pri: -1, fx: '', age: 0, who: '', need: 0, again: false };
  let time = 0;
  let shownScore = 0;
  let statusKey = '';
  let statusAge = 0;
  let idleAge = 0;

  // Messages that arrived while another one was still being read. Short, and nothing waits long:
  // a joke that is four seconds late is about something the player has forgotten.
  const queue = [];
  const QUEUE_MAX = 2;
  const QUEUE_STALE = 4;

  // what the display did with each message, for the test tools and the film recorder (window.__pin.dmd.trace)
  const trace = [];
  function note(kind, m) {
    trace.push({ kind, t: +time.toFixed(2), main: m.main, sub: m.sub, pri: m.pri, need: +(m.need || 0).toFixed(2), asked: m.asked, at: m.at === undefined ? undefined : +m.at.toFixed(2) });
    if (trace.length > 2000) trace.shift();
  }

  function show(m) {
    note('show', m);
    Object.assign(msg, { main: m.main, sub: m.sub, left: m.seconds, pri: m.pri, fx: m.fx, age: 0, who: m.who, need: m.need, again: !!m.again });
  }

  // Every message gets the time it takes to read it (reading.js). While it is being read, a new message
  // of the same weight waits its turn instead of wiping it; a weightier one cuts in at once, and what it
  // cut off comes back afterwards if it was barely seen. A lighter one is dropped, as before.
  function say(main, sub, seconds, pri, fx = '', who = '') {
    const dress = VOICES[who] ? who : main === 'WHAT SHIPPED THIS WEEK' ? 'news' : '';
    main = translate(main);
    sub = translate(sub);
    const standing = seconds > 1e6; // PAUSED: up until taken down, and nothing queues behind it
    const need = standing ? 0 : readSeconds(main.replace(/(\p{Script=Han})/gu, '$1 '), sub.replace(/(\p{Script=Han})/gu, '$1 '));
    const m = { main, sub, seconds: standing ? seconds : Math.max(seconds, need), pri, fx, who: dress, need, at: time, asked: seconds };
    if (msg.left > 0) {
      if (pri < msg.pri) { note('drop', m); return; }
      const same = main === msg.main && sub === msg.sub;
      if (pri === msg.pri && !same && msg.age < msg.need && !standing) {
        // the same headline again (JACKPOT, JACKPOT) replaces the one that is waiting instead of piling up
        const i = queue.findIndex((q) => q.main === main);
        if (i >= 0) queue[i] = m; else queue.push(m);
        if (queue.length > QUEUE_MAX) queue.shift();
        return;
      }
      if (pri > msg.pri && !standing && !msg.again && msg.left < 1e6 && msg.need > 2.4 && msg.age < msg.need * 0.6) {
        queue.unshift({ main: msg.main, sub: msg.sub, seconds: msg.need, pri: msg.pri, fx: '', who: msg.who, need: msg.need, at: time, again: true });
        if (queue.length > QUEUE_MAX) queue.pop();
      }
      if (standing) queue.length = 0;
    }
    show(m);
  }

  function fit(text, max, min, width) {
    let size = max;
    do {
      g.font = `800 ${size}px ${FONT}`;
      if (g.measureText(text).width <= width) break;
      size--;
    } while (size > min);
    return size;
  }

  // `age` is how long this text has been up: a line that is too long is shown from its first
  // letter, held for a moment, then scrolled, so the start of a sentence is never cut off.
  function line(text, y, size, { align = 'center', alpha = 1, weight = 800, age = time, x0 = 2, x1 = W - 2 } = {}) {
    g.font = `${weight} ${size}px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillStyle = `rgba(255,255,255,${alpha})`;
    const w = g.measureText(text).width;
    if (w <= x1 - x0 || align !== 'center') {
      g.textAlign = align;
      g.fillText(text, align === 'center' ? (x0 + x1) / 2 : align === 'left' ? x0 : x1, y);
      return;
    }
    g.textAlign = 'left';
    const d = (age - 0.9) * 48;
    const x = d < 0 ? x0 : d < w + 4 ? x0 - d : x1 - ((d - w - 4) % (w + x1 - x0 + 30));
    g.fillText(text, x, y);
  }

  // break a sentence into rows that fit the display at the given size
  function wrap(text, size, width) {
    g.font = `700 ${size}px ${FONT}`;
    const rows = [];
    let row = '';
    const pieces = text.match(/[\p{Script=Han}，。、：；？！…（）「」·]|[^\s\p{Script=Han}，。、：；？！…（）「」·]+|\s+/gu) || [];
    for (const piece of pieces) {
      const next = row + piece;
      if (row && g.measureText(next).width > width) {
        rows.push(row.trimEnd());
        row = piece.trimStart();
      } else row = row ? next : piece.trimStart();
    }
    if (row.trim()) rows.push(row.trimEnd());
    return rows;
  }

  function burst(alpha) {
    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(time * 1.4);
    g.fillStyle = `rgba(255,255,255,${alpha})`;
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(140, -9);
      g.lineTo(140, 9);
      g.fill();
    }
    g.restore();
  }

  function drawMessage() {
    const a = msg.age;
    const blink = Math.sin(a * 40) > 0;
    if (msg.fx === 'burst') burst(0.28);
    // the name plate says who is talking, so the line itself does not have to
    let main = msg.main;
    const shown = main;
    if (msg.fx === 'roll' && a < 1.3) {
      main = [...main].map((ch, i) => (ch === ' ' || a * 12 > i + 6 ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join('');
    }
    const slide = Math.min(1, a / 0.22);
    g.font = `700 10px ${FONT}`;
    let rows = null;
    let fs = 9;
    let pageAge = a;
    if (msg.sub && g.measureText(msg.sub).width > W - 6) {
      rows = wrap(msg.sub, 9, W - 6);
      if (rows.length > 2) { fs = 8; rows = wrap(msg.sub, 8, W - 6); }
    }
    // More than three rows: the text is turned like pages, three rows at a time, each page up for
    // its share of the reading time. (It used to crawl past on one line and was gone before the end.)
    if (rows && rows.length > 3) {
      const pages = [];
      for (let i = 0; i < rows.length; i += 3) pages.push(rows.slice(i, i + 3));
      const total = Math.max(1, msg.need || 4);
      const chars = rows.join(' ').length;
      let t = a;
      let page = pages[pages.length - 1];
      for (const p of pages) {
        const share = total * (p.join(' ').length / chars);
        if (t < share) { page = p; break; }
        t -= share;
      }
      rows = page;
      pageAge = page === pages[0] ? a : Math.max(0, t) + 0.2; // later pages are typed from their own start
    }
    if (rows && rows.length <= 3) {
      // a long line is set as two or three short ones under a smaller headline, typed out, so all of it can be read
      const top = VOICES[msg.who] ? 10 : 0;
      const size = fit(shown, rows.length > 2 ? 12 : VOICES[msg.who] ? 13 : 16, 8, W - 10);
      const step = Math.min(fs + 3, (H - 2 - top - size - 3) / rows.length);
      const pad = Math.max(0, (H - 1 - top - size - 3 - step * rows.length) / 2);
      const my = top + pad * 0.6 + size / 2 + 2;
      line(main, -10 + (my + 10) * (1 - (1 - slide) ** 3), size, { age: a - 0.1, x0: VOICES[msg.who] ? 5 : 2 });
      const y0 = top + pad * 1.2 + size + 4;
      // a standing message (PAUSED) is simply there; everything else is typed out
      let n = msg.left > 1e6 ? 1e6 : Math.floor(Math.max(0, pageAge - 0.2) * 70);
      g.font = `700 ${fs}px ${FONT}`;
      for (let i = 0; i < rows.length; i++) {
        const x0 = Math.max(3, Math.round((W - g.measureText(rows[i]).width) / 2));
        line(rows[i].slice(0, n), y0 + step * (i + 0.5), fs, { weight: 700, alpha: 0.92, align: 'left', x0 });
        g.font = `700 ${fs}px ${FONT}`;
        n = Math.max(0, n - rows[i].length);
      }
    } else {
      const size = fit(shown, VOICES[msg.who] ? 20 : 24, 11, W - 10);
      const y = msg.sub ? (VOICES[msg.who] ? 21 : 17) : 24;
      line(main, -14 + (y + 14) * (1 - (1 - slide) ** 3), size, { age: a - 0.1, x0: VOICES[msg.who] ? 5 : 2 });
      if (msg.sub) {
        g.font = `700 10px ${FONT}`;
        if (g.measureText(msg.sub).width > W - 6) line(msg.sub, 38, 10, { weight: 700, alpha: 0.9, age: a - 0.15 });
        else {
          const n = Math.floor(Math.max(0, a - 0.2) * 45);
          const typed = msg.sub.slice(0, n);
          const cursor = n < msg.sub.length || Math.sin(a * 10) > 0 ? '█' : ' ';
          line(n < msg.sub.length ? typed + cursor : typed, 38, 10, { weight: 700, alpha: 0.9 });
        }
      }
    }
    const voice = VOICES[msg.who];
    if (voice) {
      // a name plate in the corner and a bar down the side, in that voice's colour
      paint(0, 0, W, H, voice.col);
      g.font = `800 8px ${FONT}`;
      const pw = Math.ceil(g.measureText(voice.name).width) + 7;
      const px = Math.round(-pw + pw * Math.min(1, a / 0.18));
      g.fillStyle = '#fff';
      g.fillRect(px, 0, pw, 10);
      g.fillRect(0, 10, 2, H - 10);
      g.fillStyle = '#000';
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(voice.name, px + 3, 5.5);
    }
    if (msg.fx === 'alarm') {
      g.fillStyle = '#fff';
      for (let x = -12 + ((a * 60) % 12); x < W; x += 12) {
        g.fillRect(x, 0, 6, 2);
        g.fillRect(W - x - 6, H - 2, 6, 2);
      }
    }
    if ((msg.fx === 'burst' || msg.fx === 'alarm' || msg.pri >= 4) && a < 0.45 && blink) {
      g.globalCompositeOperation = 'difference';
      g.fillStyle = '#fff';
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
  }

  // The running joke as a chart: a bar for the apps that fills the display, and a bar for the
  // users that is one dot long if you are lucky.
  function versus(info) {
    const x0 = 37;
    const span = W - x0 - 27;
    const row = (label, value, y, frac, col, march) => {
      paint(0, y - 4, W, 9, col);
      g.font = `800 8px ${FONT}`;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillStyle = '#fff';
      g.fillText(label, 2, y + 0.5);
      g.textAlign = 'right';
      g.fillText(String(value), W - 2, y + 0.5);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillRect(x0 - 1, y - 4, span + 2, 1); g.fillRect(x0 - 1, y + 3, span + 2, 1);
      g.fillRect(x0 - 1, y - 4, 1, 8); g.fillRect(x0 + span, y - 4, 1, 8);
      g.fillStyle = 'rgba(255,255,255,0.14)';
      g.fillRect(x0, y - 3, span, 6);
      const fill = Math.round(span * frac);
      g.fillStyle = '#fff';
      g.fillRect(x0 + 1, y - 2, Math.max(0, fill - 2), 4);
      if (march && fill > 6) {
        // parcels marching along the belt
        g.fillStyle = '#000';
        const ph = Math.floor(time * 14) % 6;
        for (let x = x0 + 1 + ph; x < x0 + fill - 2; x += 6) g.fillRect(x, y - 2, 1, 4);
      }
    };
    const grow = info.apps ? Math.min(1, 0.3 + info.apps / 40) * (0.94 + 0.06 * Math.abs(Math.sin(time * 2.5))) : 0;
    row('应用', info.apps, 33, grow, GREEN, true);
    const u = info.users ? Math.max(3 / span, Math.min(0.2, info.users / Math.max(1, info.apps))) : 0;
    row('用户', info.users, 43, u, RED, false);
    if (!info.users && Math.sin(time * 5) > 0) { g.fillStyle = '#fff'; g.fillRect(x0 + 1, 42, 1, 2); }
  }

  // the whole business in one number
  const ratioText = (info) => info.ratio?.text ?? (info.users > 0 ? (info.apps / info.users >= 10 ? Math.round(info.apps / info.users).toLocaleString('en-US') : (info.apps / info.users).toFixed(1)) : info.apps > 0 ? 'INFINITE' : 'NOT A NUMBER');
  const fmtN = (n) => Math.round(n).toLocaleString('en-US');

  // The Prompt Box: three things to type, none of which says what it does. Shown as a text box.
  function drawChoice(ch) {
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillRect(0, 9, W, 1);
    g.font = `800 7px ${FONT}`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const model = ch.kind === 'model';
    if (model) paint(0, 0, W, 9, '#62dcff');
    g.fillText(model ? '选模型' : '提示词箱', 3, 4.5);
    g.textAlign = 'right';
    g.fillText(model ? (ch.touched ? '双挡板确认' : '默认选最便宜的') : ch.touched ? '双挡板发送' : '默认全部接受', W - 3, 4.5);
    for (let i = 0; i < ch.prompts.length; i++) {
      const y = 15.5 + i * 10;
      const on = i === ch.index;
      if (on) {
        paint(0, y - 5, W, 10, '#ffe7a8');
        g.fillStyle = '#fff';
        g.fillRect(0, y - 5, W, 10);
      }
      g.font = `800 8px ${FONT}`;
      g.textAlign = 'left';
      g.fillStyle = on ? '#000' : 'rgba(255,255,255,0.7)';
      const cursor = on && !model && Math.sin(time * 9) > 0 ? '_' : '';
      // a model is a name and a price: the price goes to the right edge, where a price list has it
      const m = model ? /^(.*?)\s{2,}(\S+)$/.exec(ch.prompts[i]) : null;
      if (m) {
        g.fillText(`${on ? '>' : ' '} ${m[1]}`, 3, y + 0.5);
        g.textAlign = 'right';
        g.fillText(m[2], W - 4, y + 0.5);
      } else g.fillText(`${on ? '>' : ' '} ${translate(ch.prompts[i])}${cursor}`, 3, y + 0.5);
    }
    const frac = Math.max(0, Math.min(1, ch.left / (ch.time || 5)));
    paint(0, H - 4, W, 4, frac < 0.3 ? RED : AMBER);
    g.fillStyle = 'rgba(255,255,255,0.3)';
    g.fillRect(0, H - 3, W, 3);
    g.fillStyle = '#fff';
    g.fillRect(0, H - 3, W * frac, 3);
  }

  function drawIdle(info) {
    if (info.phase === 'play' || info.phase === 'bonus') {
      // the score counts up instead of jumping
      shownScore += (info.score - shownScore) * 0.2;
      if (Math.abs(info.score - shownScore) < 10) shownScore = info.score;
      const text = Math.round(shownScore).toLocaleString('en-US');
      line(text, 17, fit(text, 26, 12, W - 40));
      line(`第 ${info.ball} 球`, 7, 9, { align: 'left', weight: 700, alpha: 0.7 });
      if (info.takeover) {
        // YESBOT has the table: its colour, its multiplier where the bonus was, and the pot it is holding
        paint(0, 0, W, H, MINT);
        const tk = info.takeover;
        line(`YESBOT X${tk.mult}`, 7, 9, { align: 'right', weight: 800, alpha: Math.sin(time * 10) > -0.4 ? 1 : 0.4 });
        line(`+${fmtN(tk.pot)}`, 28, 8, { weight: 800, alpha: 0.85 });
      } else if (info.rush) {
        paint(0, 0, W, 30, GOLD);
        line('全桌 ×3', 7, 9, { align: 'right', weight: 800, alpha: Math.sin(time * 10) > -0.4 ? 1 : 0.4 });
      } else line(`X${info.bonusX}`, 7, 9, { align: 'right', weight: 700, alpha: 0.7 });
      // a countdown never shows more than two digits, whatever the rules hand over
      const status = (info.status || '').replace(/\d{3,}s$/, '99s');
      const key = status.replace(/\d+/g, '#');
      if (key !== statusKey) { statusKey = key; statusAge = 0; }
      if (info.ratio?.balanced && !info.takeover && !info.rush) {
        paint(0, 28, W, 17, GREEN);
        line('人均应用', 31.5, 8, { weight: 800, alpha: 0.75 });
        if (Math.sin(time * 14) > -0.5) line(translate(info.ratio.text), 41, 10, { weight: 800 });
      } else if (status.startsWith('APPS SHIPPED') && info.apps !== undefined) {
        // the chart, and every few seconds the same thing said as one number
        if (statusAge % 9 < 6.2) versus(info);
        else {
          const nan = !info.users && !info.apps;
          paint(0, 28, W, 17, info.ratio?.balanced ? GREEN : nan ? '#62dcff' : info.users ? AMBER : '#ff78f2');
          line('人均应用', 31.5, 8, { weight: 800, alpha: 0.75 });
          if (!nan || Math.sin(time * 16) > -0.3) line(translate(ratioText(info)), 41, 10, { weight: 800 });
        }
      }
      else {
        if (info.userLit) paint(0, 31, W, 13, '#ffe14a');
        else if (info.overnight > 0) paint(0, 31, W, 13, '#a9b8ff');
        else if (info.signupLit) paint(0, 31, W, 13, '#ffd166');
        else if (status === 'TILT') paint(0, 0, W, H, RED);
        // squeeze a little before scrolling: most hints then fit whole
        g.font = `700 9px ${FONT}`;
        const shown = info.displayStatus || translate(status);
        line(shown, 37, g.measureText(shown).width > W - 4 ? 8 : 9, { weight: 700, alpha: 0.9, age: statusAge - 0.4 });
      }
      if (info.userLit && Math.sin(time * 14) > 0) {
        // a visitor is looking at the app: the whole frame knocks
        g.fillStyle = '#fff';
        g.fillRect(0, 0, W, 1); g.fillRect(0, H - 4, W, 1); g.fillRect(0, 0, 1, H - 3); g.fillRect(W - 1, 0, 1, H - 3);
      }
      if (info.bedLit || info.overnight > 0) {
        const bob = Math.round(Math.sin(time * 3) * 1.5);
        // somebody is asleep: two Zs drifting next to the ball number
        g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,0.9)';
        g.font = `800 7px ${FONT}`; g.fillText('z', 3, 22 + bob);
        g.font = `800 9px ${FONT}`; g.fillText('Z', 9, 16 - bob);
      }
      const ch = info.chain;
      if (ch && ch.left > 0 && ch.count > 0) {
        // the chain: five pips up the left edge, and its clock along the bottom when nothing else is counting down
        paint(0, 11, 9, 20, '#62dcff');
        for (let i = 0; i < 5; i++) {
          g.fillStyle = i < ch.count ? '#fff' : 'rgba(255,255,255,0.22)';
          g.fillRect(2, 27 - i * 4, 6, 3);
        }
        if (!(info.progress > 0)) {
          const fr = Math.max(0, Math.min(1, ch.left / (ch.time || 4)));
          paint(0, H - 3, W, 3, fr < 0.35 ? RED : '#62dcff');
          g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(0, H - 3, W, 3);
          g.fillStyle = '#fff'; g.fillRect(0, H - 3, W * fr, 3);
        }
      } else if (info.againLit && info.againHold > 0) {
        // both flippers held on the plunger: the bar fills, then the deal is done
        paint(0, H - 4, W, 4, '#ffe14a');
        g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(0, H - 4, W, 4);
        g.fillStyle = '#fff'; g.fillRect(0, H - 4, W * Math.min(1, info.againHold), 4);
      } else if (info.again > 0) {
        // shots that pay double: one block each, top right under the bonus
        paint(W - 22, 12, 22, 8, '#ffe14a');
        g.font = `800 7px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
        g.fillText(`2X:${info.again}`, W - 2, 16);
      }
      if (info.ultra && !(info.progress > 0)) {
        // ULTRA MODE: the tokens, as a bar that only knows one direction. It knocks when it is nearly empty.
        const fr = Math.max(0, Math.min(1, (info.tokens ?? 0) / 100));
        const low = fr < 0.25;
        paint(0, H - 5, W, 5, low ? RED : GREEN);
        g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(0, H - 4, W, 4);
        if (!low || Math.sin(time * 16) > -0.2) { g.fillStyle = '#fff'; g.fillRect(0, H - 4, Math.round(W * fr), 4); }
        // one notch per agent, eating its way in from the right end of what is left
        g.fillStyle = '#000';
        for (let i = 1; i <= Math.min(6, info.ultra.agents || 0); i++) g.fillRect(Math.round(W * fr) - i * 4 + Math.floor(time * 8) % 4, H - 4, 1, 4);
      }
      if (info.progress > 0) {
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fillRect(0, H - 3, W, 3);
        g.fillStyle = '#fff';
        g.fillRect(0, H - 3, W * info.progress, 3);
      }
    } else {
      shownScore = 0;
      for (let i = 0; i < 14; i++) {
        const tw = Math.sin(time * 3 + i * 1.7);
        if (tw > 0.2) {
          g.fillStyle = `rgba(255,255,255,${tw * 0.8})`;
          g.fillRect((i * 53 + 11) % W, (i * 29 + 5) % H, 1, 1);
        }
      }
      const title = options.title || 'SHIP IT! 弹球';
      line(title, 17, fit(title, 22, 12, W - 8));
      if (options.attract) {
        const lines = options.attract(info);
        if (lines.length) line(lines[Math.floor(time / 3) % lines.length], 38, 10, { weight: 700, alpha: 0.85 });
        return;
      }
      const over = info.phase === 'over';
      const beat = Math.floor(time / 4) % (over ? 5 : 3);
      if (over && beat >= 3) {
        // the last word on the session, once the receipt has been read
        if (beat === 3) { paint(0, 31, W, 15, RED); line(`开发者：1　用户：${info.users}　人均应用：${translate(ratioText(info))}`, 38, 10, { weight: 700, alpha: 0.9, age: time % 4 + 0.6 }); }
        else line(info.users ? `一共有 ${info.users} 个用户。他们说做得不错。` : '一个用户都没有。所有人都说做得不错。', 38, 10, { weight: 700, alpha: 0.9, age: time % 4 + 0.9 });
      } else if (beat === 0) line(`最高分 ${info.highScore.toLocaleString('en-US')}`, 38, 10, { weight: 700, alpha: 0.85 });
      else if (beat === 1) { paint(0, 31, W, 15, GREEN); line('按空格或点击球桌开始', 38, 10, { weight: 700, alpha: 0.9 }); }
      else { paint(0, 31, W, 15, RED); line('本周发布 14 个应用，3 个用户', 38, 10, { weight: 700, alpha: 0.9 }); }
    }
  }

  function update(dt, info) {
    time += dt;
    msg.left -= dt;
    msg.age += dt;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    tg.fillStyle = AMBER;
    tg.fillRect(0, 0, W, H);
    statusAge += dt;
    if (msg.left <= 0 && queue.length) {
      // the next one in line, unless it has waited so long that it is about something else by now
      while (queue.length && time - queue[0].at > QUEUE_STALE) queue.shift();
      if (queue.length) show(queue.shift());
    }
    if (info.choosing && info.phase === 'play') {
      drawChoice(info.choosing);
      idleAge = 0;
    } else if (msg.left > 0) {
      drawMessage();
      idleAge = 0;
    } else {
      msg.pri = -1;
      if (idleAge === 0) statusAge = 0;
      idleAge += dt;
      drawIdle(info);
      // coming back from a message, the idle picture wipes in from the middle instead of popping
      if (idleAge < 0.2) {
        const open = Math.round((W / 2) * (idleAge / 0.2));
        g.fillStyle = '#000';
        g.fillRect(0, 0, W / 2 - open, H);
        g.fillRect(W / 2 + open, 0, W / 2 - open, H);
        g.fillStyle = '#fff';
        g.fillRect(W / 2 - open, 0, 1, H);
        g.fillRect(W / 2 + open - 1, 0, 1, H);
      }
    }

    out.globalCompositeOperation = 'source-over';
    out.imageSmoothingEnabled = false;
    out.fillStyle = '#3a1c05';
    out.fillRect(0, 0, canvas.width, canvas.height);
    out.globalCompositeOperation = 'lighter';
    out.drawImage(lo, 0, 0, canvas.width, canvas.height);
    out.globalCompositeOperation = 'multiply';
    out.drawImage(tintCv, 0, 0, canvas.width, canvas.height);
    out.globalCompositeOperation = 'source-over';
    out.drawImage(mask, 0, 0);
    out.fillStyle = glare;
    out.fillRect(0, 0, canvas.width, canvas.height);
  }

  return { say, update, trace };
}
