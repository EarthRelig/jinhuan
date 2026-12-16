// Pure 2D pinball physics. No rendering in here, so the same code runs in the
// browser and in the node checks under tools/.
//
// createSim(RAPIER, table) builds any table described as plain data (see TABLE
// below for SHIP IT!'s table, src/starter/table.js for a small one, and
// docs/MAKE_YOUR_OWN_TABLE.md). Every kind of part is optional except the
// outline, the plunger lane and the two main flippers.
//
// Units: 1 unit = 1 decimetre. x to the right, y up the table, the drain is
// at the bottom. A real ball is 27 mm, so its radius is 0.135.

export const DT = 1 / 480;

export const TUNE = {
  gravity: 11.1, // 9.81 m/s2 * sin(6.5 deg), in dm/s2
  ballRadius: 0.135,
  ballDamping: 0.06,
  ballFriction: 0.12,
  maxBallSpeed: 70,

  flipperLength: 0.72, // pivot to centre of the tip circle
  flipperRadius: 0.085,
  flipperPivotX: 1.0,
  flipperPivotY: 1.4,
  flipperRest: -0.49,
  flipperUp: 0.49,
  flipperUpSpeed: 36, // rad/s
  flipperDownSpeed: 17,
  flipperRestitution: 0.42,
  flipperFriction: 0.35,

  upperFlipperLength: 0.46,
  upperFlipperRadius: 0.072,
  upperFlipperPivotX: 2.38,
  upperFlipperPivotY: 4.65,
  upperFlipperRest: Math.PI + 0.58,
  upperFlipperUp: Math.PI - 0.35,

  wallRadius: 0.05,
  wallRestitution: 0.32,

  bumperRadius: 0.3,
  bumperKick: 10.5,
  slingKick: 8.5,
  slingMinImpact: 1.2,
  rampMinSpeed: 2.5,
  rampRideSpeed: 10,

  plungeMin: 10.5,
  plungeGate: 15.1,
  plungeLanesEnd: 17.6,
  plungeMax: 23.0,
  drainY: 0.55,
};

const m = (p) => [-p[0], p[1]]; // mirror a point in x
const mirror = (path) => path.map(m);

