import { Game, TIERS, CREATOR } from "./game.js";
import { isFirebaseConfigured } from "./firebase.js";
import { Sfx } from "./audio.js";
import { RunSubmission, cleanText, validateRun, friendlyError, MAX_NAME, MAX_NOTE } from "./submit.js";
import { initAdmin, openAdmin, isAdminOpen } from "./admin.js";

const $ = (id) => document.getElementById(id);
const ui = {
  stage: $("stage"),
  screen: $("screen"),
  canvas: $("game"),
  hud: $("hud"),
  hudScore: $("hud-score"),
  hudBest: $("hud-best"),
  hudSpeed: $("hud-speed"),
  hudDist: $("hud-dist"),
  hudMult: $("hud-mult"),
  nitroBar: $("nitro-bar"),
  hudNitro: $("hud-nitro"),
  start: $("screen-start"),
  pause: $("screen-pause"),
  over: $("screen-over"),
  startBest: $("start-best"),
  btnStart: $("btn-start"),
  btnResume: $("btn-resume"),
  btnQuit: $("btn-quit"),
  btnPause: $("btn-pause"),
  btnMute: $("btn-mute"),
  btnLeft: $("btn-left"),
  btnRight: $("btn-right"),
  btnAdmin: $("btn-admin"),
  tiers: Array.from(document.querySelectorAll(".tier[data-tier]")),
  // game over
  newBest: $("new-best"),
  overScore: $("over-score"),
  overDist: $("over-dist"),
  overSpeed: $("over-speed"),
  overCoins: $("over-coins"),
  overBest: $("over-best"),
  form: $("run-form"),
  fName: $("f-name"),
  fTier: $("f-tier"),
  fNote: $("f-note"),
  nameCount: $("name-count"),
  noteCount: $("note-count"),
  errName: $("err-name"),
  status: $("form-status"),
  btnSubmit: $("btn-submit"),
  btnAgain: $("btn-again"),
  btnMenu: $("btn-menu"),
};

const nf = new Intl.NumberFormat();
const store = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : v;
    } catch (_) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (_) {}
  },
};

// ── Touch detection ──
const coarse = window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches;
if (coarse) document.body.classList.add("is-touch");
window.addEventListener(
  "touchstart",
  () => {
    if (!document.body.classList.contains("is-touch")) document.body.classList.add("is-touch");
  },
  { passive: true, once: true }
);

// ── Core objects ──
const sfx = new Sfx();
let tier = TIERS[store.get("apexlane_tier")] ? store.get("apexlane_tier") : "Street";
let submission = null;
const hudCache = {};

const game = new Game(ui.canvas, sfx, {
  onHud: updateHud,
  onGameOver: showGameOver,
  onState: (s) => {
    ui.btnPause.hidden = !(s === "running" || s === "paused");
  },
});
game.setTier(tier);
window.apexGame = game; // handy for debugging in DevTools

// ── Responsive sizing ──
function fit() {
  const cs = getComputedStyle(ui.stage);
  const w = ui.stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const h = ui.stage.clientHeight - 4;
  game.resize(Math.max(200, w), Math.max(300, h));
  ui.screen.style.width = ui.canvas.style.width;
  ui.screen.style.height = ui.canvas.style.height;
}
new ResizeObserver(fit).observe(ui.stage);
window.addEventListener("orientationchange", () => setTimeout(fit, 150));
fit();

// ── Mute ──
function syncMute() {
  ui.btnMute.setAttribute("aria-pressed", String(sfx.muted));
  ui.btnMute.setAttribute("aria-label", sfx.muted ? "Unmute sound" : "Mute sound");
}
ui.btnMute.addEventListener("click", () => {
  sfx.unlock();
  sfx.setMuted(!sfx.muted);
  syncMute();
});
syncMute();

// ── Tier picker ──
function setTier(t) {
  if (!TIERS[t]) return;
  tier = t;
  store.set("apexlane_tier", t);
  for (const b of ui.tiers) b.setAttribute("aria-checked", String(b.dataset.tier === t));
  ui.fTier.value = t;
  game.setTier(t);
}
for (const b of ui.tiers) b.addEventListener("click", () => setTier(b.dataset.tier));
setTier(tier);

// ── Screens ──
function showOnly(screen) {
  for (const s of [ui.start, ui.pause, ui.over]) s.hidden = s !== screen;
  ui.hud.hidden = screen !== null;
}

function refreshStartBest() {
  ui.startBest.textContent = nf.format(game.best);
}
refreshStartBest();

function startRace() {
  sfx.unlock();
  game.setTier(tier);
  showOnly(null);
  for (const k in hudCache) delete hudCache[k];
  game.start();
  ui.canvas.focus?.();
}

