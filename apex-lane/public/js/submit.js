// Public run submission — create-only, validated again by firestore.rules.
import { getFirebase } from "./firebase.js";
import { RUNS_COLLECTION } from "./firebase-config.js";

export const VALID_TIERS = ["Street", "Sport", "Hyper"];
export const MAX_NAME = 24;
export const MAX_NOTE = 120;

// Strip control characters and collapse whitespace.
export function cleanText(s, max) {
  return String(s || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function validateRun({ driverName, carTier, note }) {
  const errors = {};
  if (!driverName) errors.driverName = "Enter a driver name.";
  else if (driverName.length > MAX_NAME) errors.driverName = `Max ${MAX_NAME} characters.`;
  if (!VALID_TIERS.includes(carTier)) errors.carTier = "Pick a valid car tier.";
  if (note && note.length > MAX_NOTE) errors.note = `Max ${MAX_NOTE} characters.`;
  return errors;
}

/**
 * One RunSubmission per finished run. It pre-allocates a Firestore document ID,
 * so a retry can never create a second copy: the rules allow `create` only,
 * and re-writing an existing ID would be an `update`, which the public cannot do.
 */
export class RunSubmission {
  constructor(result) {
    this.result = result;
    this.docId = null;
    this.attempted = false;
    this.saved = false;
  }

  async save({ driverName, carTier, note }) {
    if (this.saved) return { ok: true, duplicate: true };
    const { db, fs } = await getFirebase();
    const col = fs.collection(db, RUNS_COLLECTION);
    if (!this.docId) this.docId = fs.doc(col).id;
    const ref = fs.doc(db, RUNS_COLLECTION, this.docId);

    const data = {
      driverName,
      score: Math.max(0, Math.floor(Number(this.result.score) || 0)),
      carTier,
      note: note || "",
      distanceKm: Math.max(0, Math.round((Number(this.result.km) || 0) * 100) / 100),
      createdAt: fs.serverTimestamp(),
    };

    const hadPriorAttempt = this.attempted;
    this.attempted = true;
    try {
      await withTimeout(fs.setDoc(ref, data), 15000);
      this.saved = true;
      return { ok: true };
    } catch (err) {
      // A previous attempt that timed out client-side may have landed after all.
      // In that case the retry is an "update" → permission-denied → the run IS saved.
      if (hadPriorAttempt && err && err.code === "permission-denied") {
        this.saved = true;
        return { ok: true, duplicate: true };
      }
      throw err;
    }
  }
}

function withTimeout(promise, ms) {
  let t;
  const timeout = new Promise((_, reject) => {
    t = setTimeout(() => {
      const e = new Error("Timed out reaching the server.");
      e.code = "timeout";
      reject(e);
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}

export function friendlyError(err) {
  const code = (err && err.code) || "";
  if (code === "timeout" || code === "unavailable") return "Couldn't reach the server. Check your connection and try again.";
  if (code === "permission-denied") return "The server rejected this run. Check the name (1–24 chars) and note (≤120 chars).";
  if (code === "resource-exhausted") return "The game is very busy right now — please try again in a minute.";
  if (err && /configured/i.test(err.message || "")) return err.message;
  return "Something went wrong while saving. Please try again.";
}