function arcPoints(cx, cy, r, a0, a1, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

const T = {
  left: -2.6,
  right: 2.6,
  laneRight: 3.1,
  laneFloorY: 0.5,
  sepTopY: 9.9,
  arcCx: 0.25,
  arcCy: 9.6,
  arcR: 2.85,
  top: 12.45,
};

const DIVIDER_L = [[-2.12, 3.3], [-2.12, 2.15], [-TUNE.flipperPivotX, TUNE.flipperPivotY]];
const SLING_L = { a: [-1.68, 3.75], b: [-1.68, 2.45], c: [-1.05, 2.02] };
const GUIDE_L = [[-2.0, 9.0], [-2.0, 7.2], [-1.55, 5.9]];
// the right guide ends further out than the left one, which opens the mouth of the deploy ramp
const GUIDE_R = [[2.0, 9.0], [2.0, 7.2], [1.74, 6.0]];
const BULGE_L = [[-2.6, 5.1], [-2.24, 4.3], [-2.22, 3.9]];
const BANK = { from: [-1.45, 6.55], to: [-0.25, 6.35], letters: 'SHIPIT' };
const HAMMOCK = { x: -1.42, y: 7.75, r: 0.2 };
const LANE_X = [-1.25, -0.5, 0.25, 1.0, 1.75];
const gateTopY = T.arcCy + Math.sqrt(T.arcR ** 2 - (T.right - T.arcCx) ** 2);

// Everything the renderer needs to draw the table.
export const TABLE = {
  ...T,
  walls: [
    [[T.left, T.arcCy], [T.left, 0.4]],
    BULGE_L,
    mirror(BULGE_L),
    [[T.right, T.sepTopY], [T.right, T.laneFloorY]],
    [[T.right, T.laneFloorY], [T.laneRight, T.laneFloorY], [T.laneRight, T.arcCy]],
    arcPoints(T.arcCx, T.arcCy, T.arcR, 0, Math.PI, 32),
    DIVIDER_L,
    mirror(DIVIDER_L),
    [SLING_L.a, SLING_L.b, SLING_L.c],
    mirror([SLING_L.a, SLING_L.b, SLING_L.c]),
    GUIDE_L,
    GUIDE_R,
    // prompt box (scoop) cup, open downwards
    // its roof slopes down to the left and ends on the ramp wall, so nothing can rest on it
    [[0.3, 5.92], [0.36, 6.45], [1.23, 6.68]],
    [[0.95, 6.0], [0.95, 6.58]],
    // deploy ramp entrance: left wall and back wall (the right orbit guide is its right wall)
    [[0.98, 6.02], [1.28, 6.8], [1.95, 6.97]],
    // ties the left orbit guide to the drop target bank so nothing can rest there
    [[-1.8, 6.62], [-1.47, 6.56]],
    // backboard of the SHIP IT bank, flush with the targets: a ball coming down from the bumpers rolls
    // along it and off the end instead of settling in the notch a dropped target leaves
    [BANK.from, BANK.to],
    ...LANE_X.map((x) => [[x, 10.3], [x, 10.95]]),
  ],
  posts: [{ x: -0.2, y: 6.3, r: 0.07 }], // just below the backboard's end, so a ball rolling off it cannot lodge against the post
  gate: [[T.right, T.sepTopY], [T.right, gateTopY]],
  slings: [
    { side: 'left', a: SLING_L.a, c: SLING_L.c, n: [0.94, 0.342] },
    { side: 'right', a: m(SLING_L.a), c: m(SLING_L.c), n: [-0.94, 0.342] },
  ],
  bumpers: [
    { id: 0, x: -0.75, y: 8.9 },
    { id: 1, x: 0.95, y: 8.9 },
    { id: 2, x: 0.12, y: 7.95 },
  ],
  drops: [...BANK.letters].map((letter, i) => {
    const t = (i + 0.5) / 6;
    return {
      id: i,
      letter,
      x: BANK.from[0] + (BANK.to[0] - BANK.from[0]) * t,
      y: BANK.from[1] + (BANK.to[1] - BANK.from[1]) * t,
      angle: Math.atan2(BANK.to[1] - BANK.from[1], BANK.to[0] - BANK.from[0]),
      hw: 0.095,
      hh: 0.05,
    };
  }),
  topLanes: [0, 1, 2, 3].map((i) => ({ id: i, letter: 'VIBE'[i], x: (LANE_X[i] + LANE_X[i + 1]) / 2, y: 10.6 })),
  inlanes: [{ side: 'left', x: -1.9, y: 2.75 }, { side: 'right', x: 1.9, y: 2.75 }],
  outlanes: [{ side: 'left', x: -2.36, y: 2.6 }, { side: 'right', x: 2.36, y: 2.6 }],
  orbits: [{ side: 'left', x: -2.3, y: 7.9 }, { side: 'right', x: 2.3, y: 7.9 }],
  // a spinner in the mouth of each orbit
  spinners: [{ id: 0, side: 'left', x: -2.3, y: 6.9 }, { id: 1, side: 'right', x: 2.3, y: 6.9 }],
  // the hammock with the sleeping vibe coder: a bouncy toy that can also catch and hold a ball
  hammock: HAMMOCK,
  scoop: { x: 0.66, y: 6.27 },
  // Two ramps that cross above the table. 0: the PUBLISH ramp on the right, returns to the left inlane.
  // 1: the LAUNCH ramp up the middle (the gap between the SHIP IT bank and the Prompt Box), returns
  // to the right inlane. A ball enters when it crosses the mouth moving along `dir` fast enough.
  ramps: [
    {
      id: 0, name: 'publish', x: 1.47, y: 6.45, r: 0.22, dir: [0.327, 0.945],
      path: [[1.47, 6.5, 0.0], [1.72, 7.5, 0.55], [1.35, 9.1, 0.85], [-0.5, 9.75, 0.9], [-1.75, 8.9, 0.85],
        [-2.28, 7.0, 0.7], [-2.25, 5.0, 0.5], [-1.92, 4.1, 0.32], [-1.9, 3.6, 0.14]],
    },
    {
      id: 1, name: 'launch', x: 0.07, y: 6.38, r: 0.13, dir: [0, 1],
      path: [[0.07, 6.38, 0.0], [0.05, 7.1, 0.55], [-0.3, 8.3, 1.0], [-0.2, 9.5, 1.3], [0.95, 10.0, 1.35],
        [2.0, 9.0, 1.15], [2.3, 7.2, 0.85], [2.27, 5.0, 0.5], [1.93, 4.1, 0.32], [1.9, 3.6, 0.14]],
    },
  ],
  // Stand-up targets on the side walls: F-I-X on the left, Y-E-S on the right (the two things a
  // vibe coder ever types). `nx` is the direction the face looks.
  standups: [
    ...['F', 'I', 'X'].map((letter, i) => ({ id: i, bank: 'fix', letter, x: -2.5, y: 5.8 - i * 0.25, nx: 1, hw: 0.04, hh: 0.1 })),
    ...['Y', 'E', 'S'].map((letter, i) => ({ id: 3 + i, bank: 'yes', letter, x: 2.5, y: 5.8 - i * 0.25, nx: -1, hw: 0.04, hh: 0.1 })),
  ],
  // the REAL USER target: one small round target on the tip of the left orbit guide. Hard to hit on purpose.
  userTarget: { x: -1.53, y: 5.83, r: 0.1 },
  // the AUTOSAVE post: comes up between the flippers for a while and closes the centre drain
  centerPost: { x: 0, y: 0.86, r: 0.1 },
  upperFlipper: {
    x: TUNE.upperFlipperPivotX, y: TUNE.upperFlipperPivotY, length: TUNE.upperFlipperLength, radius: TUNE.upperFlipperRadius,
    rest: TUNE.upperFlipperRest, up: TUNE.upperFlipperUp,
  },
  magnet: { x: -0.56, y: 5.14, r: 0.24 },
};
// Catmull-Rom through the points of a ramp, re-parametrised by arc length.
function buildRamp(P) {
  const at = (u) => {
    const i = Math.min(P.length - 2, Math.floor(u));
    const t = u - i;
    const p0 = P[Math.max(0, i - 1)];
    const p1 = P[i];
    const p2 = P[i + 1];
    const p3 = P[Math.min(P.length - 1, i + 2)];
    return [0, 1, 2].map(
      (k) =>
        0.5 *
        (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t),
    );
  };
  const N = 240;
  const pts = [];
  const len = [0];
  for (let i = 0; i <= N; i++) {
    pts.push(at(((P.length - 1) * i) / N));
    if (i) len.push(len[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])));
  }
  return { pts, len, total: len[N] };
}
// s in 0..1 along a built ramp, by distance. Returns [x, y, height].
function pointOn(R, s) {
  const d = Math.max(0, Math.min(1, s)) * R.total;
  let i = 1;
  while (i < R.len.length - 1 && R.len[i] < d) i++;
  const t = (d - R.len[i - 1]) / (R.len[i] - R.len[i - 1] || 1);
  return R.pts[i - 1].map((v, k) => v + (R.pts[i][k] - v) * t);
}
const RAMPS = TABLE.ramps.map((r) => buildRamp(r.path));
export const RAMP_LENGTHS = RAMPS.map((r) => r.total);