ui.btnStart.addEventListener("click", startRace);
ui.btnAgain.addEventListener("click", startRace);
ui.btnMenu.addEventListener("click", () => {
  game.toIdle();
  refreshStartBest();
  showOnly(ui.start);
});

function pauseGame() {
  if (game.state !== "running") return;
  game.pause();
  showOnly(ui.pause);
}
function resumeGame() {
  if (game.state !== "paused" || isAdminOpen()) return;
  showOnly(null);
  game.resume();
}
ui.btnPause.addEventListener("click", () => (game.state === "paused" ? resumeGame() : pauseGame()));
ui.btnResume.addEventListener("click", resumeGame);
ui.btnQuit.addEventListener("click", () => {
  game.toIdle();
  refreshStartBest();
  showOnly(ui.start);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseGame();
});
window.addEventListener("blur", pauseGame);

// ── HUD ──
function setText(el, key, val) {
  if (hudCache[key] !== val) {
    hudCache[key] = val;
    el.textContent = val;
  }
}
function updateHud(h) {
  setText(ui.hudScore, "score", nf.format(h.score));
  setText(ui.hudBest, "best", nf.format(h.best));
  setText(ui.hudSpeed, "speed", String(h.kmh));
  setText(ui.hudDist, "dist", h.km.toFixed(2));
  const m = Math.round(h.mult * 100) / 100;
  setText(ui.hudMult, "mult", "×" + (Number.isInteger(m) ? m.toFixed(1) : String(m)));
  const cls = h.nitro > 0 ? "nitro" : h.combo > 1 ? "hot" : "";
  if (hudCache.cls !== cls) {
    hudCache.cls = cls;
    ui.hudMult.className = "chip chip-mult " + cls;
  }
  const on = h.nitro > 0;
  if (hudCache.nitroOn !== on) {
    hudCache.nitroOn = on;
    ui.nitroBar.classList.toggle("on", on);
  }
  ui.hudNitro.style.width = (h.nitro * 100).toFixed(1) + "%";
}

// ── Controls: keyboard ──
const typing = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
window.addEventListener("keydown", (e) => {
  if (isAdminOpen() || typing(e.target)) return;
  const k = e.key;
  if (game.state === "running") {
    if (k === "ArrowLeft" || k === "a" || k === "A") {
      e.preventDefault();
      if (!e.repeat) game.steer(-1);
    } else if (k === "ArrowRight" || k === "d" || k === "D") {
      e.preventDefault();
      if (!e.repeat) game.steer(1);
    } else if (k === "p" || k === "P" || k === "Escape") {
      e.preventDefault();
      pauseGame();
    }
    return;
  }
  if (game.state === "paused" && (k === "p" || k === "P" || k === "Escape" || k === "Enter" || k === " ")) {
    e.preventDefault();
    resumeGame();
    return;
  }
  if (game.state === "idle" && !ui.start.hidden && (k === "Enter" || k === " ") && e.target.tagName !== "BUTTON") {
    e.preventDefault();
    startRace();
  }
});

// ── Controls: touch buttons ──
function bindTouchButton(btn, dir) {
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    sfx.unlock();
    btn.classList.add("pressed");
    game.steer(dir);
  });
  const up = () => btn.classList.remove("pressed");
  btn.addEventListener("pointerup", up);
  btn.addEventListener("pointercancel", up);
  btn.addEventListener("pointerleave", up);
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
}
bindTouchButton(ui.btnLeft, -1);
bindTouchButton(ui.btnRight, 1);

// ── Controls: swipe & tap on the road ──
let swipe = null;
ui.canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse" || game.state !== "running") return;
  swipe = { x: e.clientX, y: e.clientY, t: performance.now(), fired: false, id: e.pointerId };
});
ui.canvas.addEventListener("pointermove", (e) => {
  if (!swipe || swipe.id !== e.pointerId || swipe.fired) return;
  const dx = e.clientX - swipe.x;
  if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(e.clientY - swipe.y)) {
    game.steer(dx < 0 ? -1 : 1);
    swipe.fired = true; // one lane per swipe; lift and swipe again for the next
  }
});
ui.canvas.addEventListener("pointerup", (e) => {
  if (!swipe || swipe.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y);
  if (!swipe.fired && moved < 14 && performance.now() - swipe.t < 300) {
    const r = ui.canvas.getBoundingClientRect();
    game.steer(e.clientX < r.left + r.width / 2 ? -1 : 1); // tap left / right half
  }
  swipe = null;
});
ui.canvas.addEventListener("pointercancel", () => (swipe = null));

