// Apex Lane — top-down endless highway dodger on HTML5 Canvas.
// All graphics are generated in code and pre-rendered to sprites for a steady 60fps.

export const W = 450; // logical width  (all game math uses these units)
export const H = 800; // logical height
// Creator credit — drawn into the canvas itself (start splash + roadside watermark).
export const CREATOR = "DEVANSH MANGAL";
const CREDIT_SECS = 3.2;

const LANES = 4;
const ROAD_X = 45;
const ROAD_W = 360;
const LANE_W = ROAD_W / LANES;
const laneX = (i) => ROAD_X + LANE_W * (i + 0.5);

const PLAYER_Y = H - 150; // player car centre
const CAR_W = 50;
const CAR_H = 92;
const TRAFFIC_REL = 0.62; // traffic screen speed as a share of your scroll speed
const KMH_PER_PX = 0.22; // display speed: px/s → km/h
const M_PER_PX = KMH_PER_PX / 3.6;
const PTS_PER_PX = 0.1; // distance score
const COIN_PTS = 100;
const NITRO_SECS = 6;
const COMBO_STEP = 0.2;
const COMBO_MAX = 3;
const COMBO_TIMEOUT = 5;

export const TIERS = {
  Street: { speed: 1.0, score: 1.0, color: "#ff3d6e", stripe: "#ffe3ea", label: "Street" },
  Sport: { speed: 1.15, score: 1.25, color: "#ffb020", stripe: "#1b1030", label: "Sport" },
  Hyper: { speed: 1.3, score: 1.6, color: "#2ef2ff", stripe: "#ff2ea6", label: "Hyper" },
};

const TRAFFIC_COLORS = ["#7c5cff", "#22c55e", "#f97316", "#e11d48", "#0ea5e9", "#facc15", "#9ca3af", "#ec4899", "#14b8a6"];

