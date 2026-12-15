// Private Admin Dashboard — Google sign-in, locked to ADMIN_EMAIL.
// NOTE: the email check here is only for the UI. Real enforcement lives in firestore.rules,
// so even a tampered client cannot read, edit or delete runs without the admin account.
import { getFirebase, isFirebaseConfigured } from "./firebase.js";
import { ADMIN_EMAIL, RUNS_COLLECTION } from "./firebase-config.js";

const REDIRECT_FLAG = "apexlane_admin_redirect";
const $ = (id) => document.getElementById(id);

const els = {
  panel: $("admin-panel"),
  who: $("admin-who"),
  close: $("admin-close"),
  views: {
    loading: $("admin-loading"),
    config: $("admin-config"),
    signin: $("admin-signin"),
    denied: $("admin-denied"),
    dash: $("admin-dash"),
  },
  signinBtn: $("admin-signin-btn"),
  signinStatus: $("admin-signin-status"),
  deniedEmail: $("admin-denied-email"),
  deniedSignout: $("admin-denied-signout"),
  kpiTotal: $("kpi-total"),
  kpiTotalSub: $("kpi-total-sub"),
  kpiTop: $("kpi-top"),
  kpiTopSub: $("kpi-top-sub"),
  kpiTier: $("kpi-tier"),
  kpiTierSub: $("kpi-tier-sub"),
  search: $("admin-search"),
  count: $("admin-count"),
  refresh: $("admin-refresh"),
  exportBtn: $("admin-export"),
  signout: $("admin-signout"),
  status: $("admin-status"),
  body: $("runs-body"),
  empty: $("runs-empty"),
  sortBtns: Array.from(document.querySelectorAll(".runs-table th button[data-sort]")),
};

const state = {
  rows: [],
  query: "",
  sortKey: "createdAt",
  sortDir: "desc",
  fb: null,
  unsubAuth: null,
  user: null,
  onClose: null,
  lastFocus: null,
};

const nf = new Intl.NumberFormat();
const df = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const isAdminEmail = (email) => !!email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

function show(view) {
  for (const [k, el] of Object.entries(els.views)) el.hidden = k !== view;
}

function setStatus(el, msg, kind = "info") {
  el.textContent = msg || "";
  el.className = "form-status" + (msg ? " " + kind : "");
}

// ── open / close ──
export function initAdmin({ onClose } = {}) {
  state.onClose = onClose;
  els.close.addEventListener("click", closeAdmin);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.panel.hidden) {
      e.preventDefault();
      e.stopPropagation(); // don't let the same keypress also resume the game
      closeAdmin();
    }
  });
  els.signinBtn.addEventListener("click", signIn);
  els.deniedSignout.addEventListener("click", signOut);
  els.signout.addEventListener("click", signOut);
  els.refresh.addEventListener("click", loadRuns);
  els.exportBtn.addEventListener("click", exportCsv);
  els.search.addEventListener("input", () => {
    state.query = els.search.value.trim().toLowerCase();
    renderTable();
  });
  for (const b of els.sortBtns) {
    b.addEventListener("click", () => {
      const key = b.dataset.sort;
      if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      else {
        state.sortKey = key;
        state.sortDir = key === "score" || key === "createdAt" ? "desc" : "asc";
      }
      renderTable();
    });
  }
  els.body.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-del]");
    if (btn) deleteRun(btn.dataset.del, btn);
  });

  // Returning from a signInWithRedirect round-trip → reopen the panel.
  let pending = false;
  try {
    pending = sessionStorage.getItem(REDIRECT_FLAG) === "1";
    sessionStorage.removeItem(REDIRECT_FLAG);
  } catch (_) {}
  if (pending) openAdmin();
}

export async function openAdmin() {
  state.lastFocus = document.activeElement;
  els.panel.hidden = false;
  document.body.style.overflow = "hidden";
  els.close.focus();

  if (!isFirebaseConfigured()) {
    els.who.textContent = "";
    show("config");
    return;
  }
  if (!state.fb) show("loading");
  try {
    state.fb = await getFirebase();
  } catch (err) {
    show("signin");
    setStatus(els.signinStatus, "Couldn't load Firebase. Check your connection.", "err");
    return;
  }
  if (!state.unsubAuth) {
    const { auth, authMod } = state.fb;
    try {
      await authMod.getRedirectResult(auth);
    } catch (err) {
      setStatus(els.signinStatus, authError(err), "err");
    }
    state.unsubAuth = authMod.onAuthStateChanged(auth, handleUser);
  } else {
    handleUser(state.user);
  }
}