// s in 0..1 along ramp `id` of the SHIP IT! table. Returns [x, y, height].
export function rampPoint(s, id = 0) {
  return pointOn(RAMPS[id], s);
}

// table: the layout (TABLE by default). table.tune may override any value of TUNE for this table.
export function createSim(RAPIER, table = TABLE) {
  const tune = { ...TUNE, ...table.tune };
  const ramps = (table.ramps || []).map((r) => buildRamp(r.path));
  const world = new RAPIER.World({ x: 0, y: -tune.gravity });
  world.timestep = DT;
  const events = new RAPIER.EventQueue(true);
  const MAX = RAPIER.CoefficientCombineRule.Max;
  const EV = RAPIER.ActiveEvents.COLLISION_EVENTS;

  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const elements = new Map(); // collider handle -> { kind, ... }
  const ballByHandle = new Map();
  const out = []; // game events produced by step()
  const balls = [];
  const state = { flippersEnabled: true, postUp: false };

  function segment(a, b, radius = tune.wallRadius, restitution = tune.wallRestitution) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    return world.createCollider(
      RAPIER.ColliderDesc.capsule(Math.hypot(dx, dy) / 2, radius)
        .setTranslation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        .setRotation(Math.atan2(dy, dx) - Math.PI / 2)
        .setRestitution(restitution)
        .setRestitutionCombineRule(MAX)
        .setFriction(0.1),
      fixed,
    );
  }
  function sensor(desc, x, y, info) {
    const c = world.createCollider(desc.setTranslation(x, y).setSensor(true).setActiveEvents(EV), fixed);
    elements.set(c.handle, info);
    return c;
  }

  for (const path of table.walls) {
    for (let i = 0; i < path.length - 1; i++) segment(path[i], path[i + 1]);
  }
  for (const p of table.posts || []) {
    world.createCollider(
      RAPIER.ColliderDesc.ball(p.r).setTranslation(p.x, p.y).setRestitution(0.5).setRestitutionCombineRule(MAX),
      fixed,
    );
  }
  const gate = segment(table.gate[0], table.gate[1]);
  gate.setEnabled(false);

  for (const s of table.slings || []) {
    const c = segment(s.a, s.c, tune.wallRadius, 0.2);
    c.setActiveEvents(EV);
    elements.set(c.handle, { kind: 'sling', ...s });
  }
  for (const b of table.bumpers || []) {
    const c = world.createCollider(
      RAPIER.ColliderDesc.ball(tune.bumperRadius).setTranslation(b.x, b.y).setRestitution(0.3).setActiveEvents(EV),
      fixed,
    );
    elements.set(c.handle, { kind: 'bumper', ...b });
  }
  const drops = (table.drops || []).map((d) => {
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(d.hw, d.hh)
        .setTranslation(d.x, d.y)
        .setRotation(d.angle)
        .setRestitution(0.35)
        .setRestitutionCombineRule(MAX)
        .setActiveEvents(EV),
      fixed,
    );
    const drop = { ...d, collider, down: false };
    elements.set(collider.handle, { kind: 'drop', drop });
    return drop;
  });

  const round = (o, restitution, info) => {
    const c = world.createCollider(
      RAPIER.ColliderDesc.ball(o.r).setTranslation(o.x, o.y).setRestitution(restitution).setRestitutionCombineRule(MAX).setActiveEvents(EV),
      fixed,
    );
    elements.set(c.handle, info);
    return c;
  };
  if (table.hammock) round(table.hammock, 0.75, { kind: 'hammock' });
  if (table.userTarget) round(table.userTarget, 0.55, { kind: 'user' });
  for (const t of table.standups || []) {
    const c = world.createCollider(
      RAPIER.ColliderDesc.cuboid(t.hw, t.hh).setTranslation(t.x, t.y).setRestitution(0.45).setRestitutionCombineRule(MAX).setActiveEvents(EV),
      fixed,
    );
    elements.set(c.handle, { kind: 'standup', ...t });
  }
  const post = table.centerPost && world.createCollider(
    RAPIER.ColliderDesc.ball(table.centerPost.r).setTranslation(table.centerPost.x, table.centerPost.y).setRestitution(0.55).setRestitutionCombineRule(MAX).setActiveEvents(EV),
    fixed,
  );
  if (post) {
    post.setEnabled(false);
    // a ball that strikes the raised post is reported as { type: 'post' }, so the rules can count the save
    elements.set(post.handle, { kind: 'post' });
  }
  function setPost(up) {
    state.postUp = !!up && !!post;
    post?.setEnabled(state.postUp);
  }

  const box = (hw, hh) => RAPIER.ColliderDesc.cuboid(hw, hh);
  for (const l of table.topLanes || []) sensor(box(0.22, 0.04), l.x, l.y, { kind: 'lane', id: l.id });
  for (const l of table.inlanes || []) sensor(box(0.1, 0.04), l.x, l.y, { kind: 'inlane', side: l.side });
  for (const l of table.outlanes || []) sensor(box(0.12, 0.04), l.x, l.y, { kind: 'outlane', side: l.side });
  for (const l of table.orbits || []) sensor(box(0.22, 0.04), l.x, l.y, { kind: 'orbit', side: l.side });
  for (const sp of table.spinners || []) sensor(box(0.22, 0.04), sp.x, sp.y, { kind: 'spinner', id: sp.id });
  if (table.scoop) sensor(RAPIER.ColliderDesc.ball(0.16), table.scoop.x, table.scoop.y, { kind: 'scoop' });
  if (table.magnet) sensor(RAPIER.ColliderDesc.ball(table.magnet.r), table.magnet.x, table.magnet.y, { kind: 'magnet' });
  for (const r of table.ramps || []) sensor(RAPIER.ColliderDesc.ball(r.r), r.x, r.y, { kind: 'ramp', ramp: r });

  function buildFlipper({ side, x, y, length, radius, rest, up, activeEvents = false }) {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y).setRotation(rest),
    );
    const desc = RAPIER.ColliderDesc.capsule(length / 2, radius)
      .setTranslation(length / 2, 0)
      .setRotation(Math.PI / 2)
      .setRestitution(tune.flipperRestitution)
      .setRestitutionCombineRule(MAX)
      .setFriction(tune.flipperFriction);
    if (activeEvents) desc.setActiveEvents(EV);
    const collider = world.createCollider(desc, body);
    return { side, body, collider, rest, up, angle: rest, pressed: false, moving: 0, justDropped: 0, restitution: tune.flipperRestitution };
  }
  function makeFlipper(side) {
    const s = side === 'left' ? -1 : 1;
    return buildFlipper({
      side,
      x: s * tune.flipperPivotX,
      y: tune.flipperPivotY,
      length: tune.flipperLength,
      radius: tune.flipperRadius,
      rest: side === 'left' ? tune.flipperRest : Math.PI - tune.flipperRest,
      up: side === 'left' ? tune.flipperUp : Math.PI - tune.flipperUp,
    });
  }
  const flippers = {
    left: makeFlipper('left'),
    right: makeFlipper('right'),
  };
  // an optional extra flipper, worked by the right flipper button
  if (table.upperFlipper) {
    flippers.upper = buildFlipper({ side: 'upper', ...table.upperFlipper, activeEvents: true });
    elements.set(flippers.upper.collider.handle, { kind: 'upperFlipper' });
  }

  function updateGate() {
    gate.setEnabled(!balls.some((b) => b.inLane));
  }

  // Without arguments the ball is placed on the plunger.
  function spawnBall(x, y) {
    const inLane = x === undefined;
    if (inLane) {
      x = (table.right + table.laneRight) / 2;
      y = table.laneFloorY + tune.wallRadius + tune.ballRadius + 0.01;
    }
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, y)
        .setCcdEnabled(true)
        .setLinearDamping(tune.ballDamping)
        .setAngularDamping(0.4),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(tune.ballRadius).setRestitution(0).setFriction(tune.ballFriction).setDensity(1),
      body,
    );
    // held: null | 'scoop' | 'ramp' | 'undo' | 'hammock' | 'magnet'. pos is what the renderer draws (z > 0 on a ramp).
    const ball = { body, collider, inLane, held: null, rampS: 0, rampId: 0, magnet: null, magnetCool: 0, pos: { x, y, z: 0 }, lastV: { x: 0, y: 0 } };
    ballByHandle.set(collider.handle, ball);
    balls.push(ball);
    updateGate();
    return ball;
  }

  function removeBall(ball) {
    ballByHandle.delete(ball.collider.handle);
    world.removeRigidBody(ball.body);
    balls.splice(balls.indexOf(ball), 1);
    updateGate();
  }

  function hold(ball, how) {
    ball.held = how;
    ball.rampS = 0;
    ball.body.setLinvel({ x: 0, y: 0 }, false);
    ball.body.setEnabled(false);
  }

  function release(ball, x, y, vx, vy) {
    ball.held = null;
    ball.body.setEnabled(true);
    ball.body.setTranslation({ x, y }, true);
    ball.body.setLinvel({ x: vx, y: vy }, true);
    ball.body.setAngvel(0, true);
    ball.lastV.x = vx;
    ball.lastV.y = vy;
    ball.pos.x = x;
    ball.pos.y = y;
    ball.pos.z = 0;
  }

  // UNDO: lift a ball out of an outlane and put it back in the inlane next to it.
  function undo(ball, side) {
    const p = ball.body.translation();
    hold(ball, 'undo');
    ball.undo = { t: 0, fx: p.x, fy: p.y, tx: side === 'left' ? -1.9 : 1.9, ty: 3.55 };
  }

  // Kick every ball that sits in the prompt box back out, down towards the right flipper.
  function ejectScoop() {
    for (const b of balls) {
      if (b.held !== 'scoop') continue;
      release(b, table.scoop.x, table.scoop.y - 0.3, (Math.random() - 0.5) * 0.3, -3.2);
      out.push({ type: 'eject' });
    }
  }

  // The hammock catches a ball (the rules decide when) and tips it out again a little later.
  function catchInHammock(ball) {
    hold(ball, 'hammock');
    ball.pos.x = table.hammock.x;
    ball.pos.y = table.hammock.y;
    ball.pos.z = 0.3;
  }
  function ejectHammock() {
    for (const b of balls) {
      if (b.held !== 'hammock') continue;
      release(b, table.hammock.x + 0.42, table.hammock.y - 0.12, 2.2 + Math.random() * 0.6, -1);
      out.push({ type: 'hammockOut' });
    }
  }

  // The hallucination magnet catches a ball in the centre of the table, swirls it, and fires it upward.
  function catchInMagnet(ball, vx, vy) {
    if (vx === undefined || vy === undefined) {
      const a = Math.PI / 2 + (Math.random() - 0.5) * 0.55;
      const sp = 14 + Math.random() * 4;
      vx = Math.cos(a) * sp;
      vy = Math.sin(a) * sp;
    }
    const p = ball.held ? ball.pos : ball.body.translation();
    const dx = p.x - table.magnet.x;
    const dy = p.y - table.magnet.y;
    hold(ball, 'magnet');
    ball.magnet = { t: 0, r0: Math.hypot(dx, dy), a0: Math.atan2(dy, dx), vx, vy };
  }

  function ballOnPlunger() {
    return balls.find((b) => {
      if (!b.inLane || b.held) return false;
      const p = b.body.translation();
      const v = b.body.linvel();
      return p.y < table.laneFloorY + 0.6 && Math.hypot(v.x, v.y) < 0.6;
    });
  }

  function plunge(power) {
    const b = ballOnPlunger();
    if (!b) return false;
    const p = Math.max(0, Math.min(1, power));
    const vy = p < 0.15
      ? tune.plungeMin + ((tune.plungeGate - 0.05 - tune.plungeMin) * (p / 0.15))
      : p < 0.82
        ? tune.plungeGate + ((tune.plungeLanesEnd - tune.plungeGate) * ((p - 0.15) / 0.67))
        : tune.plungeLanesEnd + ((tune.plungeMax - tune.plungeLanesEnd) * ((p - 0.82) / 0.18));
    b.body.setLinvel({ x: 0, y: vy }, true);
    out.push({ type: 'plunge', power: p });
    return true;
  }

  function nudge(dx, dy) {
    for (const b of balls) {
      if (b.held || b.inLane) continue;
      const v = b.body.linvel();
      b.body.setLinvel({ x: v.x + dx, y: v.y + dy }, true);
    }
  }

  function setDrop(id, down) {
    drops[id].down = down;
    drops[id].collider.setEnabled(!down);
  }
  function resetDrops() {
    drops.forEach((d) => setDrop(d.id, false));
  }

  function stepFlipper(f) {
    const prev = f.angle;
    const target = f.pressed ? f.up : f.rest;
    const max = (f.pressed ? tune.flipperUpSpeed : tune.flipperDownSpeed) * DT;
    f.angle += Math.max(-max, Math.min(max, target - f.angle));
    f.moving = Math.abs(f.angle - prev) < 1e-6 ? 0 : f.pressed ? 1 : -1;
    if (f.justDropped > 0) f.justDropped = Math.max(0, f.justDropped - DT);
    // Low bounce when held up (cradle) or right after release (drop catch).
    const rest = f.pressed && Math.abs(f.angle - f.up) < 0.02 ? 0.18
      : !f.pressed && f.justDropped > 0 ? 0.10
      : tune.flipperRestitution;
    if (rest !== f.restitution) {
      f.restitution = rest;
      f.collider.setRestitution(rest);
    }
    f.body.setNextKinematicRotation(f.angle);
  }

  function updateFlipper(f, want, emit) {
    if (want !== f.pressed) {
      if (!want && Math.abs(f.angle - f.rest) > 0.2) f.justDropped = 0.06;
      else if (want) f.justDropped = 0;
      f.pressed = want;
      if (emit) out.push({ type: want ? 'flipUp' : 'flipDown', side: f.side });
    }
    stepFlipper(f);
  }

  const contacts = [];

  function onContact(el, ball) {
    const p = ball.body.translation();
    const v = ball.lastV; // velocity before this step
    switch (el.kind) {
      case 'sling': {
        const into = -(v.x * el.n[0] + v.y * el.n[1]);
        if (into < tune.slingMinImpact) return;
        const now = ball.body.linvel();
        ball.body.setLinvel({ x: now.x + el.n[0] * tune.slingKick, y: now.y + el.n[1] * tune.slingKick }, true);
        out.push({ type: 'sling', side: el.side });
        return;
      }
      case 'bumper': {
        const dx = p.x - el.x;
        const dy = p.y - el.y;
        const d = Math.hypot(dx, dy) || 1;
        ball.body.setLinvel({ x: (dx / d) * tune.bumperKick, y: (dy / d) * tune.bumperKick }, true);
        out.push({ type: 'bumper', id: el.id });
        return;
      }
      case 'drop':
        if (el.drop.down) return;
        setDrop(el.drop.id, true);
        out.push({ type: 'drop', id: el.drop.id });
        return;
      case 'lane':
        out.push({ type: 'lane', id: el.id });
        return;
      case 'inlane':
      case 'outlane':
        if (v.y < 0) out.push({ type: el.kind, side: el.side, ball });
        return;
      case 'hammock':
        out.push({ type: 'hammock', strength: Math.hypot(v.x, v.y), ball });
        return;
      case 'user':
        out.push({ type: 'user', strength: Math.hypot(v.x, v.y) });
        return;
      case 'post':
        out.push({ type: 'post', strength: Math.hypot(v.x, v.y) });
        return;
      case 'standup':
        // only a ball driven into the face counts, not one sliding down past it
        if (v.x * el.nx > -1) return;
        out.push({ type: 'standup', id: el.id, bank: el.bank });
        return;
      case 'orbit':
        if (v.y > 2) out.push({ type: 'orbit', side: el.side });
        return;
      case 'spinner':
        out.push({ type: 'spin', id: el.id, count: Math.max(1, Math.round(Math.abs(v.y) * 0.7)) });
        return;
      case 'scoop':
        hold(ball, 'scoop');
        ball.pos.x = table.scoop.x;
        ball.pos.y = table.scoop.y;
        ball.pos.z = -0.12;
        out.push({ type: 'scoop' });
        return;
      case 'ramp':
        if (v.x * el.ramp.dir[0] + v.y * el.ramp.dir[1] < tune.rampMinSpeed) return;
        hold(ball, 'ramp');
        ball.rampId = el.ramp.id;
        out.push({ type: 'ramp', id: el.ramp.id });
        return;
      case 'upperFlipper':
        if (flippers.upper.pressed || flippers.upper.moving > 0) out.push({ type: 'upperFlip' });
        return;
      case 'magnet':
        if (ball.magnetCool > 0) return;
        out.push({ type: 'magnet', ball, speed: Math.hypot(v.x, v.y) });
        return;
    }
  }

  function step(input) {
    updateFlipper(flippers.left, !!input.left && state.flippersEnabled, true);
    updateFlipper(flippers.right, !!input.right && state.flippersEnabled, true);
    if (flippers.upper) updateFlipper(flippers.upper, !!input.right && state.flippersEnabled, false);

    world.step(events);

    contacts.length = 0;
    events.drainCollisionEvents((h1, h2, started) => {
      if (started) contacts.push(h1, h2);
    });
    for (let i = 0; i < contacts.length; i += 2) {
      const el = elements.get(contacts[i]) || elements.get(contacts[i + 1]);
      const ball = ballByHandle.get(contacts[i]) || ballByHandle.get(contacts[i + 1]);
      if (el && ball && !ball.held) onContact(el, ball);
    }

    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (b.held === 'ramp') {
        b.rampS += (tune.rampRideSpeed * DT) / ramps[b.rampId].total;
        const q = pointOn(ramps[b.rampId], b.rampS);
        b.pos.x = q[0];
        b.pos.y = q[1];
        b.pos.z = q[2];
        if (b.rampS >= 1) {
          release(b, q[0], q[1], 0, -2.5);
          out.push({ type: 'rampDone', id: b.rampId });
        }
        continue;
      }
      if (b.held === 'undo') {
        const u = b.undo;
        u.t += DT / 0.75;
        const k = Math.min(1, u.t);
        const e = k * k * (3 - 2 * k);
        b.pos.x = u.fx + (u.tx - u.fx) * e;
        b.pos.y = u.fy + (u.ty - u.fy) * e;
        b.pos.z = Math.sin(k * Math.PI) * 0.7;
        if (k >= 1) {
          release(b, u.tx, u.ty, 0, -2);
          out.push({ type: 'undoDone' });
        }
        continue;
      }
      if (b.held === 'magnet') {
        const mg = b.magnet;
        mg.t += DT / 0.85;
        const k = Math.min(1, mg.t);
        const r = mg.r0 * (1 - k) + 0.05 * Math.sin(k * Math.PI);
        const a = mg.a0 + (k + k * k) * Math.PI * 3.5;
        b.pos.x = table.magnet.x + Math.cos(a) * r;
        b.pos.y = table.magnet.y + Math.sin(a) * r;
        b.pos.z = Math.sin(k * Math.PI) * 0.12;
        if (k >= 1) {
          b.magnet = null;
          b.magnetCool = 0.25;
          release(b, table.magnet.x, table.magnet.y, mg.vx, mg.vy);
          out.push({ type: 'magnetDone' });
        }
        continue;
      }
      if (b.held) continue;
      if (b.magnetCool > 0) b.magnetCool = Math.max(0, b.magnetCool - DT);

      const p = b.body.translation();
      const v = b.body.linvel();
      const speed = Math.hypot(v.x, v.y);
      if (speed > tune.maxBallSpeed) {
        const k = tune.maxBallSpeed / speed;
        b.body.setLinvel({ x: v.x * k, y: v.y * k }, true);
      }
      // A sudden change of velocity is a hit; the renderer and the sound use it.
      const dv = Math.hypot(v.x - b.lastV.x, v.y - b.lastV.y);
      if (dv > 2.5) out.push({ type: 'hit', strength: dv, x: p.x, y: p.y });
      b.lastV.x = v.x;
      b.lastV.y = v.y;
      b.pos.x = p.x;
      b.pos.y = p.y;
      b.pos.z = 0;

      if (b.inLane && p.x < table.right - 0.2) {
        b.inLane = false;
        updateGate();
        out.push({ type: 'laneExit' });
      }
      // The gate at the top of the shooter lane stands open while a ball is being launched, so with several balls
      // in play one of them can drop back into the lane. It belongs to the plunger again (otherwise it would sit
      // there for ever, out of reach); `auto` asks the rules to fire it straight back out.
      if (!b.inLane && !b.held && p.x > table.right + tune.ballRadius && p.y < table.sepTopY) {
        b.inLane = true;
        b.auto = true;
        updateGate();
        out.push({ type: 'laneBack' });
      }
      if (p.y < tune.drainY) {
        removeBall(b);
        out.push({ type: 'drain', x: p.x });
      }
    }
  }

  function takeEvents() {
    return out.splice(0, out.length);
  }

  return {
    table, tune, world, balls, flippers, drops, state,
    spawnBall, removeBall, release, ejectScoop, catchInHammock, ejectHammock, catchInMagnet, setPost, undo, plunge, ballOnPlunger, nudge, setDrop, resetDrops, step, takeEvents,
  };
}