// ── helpers ───────────────────────────────────────────────────
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) {
    g.roundRect(x, y, w, h, r);
  } else {
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const gg = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${gg},${b})`;
}

// Off-screen sprite: drawFn draws inside a (w × h) box offset by pad.
function makeSprite(w, h, pad, res, drawFn) {
  const c = document.createElement("canvas");
  c.width = Math.ceil((w + pad * 2) * res);
  c.height = Math.ceil((h + pad * 2) * res);
  const g = c.getContext("2d");
  g.scale(res, res);
  g.translate(pad, pad);
  drawFn(g);
  return { canvas: c, w, h, pad };
}

function drawCar(g, w, h, color, opts = {}) {
  // drop shadow
  g.fillStyle = "rgba(0,0,0,0.5)";
  rr(g, 4, 8, w, h, 12);
  g.fill();

  // underglow for the player
  if (opts.underglow) {
    g.save();
    g.shadowColor = opts.underglow;
    g.shadowBlur = 22;
    g.fillStyle = opts.underglow;
    g.globalAlpha = 0.55;
    rr(g, 2, 6, w - 4, h - 12, 12);
    g.fill();
    g.restore();
  }

  // body
  const body = g.createLinearGradient(0, 0, w, 0);
  body.addColorStop(0, shade(color, -60));
  body.addColorStop(0.22, color);
  body.addColorStop(0.5, shade(color, 30));
  body.addColorStop(0.78, color);
  body.addColorStop(1, shade(color, -60));
  g.fillStyle = body;
  rr(g, 0, 0, w, h, opts.truck ? 6 : 13);
  g.fill();

  if (opts.truck) {
    // cab
    g.fillStyle = shade(color, -25);
    rr(g, 2, 2, w - 4, h * 0.22, 6);
    g.fill();
    g.fillStyle = "#9fd3ff";
    rr(g, 6, h * 0.05, w - 12, h * 0.08, 3);
    g.fill();
    // trailer panels
    g.fillStyle = "#e5e7eb";
    rr(g, 3, h * 0.26, w - 6, h * 0.72, 4);
    g.fill();
    g.strokeStyle = "rgba(0,0,0,0.18)";
    g.lineWidth = 1.5;
    for (let i = 1; i < 6; i++) {
      const y = h * 0.26 + (h * 0.72 * i) / 6;
      g.beginPath();
      g.moveTo(5, y);
      g.lineTo(w - 5, y);
      g.stroke();
    }
    g.fillStyle = color;
    g.fillRect(3, h * 0.55, w - 6, 8);
  } else {
    // hood line
    g.strokeStyle = "rgba(255,255,255,0.18)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(w * 0.5, 6);
    g.lineTo(w * 0.5, h * 0.24);
    g.stroke();

    // windshield
    const ws = g.createLinearGradient(0, h * 0.24, 0, h * 0.4);
    ws.addColorStop(0, "#bfe6ff");
    ws.addColorStop(1, "#2a3c66");
    g.fillStyle = ws;
    g.beginPath();
    g.moveTo(w * 0.14, h * 0.4);
    g.lineTo(w * 0.22, h * 0.25);
    g.lineTo(w * 0.78, h * 0.25);
    g.lineTo(w * 0.86, h * 0.4);
    g.closePath();
    g.fill();

    // roof
    g.fillStyle = shade(color, -45);
    rr(g, w * 0.16, h * 0.4, w * 0.68, h * 0.26, 6);
    g.fill();

    // rear window
    g.fillStyle = "#1d2a4a";
    g.beginPath();
    g.moveTo(w * 0.16, h * 0.66);
    g.lineTo(w * 0.84, h * 0.66);
    g.lineTo(w * 0.78, h * 0.76);
    g.lineTo(w * 0.22, h * 0.76);
    g.closePath();
    g.fill();

    // mirrors
    g.fillStyle = shade(color, -40);
    rr(g, -4, h * 0.3, 6, 9, 2);
    g.fill();
    rr(g, w - 2, h * 0.3, 6, 9, 2);
    g.fill();

    // racing stripes
    if (opts.stripe) {
      g.fillStyle = opts.stripe;
      g.globalAlpha = 0.9;
      g.fillRect(w * 0.4, 2, w * 0.07, h * 0.23);
      g.fillRect(w * 0.53, 2, w * 0.07, h * 0.23);
      g.fillRect(w * 0.4, h * 0.77, w * 0.07, h * 0.22);
      g.fillRect(w * 0.53, h * 0.77, w * 0.07, h * 0.22);
      g.globalAlpha = 1;
    }
  }

  // headlights
  g.save();
  g.shadowColor = "#fff6c8";
  g.shadowBlur = 10;
  g.fillStyle = "#fffbe6";
  rr(g, w * 0.1, 1, w * 0.22, 5, 2);
  g.fill();
  rr(g, w * 0.68, 1, w * 0.22, 5, 2);
  g.fill();
  // taillights
  g.shadowColor = "#ff1e3c";
  g.shadowBlur = 12;
  g.fillStyle = "#ff2b4a";
  rr(g, w * 0.08, h - 6, w * 0.24, 5, 2);
  g.fill();
  rr(g, w * 0.68, h - 6, w * 0.24, 5, 2);
  g.fill();
  g.restore();
}

function drawStar(g, cx, cy, r1, r2, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = (Math.PI * i) / n - Math.PI / 2;
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath();
}

// ── Game ──────────────────────────────────────────────────────
export class Game {
  constructor(canvas, sfx, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sfx = sfx;
    this.cb = callbacks;
    this.state = "idle"; // idle | running | paused | crashing | over
    this.tier = "Street";
    this.res = 0;
    this.scale = 1;
    this.dpr = 1;
    this.sprites = null;
    this.bgLayer = null;
    this.best = 0;
    try {
      this.best = parseInt(localStorage.getItem("apexlane_best") || "0", 10) || 0;
    } catch (_) {}
    this._reset();
    this._last = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ── sizing ──
  resize(cssW, cssH) {
    const scale = Math.max(0.2, Math.min(cssW / W, cssH / H));
    this.scale = scale;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const outW = Math.round(W * scale);
    const outH = Math.round(H * scale);
    this.canvas.style.width = outW + "px";
    this.canvas.style.height = outH + "px";
    this.canvas.width = Math.round(outW * this.dpr);
    this.canvas.height = Math.round(outH * this.dpr);
    const res = Math.min(3, Math.max(1, Math.ceil(scale * this.dpr * 2) / 2));
    if (res !== this.res || !this.sprites) {
      this.res = res;
      this._buildSprites();
    }
    this._buildBackground();
    if (this.state !== "running") this._render(0);
  }

  _buildSprites() {
    const res = this.res;
    const s = {};
    s.player = {};
    for (const [k, t] of Object.entries(TIERS)) {
      s.player[k] = makeSprite(CAR_W, CAR_H, 26, res, (g) =>
        drawCar(g, CAR_W, CAR_H, t.color, { stripe: t.stripe, underglow: t.color })
      );
    }
    s.traffic = TRAFFIC_COLORS.map((c) => makeSprite(CAR_W, CAR_H - 4, 16, res, (g) => drawCar(g, CAR_W, CAR_H - 4, c)));
    s.trucks = ["#2563eb", "#dc2626", "#16a34a"].map((c) =>
      makeSprite(56, 150, 16, res, (g) => drawCar(g, 56, 150, c, { truck: true }))
    );
    s.beam = makeSprite(CAR_W + 40, 150, 0, res, (g) => {
      const grd = g.createLinearGradient(0, 150, 0, 0);
      grd.addColorStop(0, "rgba(255,248,210,0.35)");
      grd.addColorStop(1, "rgba(255,248,210,0)");
      g.fillStyle = grd;
      for (const cx of [20 + CAR_W * 0.21, 20 + CAR_W * 0.79]) {
        g.beginPath();
        g.moveTo(cx - 5, 150);
        g.lineTo(cx + 5, 150);
        g.lineTo(cx + 22, 0);
        g.lineTo(cx - 22, 0);
        g.closePath();
        g.fill();
      }
    });
    s.coin = makeSprite(28, 28, 18, res, (g) => {
      g.shadowColor = "#ffd23f";
      g.shadowBlur = 18;
      const grd = g.createRadialGradient(10, 9, 2, 14, 14, 14);
      grd.addColorStop(0, "#fff7c2");
      grd.addColorStop(0.5, "#ffd23f");
      grd.addColorStop(1, "#c98a00");
      g.fillStyle = grd;
      g.beginPath();
      g.arc(14, 14, 13, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = "rgba(120,70,0,0.6)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(14, 14, 9.5, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = "#fff3b0";
      drawStar(g, 14, 14, 6, 2.6);
      g.fill();
    });
    s.nitro = makeSprite(34, 34, 22, res, (g) => {
      g.shadowColor = "#2ef2ff";
      g.shadowBlur = 22;
      g.fillStyle = "#0b2c4a";
      g.strokeStyle = "#2ef2ff";
      g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        g.lineTo(17 + Math.cos(a) * 16, 17 + Math.sin(a) * 16);
      }
      g.closePath();
      g.fill();
      g.stroke();
      g.shadowBlur = 8;
      g.fillStyle = "#c9fbff";
      g.beginPath();
      g.moveTo(19, 5);
      g.lineTo(9, 19);
      g.lineTo(16, 19);
      g.lineTo(14, 29);
      g.lineTo(25, 14);
      g.lineTo(18, 14);
      g.closePath();
      g.fill();
    });
    s.lamp = makeSprite(8, 8, 16, res, (g) => {
      g.shadowColor = "#ff4fd8";
      g.shadowBlur = 16;
      g.fillStyle = "#ffd6f6";
      g.beginPath();
      g.arc(4, 4, 4, 0, Math.PI * 2);
      g.fill();
    });
    this.sprites = s;
  }

  _buildBackground() {
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext("2d");
    const k = this.scale * this.dpr;
    g.scale(k, k);
    // sky / shoulders
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#120a2e");
    bg.addColorStop(1, "#1c0b33");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // asphalt
    const asp = g.createLinearGradient(ROAD_X, 0, ROAD_X + ROAD_W, 0);
    asp.addColorStop(0, "#15151f");
    asp.addColorStop(0.5, "#22222e");
    asp.addColorStop(1, "#15151f");
    g.fillStyle = asp;
    g.fillRect(ROAD_X, 0, ROAD_W, H);
    // grain
    g.fillStyle = "rgba(255,255,255,0.035)";
    for (let i = 0; i < 1400; i++) g.fillRect(ROAD_X + Math.random() * ROAD_W, Math.random() * H, 1.2, 1.2);
    // glowing edge lines
    g.save();
    g.shadowColor = "#2ef2ff";
    g.shadowBlur = 12;
    g.fillStyle = "#9ffbff";
    g.fillRect(ROAD_X + 4, 0, 3, H);
    g.fillRect(ROAD_X + ROAD_W - 7, 0, 3, H);
    g.restore();
    // permanent roadside credit watermark (left shoulder, reads bottom → top)
    g.save();
    g.translate(8, H - 24);
    g.rotate(-Math.PI / 2);
    if ("letterSpacing" in g) g.letterSpacing = "2px";
    g.font = "700 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.textBaseline = "middle";
    g.fillStyle = "rgba(255,255,255,0.34)";
    g.fillText("CREATED BY " + CREATOR, 0, 0);
    g.restore();
    this.bgLayer = c;
  }

  // ── run lifecycle ──
  _reset() {
    this.scroll = 0; // world px travelled (for road markings)
    this.speed = 220; // px/s
    this.elapsed = 0;
    this.distancePx = 0;
    this.score = 0;
    this.coins = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.nitro = 0;
    this.lastNitroAt = -99;
    this.topSpeed = 0;
    this.lane = 1;
    this.px = laneX(1);
    this.tilt = 0;
    this.traffic = [];
    this.pickups = [];
    this.particles = [];
    this.floaters = [];
    this.rowTop = 0;
    this.prevFree = [0, 1, 2, 3];
    this.firstRow = true;
    this.shake = 0;
    this.crashTimer = 0;
    this.speedLines = [];
    this.creditT = CREDIT_SECS; // splash hidden until a race starts
  }

  setTier(t) {
    if (TIERS[t]) this.tier = t;
    if (this.state !== "running") this._render(0);
  }

  start() {
    this._reset();
    this.state = "running";
    this.creditT = 0; // show "Created by" splash for the first seconds of every race
    this.sfx.unlock();
    this.sfx.start();
    this.sfx.startEngine();
    this.cb.onState && this.cb.onState(this.state);
  }

  pause() {
    if (this.state !== "running") return;
    this.state = "paused";
    this.sfx.stopEngine();
    this.cb.onState && this.cb.onState(this.state);
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = "running";
    this._last = performance.now();
    this.sfx.unlock();
    this.sfx.startEngine();
    this.cb.onState && this.cb.onState(this.state);
  }

  toIdle() {
    this._reset();
    this.state = "idle";
    this.sfx.stopEngine();
    this.cb.onState && this.cb.onState(this.state);
  }

  steer(dir) {
    if (this.state !== "running") return;
    const next = clamp(this.lane + dir, 0, LANES - 1);
    if (next !== this.lane) {
      this.lane = next;
      this.sfx.laneChange();
    }
  }

  get multiplier() {
    return TIERS[this.tier].score * this.combo * (this.nitro > 0 ? 2 : 1);
  }

  // ── main loop ──
  _loop(now) {
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (dt > 0.05) dt = 0.05; // tab switches / hitches
    if (dt < 0) dt = 0;
    this._update(dt);
    this._render(dt);
    requestAnimationFrame(this._loop);
  }

  _update(dt) {
    const st = this.state;
    if (st === "paused" || st === "over") {
      this._updateParticles(dt);
      return;
    }

    if (st === "idle") {
      this.speed = 220;
      this.scroll += this.speed * dt;
      this.px = laneX(1) + LANE_W * 0.5;
      this.tilt = 0;
      return;
    }

    const tier = TIERS[this.tier];

    if (st === "crashing") {
      this.crashTimer += dt;
      this.speed = Math.max(0, this.speed - 1600 * dt);
      this.scroll += this.speed * dt;
      const dy = this.speed * TRAFFIC_REL * dt;
      for (const c of this.traffic) c.y += dy;
      this.shake = Math.max(0, this.shake - dt * 30);
      this._updateParticles(dt);
      if (this.crashTimer > 1.1) this._finish();
      return;
    }

    // running
    this.elapsed += dt;
    if (this.creditT < CREDIT_SECS) this.creditT += dt;
    const t = this.elapsed;
    const d = clamp(t / 120, 0, 1); // difficulty 0 → 1 over two minutes
    const base = 420 * (1 + 1.4 * (1 - Math.exp(-t / 60))) * tier.speed;
    const target = base * (this.nitro > 0 ? 1.25 : 1);
    this.speed = lerp(this.speed, target, 1 - Math.exp(-dt * 3));
    this.topSpeed = Math.max(this.topSpeed, this.speed);
    const travel = this.speed * dt;
    this.scroll += travel;
    this.distancePx += travel;

    // timers
    if (this.nitro > 0) this.nitro = Math.max(0, this.nitro - dt);
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    this.score += travel * PTS_PER_PX * this.multiplier;

    // player steering (critically-damped spring toward lane centre)
    const tx = laneX(this.lane);
    const prev = this.px;
    this.px = lerp(this.px, tx, 1 - Math.exp(-dt * 18));
    const vx = (this.px - prev) / Math.max(dt, 1e-4);
    this.tilt = lerp(this.tilt, clamp(vx / 2400, -0.22, 0.22), 1 - Math.exp(-dt * 20));

    // traffic & pickups move down together
    const dy = this.speed * TRAFFIC_REL * dt;
    for (const c of this.traffic) c.y += dy;
    for (const p of this.pickups) {
      p.y += dy;
      p.phase += dt * 5;
    }
    this.traffic = this.traffic.filter((c) => c.y - c.h / 2 < H + 40);
    this.pickups = this.pickups.filter((p) => !p.taken && p.y < H + 40);

    // spawn rows with a guaranteed reaction-time gap
    this.rowTop += dy;
    const trafficSpeed = this.speed * TRAFFIC_REL;
    const gapSecs = this.firstRow ? 1.6 : lerp(1.05, 0.42, d);
    const clearance = trafficSpeed * gapSecs + 24;
    if (this.rowTop >= clearance) this._spawnRow(d);

    // nitro exhaust
    if (this.nitro > 0) {
      for (let i = 0; i < 2; i++) {
        this.particles.push({
          x: this.px + rand(-12, 12),
          y: PLAYER_Y + CAR_H / 2 + 4,
          vx: rand(-20, 20),
          vy: rand(160, 320),
          life: 0,
          max: rand(0.18, 0.35),
          size: rand(3, 6),
          color: Math.random() < 0.5 ? "#2ef2ff" : "#b388ff",
          glow: true,
        });
      }
      if (Math.random() < 0.6) this.speedLines.push({ x: rand(ROAD_X, ROAD_X + ROAD_W), y: -40, len: rand(40, 110) });
    }
    for (const l of this.speedLines) l.y += this.speed * 1.6 * dt;
    this.speedLines = this.speedLines.filter((l) => l.y < H + 120);

    this._collide();
    this._updateParticles(dt);

    // engine pitch
    this.sfx.updateEngine(clamp((this.speed - 300) / 1200, 0, 1), this.nitro > 0);

    // HUD
    this.cb.onHud &&
      this.cb.onHud({
        score: Math.floor(this.score),
        kmh: Math.round(this.speed * KMH_PER_PX),
        km: (this.distancePx * M_PER_PX) / 1000,
        best: Math.max(this.best, Math.floor(this.score)),
        mult: this.multiplier,
        nitro: this.nitro / NITRO_SECS,
        combo: this.combo,
      });
  }

  _spawnRow(d) {
    const sp = this.sprites;
    // how many lanes to block (always leave ≥1 open)
    let n = 1;
    if (d > 0.12 && Math.random() < 0.22 + 0.5 * d) n = 2;
    if (d > 0.5 && Math.random() < (d - 0.5) * 0.9) n = 3;
    if (this.firstRow) n = 1;

    // keep one lane open that was ALSO open in the previous row → always a straight escape path
    const safe = this.prevFree[Math.floor(Math.random() * this.prevFree.length)];
    const candidates = [0, 1, 2, 3].filter((l) => l !== safe).sort(() => Math.random() - 0.5);
    const blocked = candidates.slice(0, n);
    const free = [0, 1, 2, 3].filter((l) => !blocked.includes(l));

    let maxH = 0;
    for (const lane of blocked) {
      const truck = d > 0.15 && Math.random() < 0.16;
      const sprite = truck
        ? sp.trucks[Math.floor(Math.random() * sp.trucks.length)]
        : sp.traffic[Math.floor(Math.random() * sp.traffic.length)];
      const h = sprite.h;
      const w = sprite.w;
      const jitter = rand(0, 26); // slight stagger so rows don't look robotic
      maxH = Math.max(maxH, h + jitter);
      this.traffic.push({ lane, x: laneX(lane) + rand(-4, 4), y: -h / 2 - jitter, w, h, sprite });
    }

    // pickups go in the gap below this new row (between it and the previous row)
    const gapTop = 0;
    const gapBottom = this.firstRow ? 300 : this.rowTop;
    const gap = gapBottom - gapTop;
    const pLane = free[Math.floor(Math.random() * free.length)];
    const nitroReady = this.nitro <= 0 && this.elapsed - this.lastNitroAt > 12 && this.elapsed > 8;
    if (gap > 90 && nitroReady && Math.random() < 0.09) {
      this.lastNitroAt = this.elapsed;
      this.pickups.push({ type: "nitro", lane: pLane, x: laneX(pLane), y: (gapTop + gapBottom) / 2, r: 18, phase: 0 });
    } else if (gap > 70 && Math.random() < 0.42) {
      const count = clamp(Math.floor((gap - 40) / 46), 1, 3);
      const mid = (gapTop + gapBottom) / 2;
      for (let i = 0; i < count; i++) {
        this.pickups.push({ type: "coin", lane: pLane, x: laneX(pLane), y: mid + (i - (count - 1) / 2) * 46, r: 14, phase: i * 0.6 });
      }
    }

    this.prevFree = free;
    this.rowTop = -maxH;
    this.firstRow = false;
  }

  _collide() {
    const pw = CAR_W - 12;
    const ph = CAR_H - 16;
    const pl = this.px - pw / 2;
    const pt = PLAYER_Y - ph / 2;
    for (const c of this.traffic) {
      const cw = c.w - 8;
      const ch = c.h - 10;
      if (pl < c.x + cw / 2 && pl + pw > c.x - cw / 2 && pt < c.y + ch / 2 && pt + ph > c.y - ch / 2) {
        this._crash(c);
        return;
      }
    }
    for (const p of this.pickups) {
      if (p.taken) continue;
      const nx = clamp(p.x, pl, pl + pw);
      const ny = clamp(p.y, pt, pt + ph);
      if ((p.x - nx) ** 2 + (p.y - ny) ** 2 < (p.r + 4) ** 2) {
        p.taken = true;
        if (p.type === "coin") {
          const pts = COIN_PTS * this.multiplier;
          this.score += pts;
          this.coins++;
          this.combo = Math.min(COMBO_MAX, +(this.combo + COMBO_STEP).toFixed(2));
          this.comboTimer = COMBO_TIMEOUT;
          this.sfx.coin();
          this._burst(p.x, p.y, "#ffd23f", 12);
          this.floaters.push({ x: p.x, y: p.y, text: `+${Math.round(pts)}`, life: 0, color: "#ffe27a" });
        } else {
          this.nitro = NITRO_SECS;
          this.sfx.nitro();
          this._burst(p.x, p.y, "#2ef2ff", 22);
          this.floaters.push({ x: p.x, y: p.y, text: "NITRO ×2", life: 0, color: "#8ffcff" });
        }
      }
    }
  }

  _burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(60, 260);
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: rand(0.25, 0.55), size: rand(2, 4), color, glow: true });
    }
  }

  _crash(car) {
    if (this.state !== "running") return;
    this.state = "crashing";
    this.crashTimer = 0;
    this.shake = 14;
    this.sfx.crash();
    this.sfx.stopEngine();
    const cx = (this.px + (car ? car.x : this.px)) / 2;
    const cy = car ? (PLAYER_Y + car.y) / 2 : PLAYER_Y;
    this._burst(cx, cy, "#ffb020", 40);
    this._burst(cx, cy, "#ff3d6e", 24);
    for (let i = 0; i < 26; i++) {
      this.particles.push({ x: cx + rand(-14, 14), y: cy + rand(-14, 14), vx: rand(-40, 40), vy: rand(-90, -20), life: 0, max: rand(0.8, 1.5), size: rand(8, 18), color: "rgba(80,80,95,0.55)", smoke: true });
    }
    this.cb.onState && this.cb.onState(this.state);
  }

  _finish() {
    this.state = "over";
    const score = Math.floor(this.score);
    const isBest = score > this.best;
    if (isBest) {
      this.best = score;
      try {
        localStorage.setItem("apexlane_best", String(score));
      } catch (_) {}
    }
    this.cb.onState && this.cb.onState(this.state);
    this.cb.onGameOver &&
      this.cb.onGameOver({
        score,
        km: (this.distancePx * M_PER_PX) / 1000,
        topKmh: Math.round(this.topSpeed * KMH_PER_PX),
        coins: this.coins,
        tier: this.tier,
        best: this.best,
        isBest,
        seconds: this.elapsed,
      });
  }

  _updateParticles(dt) {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.smoke) {
        p.size += dt * 18;
        p.vx *= 0.98;
      } else {
        p.vx *= 0.96;
        p.vy *= 0.96;
      }
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
    for (const f of this.floaters) {
      f.life += dt;
      f.y -= 60 * dt;
    }
    this.floaters = this.floaters.filter((f) => f.life < 0.9);
  }

  // ── rendering ──
  _blit(sprite, x, y, rot = 0, scale = 1) {
    const { canvas, w, h, pad } = sprite;
    const g = this.ctx;
    const dw = (w + pad * 2) * scale;
    const dh = (h + pad * 2) * scale;
    if (rot) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.drawImage(canvas, -dw / 2, -dh / 2, dw, dh);
      g.restore();
    } else {
      g.drawImage(canvas, x - dw / 2, y - dh / 2, dw, dh);
    }
  }

  _render() {
    const g = this.ctx;
    if (!this.bgLayer || !this.sprites) return;
    const k = this.scale * this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bgLayer, 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);

    if (this.shake > 0) g.translate(rand(-this.shake, this.shake), rand(-this.shake, this.shake));

    const off = this.scroll;

    // shoulder grid (sense of speed)
    g.fillStyle = "rgba(180,90,255,0.10)";
    const gy = off % 60;
    for (let y = gy - 60; y < H; y += 60) {
      g.fillRect(0, y, ROAD_X - 12, 2);
      g.fillRect(ROAD_X + ROAD_W + 12, y, W - ROAD_X - ROAD_W - 12, 2);
    }

    // kerbs
    const ky = off % 60;
    for (let y = ky - 60; y < H; y += 60) {
      g.fillStyle = "#ff2e63";
      g.fillRect(ROAD_X - 10, y, 10, 30);
      g.fillRect(ROAD_X + ROAD_W, y, 10, 30);
      g.fillStyle = "#f5f5f7";
      g.fillRect(ROAD_X - 10, y + 30, 10, 30);
      g.fillRect(ROAD_X + ROAD_W, y + 30, 10, 30);
    }

    // lane dashes
    g.fillStyle = "rgba(255,255,255,0.75)";
    const dy = off % 90;
    for (let i = 1; i < LANES; i++) {
      const x = ROAD_X + LANE_W * i - 2;
      for (let y = dy - 90; y < H; y += 90) g.fillRect(x, y, 4, 44);
    }

    // roadside lamps
    const ly = off % 220;
    for (let y = ly - 220; y < H + 40; y += 220) {
      this._blit(this.sprites.lamp, 18, y);
      this._blit(this.sprites.lamp, W - 18, y + 110);
    }

    // nitro speed lines
    if (this.speedLines.length) {
      g.strokeStyle = "rgba(143,252,255,0.35)";
      g.lineWidth = 2;
      g.beginPath();
      for (const l of this.speedLines) {
        g.moveTo(l.x, l.y);
        g.lineTo(l.x, l.y + l.len);
      }
      g.stroke();
    }

    // pickups
    for (const p of this.pickups) {
      if (p.taken) continue;
      const s = 1 + Math.sin(p.phase) * 0.08;
      this._blit(p.type === "coin" ? this.sprites.coin : this.sprites.nitro, p.x, p.y, 0, s);
    }

    // traffic
    for (const c of this.traffic) this._blit(c.sprite, c.x, c.y);

    // player
    if (this.state !== "over" && this.state !== "crashing") {
      this._blit(this.sprites.beam, this.px, PLAYER_Y - CAR_H / 2 - 75, this.tilt);
    }
    if (this.state !== "over") {
      this._blit(this.sprites.player[this.tier], this.px, PLAYER_Y, this.state === "crashing" ? this.tilt + this.crashTimer * 4 : this.tilt);
    }

    // particles
    g.save();
    for (const p of this.particles) {
      const a = 1 - p.life / p.max;
      if (p.smoke) {
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = a * 0.8;
      } else {
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = a;
      }
      g.fillStyle = p.color;
      g.beginPath();
      g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // floating score text
    if (this.floaters.length) {
      g.save();
      g.font = "800 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
      g.textAlign = "center";
      for (const f of this.floaters) {
        g.globalAlpha = 1 - f.life / 0.9;
        g.fillStyle = f.color;
        g.fillText(f.text, f.x, f.y);
      }
      g.restore();
    }

    // nitro tint
    if (this.nitro > 0 && this.state === "running") {
      g.fillStyle = `rgba(46,242,255,${0.05 + 0.03 * Math.sin(this.elapsed * 20)})`;
      g.fillRect(0, 0, W, H);
    }

    // race-start credit splash
    if (this.creditT < CREDIT_SECS && (this.state === "running" || this.state === "paused")) {
      const t = this.creditT;
      const a = Math.min(1, t / 0.3, (CREDIT_SECS - t) / 0.6);
      this._drawCredit(Math.max(0, a), 1 + Math.max(0, 0.3 - t) * 0.4);
    }
  }

  _drawCredit(alpha, scale) {
    const g = this.ctx;
    g.save();
    g.globalAlpha = alpha;
    g.translate(W / 2, 290);
    g.scale(scale, scale);
    g.fillStyle = "rgba(10,6,24,0.78)";
    rr(g, -170, -54, 340, 108, 18);
    g.fill();
    g.strokeStyle = "rgba(46,242,255,0.7)";
    g.lineWidth = 2;
    g.stroke();
    g.textAlign = "center";
    g.textBaseline = "middle";
    if ("letterSpacing" in g) g.letterSpacing = "4px";
    g.font = "700 13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillStyle = "#c9c2ea";
    g.fillText("CREATED BY", 0, -24);
    if ("letterSpacing" in g) g.letterSpacing = "2px";
    g.font = "italic 900 31px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.shadowColor = "#2ef2ff";
    g.shadowBlur = 16;
    g.fillStyle = "#ffffff";
    g.fillText(CREATOR, 0, 10);
    g.shadowBlur = 0;
    if ("letterSpacing" in g) g.letterSpacing = "3px";
    g.font = "800 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    g.fillStyle = "#ff2ea6";
    g.fillText("APEX LANE", 0, 38);
    g.restore();
  }
}