export function closeAdmin() {
  els.panel.hidden = true;
  document.body.style.overflow = "";
  if (state.lastFocus && state.lastFocus.focus) state.lastFocus.focus();
  state.onClose && state.onClose();
}

export const isAdminOpen = () => !els.panel.hidden;

// ── auth ──
function handleUser(user) {
  state.user = user;
  if (!user) {
    els.who.textContent = "";
    state.rows = [];
    show("signin");
    return;
  }
  if (!isAdminEmail(user.email)) {
    els.who.textContent = "";
    els.deniedEmail.textContent = user.email || "This account";
    state.rows = [];
    show("denied");
    return;
  }
  els.who.textContent = `Signed in as ${user.email}`;
  show("dash");
  loadRuns();
}

async function signIn() {
  const { auth, authMod } = state.fb;
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  els.signinBtn.disabled = true;
  setStatus(els.signinStatus, "Opening Google sign-in…", "info");
  try {
    await authMod.signInWithPopup(auth, provider);
    setStatus(els.signinStatus, "");
  } catch (err) {
    const code = err && err.code;
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment" || code === "auth/cancelled-popup-request") {
      try {
        sessionStorage.setItem(REDIRECT_FLAG, "1");
      } catch (_) {}
      await authMod.signInWithRedirect(auth, provider);
      return;
    }
    setStatus(els.signinStatus, authError(err), code === "auth/popup-closed-by-user" ? "info" : "err");
  } finally {
    els.signinBtn.disabled = false;
  }
}

async function signOut() {
  if (!state.fb) return;
  await state.fb.authMod.signOut(state.fb.auth);
  state.rows = [];
  els.search.value = "";
  state.query = "";
}

function authError(err) {
  const code = (err && err.code) || "";
  if (code === "auth/popup-closed-by-user") return "Sign-in window was closed.";
  if (code === "auth/unauthorized-domain") return "This domain isn't authorised in Firebase Auth → Settings → Authorized domains.";
  if (code === "auth/network-request-failed") return "Network error — check your connection.";
  if (code === "auth/operation-not-allowed") return "Enable the Google provider in Firebase Auth → Sign-in method.";
  return "Sign-in failed. Please try again.";
}

// ── data ──
async function loadRuns() {
  if (!state.user || !isAdminEmail(state.user.email)) return;
  const { db, fs } = state.fb;
  els.refresh.disabled = true;
  setStatus(els.status, "Loading runs…", "info");
  try {
    const q = fs.query(fs.collection(db, RUNS_COLLECTION), fs.orderBy("createdAt", "desc"));
    const snap = await fs.getDocs(q);
    state.rows = snap.docs.map((d) => {
      const v = d.data();
      const ts = v.createdAt && typeof v.createdAt.toDate === "function" ? v.createdAt.toDate() : null;
      return {
        id: d.id,
        driverName: String(v.driverName ?? ""),
        score: Number(v.score) || 0,
        carTier: String(v.carTier ?? ""),
        note: String(v.note ?? ""),
        distanceKm: Number(v.distanceKm) || 0,
        createdAt: ts,
      };
    });
    setStatus(els.status, "");
    renderKpis();
    renderTable();
  } catch (err) {
    const denied = err && err.code === "permission-denied";
    setStatus(
      els.status,
      denied
        ? "Firestore denied access. Make sure the email in firestore.rules matches ADMIN_EMAIL and the rules are deployed."
        : "Couldn't load runs. Check your connection and try Refresh.",
      "err"
    );
  } finally {
    els.refresh.disabled = false;
  }
}

async function deleteRun(id, btn) {
  const row = state.rows.find((r) => r.id === id);
  if (!row) return;
  const ok = window.confirm(`Delete run by "${row.driverName}" (${nf.format(row.score)} pts)?\nThis cannot be undone.`);
  if (!ok) return;
  btn.disabled = true;
  btn.textContent = "Deleting…";
  try {
    const { db, fs } = state.fb;
    await fs.deleteDoc(fs.doc(db, RUNS_COLLECTION, id));
    state.rows = state.rows.filter((r) => r.id !== id);
    renderKpis();
    renderTable();
    setStatus(els.status, `Deleted run by ${row.driverName}.`, "ok");
  } catch (err) {
    btn.disabled = false;
    btn.textContent = "Delete";
    setStatus(els.status, err && err.code === "permission-denied" ? "Delete denied by Firestore rules." : "Delete failed. Try again.", "err");
  }
}