// ── Game over & submission ──
function showGameOver(r) {
  submission = new RunSubmission(r);
  ui.overScore.textContent = nf.format(r.score);
  ui.overDist.textContent = r.km.toFixed(2) + " km";
  ui.overSpeed.textContent = r.topKmh + " km/h";
  ui.overCoins.textContent = String(r.coins);
  ui.overBest.textContent = nf.format(r.best);
  ui.newBest.hidden = !r.isBest || r.score === 0;
  refreshStartBest();

  // reset the form for this run
  ui.fName.value = store.get("apexlane_name", "") || "";
  ui.fNote.value = "";
  ui.fTier.value = r.tier;
  for (const el of [ui.fName, ui.fNote, ui.fTier]) el.disabled = false;
  ui.fName.removeAttribute("aria-invalid");
  ui.errName.textContent = "";
  ui.btnSubmit.disabled = false;
  ui.btnSubmit.textContent = "Submit Run";
  setStatus("");
  updateCounts();
  showOnly(ui.over);
  ui.over.scrollTop = 0;
  if (!document.body.classList.contains("is-touch")) setTimeout(() => ui.fName.focus({ preventScroll: true }), 50);
}

function setStatus(msg, kind = "info") {
  ui.status.textContent = msg;
  ui.status.className = "form-status" + (msg ? " " + kind : "");
}

function updateCounts() {
  ui.nameCount.textContent = String(ui.fName.value.length);
  ui.noteCount.textContent = String(ui.fNote.value.length);
}
ui.fName.addEventListener("input", () => {
  updateCounts();
  if (ui.fName.value.trim()) {
    ui.fName.removeAttribute("aria-invalid");
    ui.errName.textContent = "";
  }
});
ui.fNote.addEventListener("input", updateCounts);
ui.fTier.addEventListener("change", () => setTier(ui.fTier.value));

ui.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!submission || submission.saved || ui.btnSubmit.disabled) return;

  const values = {
    driverName: cleanText(ui.fName.value, MAX_NAME),
    carTier: ui.fTier.value,
    note: cleanText(ui.fNote.value, MAX_NOTE),
  };
  const errors = validateRun(values);
  if (errors.driverName) {
    ui.fName.setAttribute("aria-invalid", "true");
    ui.errName.textContent = errors.driverName;
    ui.fName.focus();
    return;
  }
  if (errors.carTier || errors.note) {
    setStatus(errors.carTier || errors.note, "err");
    return;
  }

  // lock the form while saving → no double submits
  ui.btnSubmit.disabled = true;
  ui.btnSubmit.textContent = "Saving…";
  for (const el of [ui.fName, ui.fNote, ui.fTier]) el.disabled = true;
  setStatus("Saving your run…", "info");

  try {
    await submission.save(values);
    store.set("apexlane_name", values.driverName);
    ui.btnSubmit.textContent = "Saved ✓";
    setStatus("✓ Run Saved! Thanks for racing, " + values.driverName + ".", "ok");
    sfx.saved();
    ui.btnAgain.focus({ preventScroll: true });
  } catch (err) {
    console.warn("[Apex Lane] run not saved:", err);
    ui.btnSubmit.disabled = false;
    ui.btnSubmit.textContent = "Try Again";
    for (const el of [ui.fName, ui.fNote, ui.fTier]) el.disabled = false;
    setStatus(friendlyError(err), "err");
  }
});

// ── Admin ──
initAdmin({
  onClose: () => {
    if (game.state === "paused") showOnly(ui.pause);
  },
});
for (const btn of [ui.btnAdmin, $("btn-admin-top")]) {
  btn.addEventListener("click", () => {
    pauseGame();
    openAdmin();
  });
}

$("year").textContent = String(new Date().getFullYear());

// ── Creator credit (hard-wired from game.js; re-added if removed from the markup) ──
for (const el of document.querySelectorAll("[data-creator]")) el.textContent = CREATOR;
if (!ui.start.querySelector(".credit")) {
  const p = document.createElement("p");
  p.className = "credit";
  p.innerHTML = "Created by <b></b>";
  p.querySelector("b").textContent = CREATOR;
  ui.start.querySelector(".title").after(p);
}

// ── Offline mode: without Firebase keys the game is play-only (no form, no Admin link) ──
const ONLINE = isFirebaseConfigured();
if (!ONLINE) {
  ui.form.classList.add("offline");
  const note = document.createElement("p");
  note.className = "offline-note";
  note.textContent = "Your best score is saved on this device.";
  ui.form.prepend(note);
  ui.btnAdmin.hidden = true;
  $("btn-admin-top").hidden = true;
}
showOnly(ui.start);