// ── rendering ──
function renderKpis() {
  const rows = state.rows;
  els.kpiTotal.textContent = nf.format(rows.length);
  const dayAgo = Date.now() - 86400000;
  const last24 = rows.filter((r) => r.createdAt && r.createdAt.getTime() >= dayAgo).length;
  els.kpiTotalSub.textContent = `${nf.format(last24)} in the last 24 h`;

  if (!rows.length) {
    els.kpiTop.textContent = "0";
    els.kpiTopSub.textContent = "—";
    els.kpiTier.textContent = "—";
    els.kpiTierSub.textContent = "No runs yet";
    return;
  }
  const top = rows.reduce((a, b) => (b.score > a.score ? b : a));
  els.kpiTop.textContent = nf.format(top.score);
  els.kpiTopSub.textContent = `by ${top.driverName} · ${top.carTier}`;

  const counts = {};
  for (const r of rows) counts[r.carTier] = (counts[r.carTier] || 0) + 1;
  const [tier, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  els.kpiTier.textContent = tier;
  els.kpiTierSub.textContent = `${nf.format(n)} runs · ${Math.round((n / rows.length) * 100)}% share`;
}

function visibleRows() {
  const q = state.query;
  let rows = q
    ? state.rows.filter((r) => r.driverName.toLowerCase().includes(q) || r.note.toLowerCase().includes(q) || r.carTier.toLowerCase().includes(q))
    : state.rows.slice();
  const k = state.sortKey;
  const dir = state.sortDir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    let av = a[k];
    let bv = b[k];
    if (k === "createdAt") {
      av = av ? av.getTime() : 0;
      bv = bv ? bv.getTime() : 0;
    }
    if (typeof av === "string") return av.localeCompare(bv, undefined, { sensitivity: "base" }) * dir;
    return (av - bv) * dir;
  });
  return rows;
}

function td(text, cls) {
  const c = document.createElement("td");
  if (cls) c.className = cls;
  c.textContent = text; // textContent → no HTML injection from player input
  return c;
}

function renderTable() {
  for (const b of els.sortBtns) {
    if (b.dataset.sort === state.sortKey) b.setAttribute("aria-sort", state.sortDir === "asc" ? "ascending" : "descending");
    else b.removeAttribute("aria-sort");
  }
  const rows = visibleRows();
  const frag = document.createDocumentFragment();
  for (const r of rows) {
    const tr = document.createElement("tr");
    tr.appendChild(td(r.driverName, "name"));
    tr.appendChild(td(nf.format(r.score), "num"));
    const tierTd = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = "tier-pill " + (["Street", "Sport", "Hyper"].includes(r.carTier) ? r.carTier : "");
    pill.textContent = r.carTier;
    tierTd.appendChild(pill);
    tr.appendChild(tierTd);
    tr.appendChild(td(r.note || "—", "note"));
    tr.appendChild(td(r.createdAt ? df.format(r.createdAt) : "—", "ts"));
    const act = document.createElement("td");
    act.className = "act";
    const del = document.createElement("button");
    del.type = "button";
    del.className = "del-btn";
    del.dataset.del = r.id;
    del.textContent = "Delete";
    del.setAttribute("aria-label", `Delete run by ${r.driverName}`);
    act.appendChild(del);
    tr.appendChild(act);
    frag.appendChild(tr);
  }
  els.body.replaceChildren(frag);
  els.empty.hidden = rows.length > 0;
  els.empty.textContent = state.rows.length ? "No runs match your search." : "No runs submitted yet.";
  els.count.textContent =
    rows.length === state.rows.length ? `${nf.format(rows.length)} runs` : `${nf.format(rows.length)} of ${nf.format(state.rows.length)} runs`;
}

// ── CSV export ──
function csvCell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv() {
  if (!state.rows.length) {
    setStatus(els.status, "Nothing to export yet.", "info");
    return;
  }
  const header = ["Driver Name", "Score", "Car Tier", "Note", "Distance (km)", "Timestamp (ISO)", "Document ID"];
  const lines = [header.map(csvCell).join(",")];
  const rows = state.rows.slice().sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  for (const r of rows) {
    lines.push(
      [r.driverName, r.score, r.carTier, r.note, r.distanceKm, r.createdAt ? r.createdAt.toISOString() : "", r.id].map(csvCell).join(",")
    );
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `apex-lane-runs-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  setStatus(els.status, `Exported ${nf.format(rows.length)} runs.`, "ok");
}
