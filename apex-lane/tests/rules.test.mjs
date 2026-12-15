import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { doc, setDoc, getDoc, getDocs, collection, updateDoc, deleteDoc, serverTimestamp, Timestamp, addDoc, query, orderBy } from "firebase/firestore";

const ADMIN = "[YOUR_GMAIL@gmail.com]";
const rules = readFileSync(process.argv[2] || "firestore.rules", "utf8");
const env = await initializeTestEnvironment({
  projectId: "apex-lane-test",
  firestore: { rules, host: "127.0.0.1", port: 8080 },
});

const pub = env.unauthenticatedContext().firestore();
const admin = env.authenticatedContext("admin", { email: ADMIN, email_verified: true }).firestore();
const other = env.authenticatedContext("other", { email: "someone@gmail.com", email_verified: true }).firestore();
const unverified = env.authenticatedContext("x", { email: ADMIN, email_verified: false }).firestore();

const good = () => ({ driverName: "NeonDrifter", score: 1234, carTier: "Sport", note: "gg", distanceKm: 1.25, createdAt: serverTimestamp() });
let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log("  ✓", name); }
  catch (e) { fail++; console.log("  ✗", name, "→", e.message); }
}
const runs = (db) => collection(db, "race_runs");

console.log("Public create");
await t("valid run (all fields)", () => assertSucceeds(addDoc(runs(pub), good())));
await t("valid run without note/distance", () => assertSucceeds(addDoc(runs(pub), { driverName: "A", score: 0, carTier: "Street", createdAt: serverTimestamp() })));
await t("24-char name ok", () => assertSucceeds(addDoc(runs(pub), { ...good(), driverName: "x".repeat(24) })));
await t("120-char note ok", () => assertSucceeds(addDoc(runs(pub), { ...good(), note: "n".repeat(120) })));
await t("float score ok", () => assertSucceeds(addDoc(runs(pub), { ...good(), score: 12.5 })));
await t("reject empty name", () => assertFails(addDoc(runs(pub), { ...good(), driverName: "" })));
await t("reject whitespace name", () => assertFails(addDoc(runs(pub), { ...good(), driverName: "    " })));
await t("reject 25-char name", () => assertFails(addDoc(runs(pub), { ...good(), driverName: "x".repeat(25) })));
await t("reject numeric name", () => assertFails(addDoc(runs(pub), { ...good(), driverName: 42 })));
await t("reject negative score", () => assertFails(addDoc(runs(pub), { ...good(), score: -1 })));
await t("reject string score", () => assertFails(addDoc(runs(pub), { ...good(), score: "999" })));
await t("reject NaN score", () => assertFails(addDoc(runs(pub), { ...good(), score: NaN })));
await t("reject absurd score", () => assertFails(addDoc(runs(pub), { ...good(), score: 1e12 })));
await t("reject bad tier", () => assertFails(addDoc(runs(pub), { ...good(), carTier: "Rocket" })));
await t("reject 121-char note", () => assertFails(addDoc(runs(pub), { ...good(), note: "n".repeat(121) })));
await t("reject extra field", () => assertFails(addDoc(runs(pub), { ...good(), isAdmin: true })));
await t("reject missing score", () => { const d = good(); delete d.score; return assertFails(addDoc(runs(pub), d)); });
await t("reject client-forged timestamp", () => assertFails(addDoc(runs(pub), { ...good(), createdAt: Timestamp.fromDate(new Date("2020-01-01")) })));
await t("reject other collection", () => assertFails(addDoc(collection(pub, "secrets"), { a: 1 })));

// seed a known doc
const ref = doc(pub, "race_runs", "fixed-id");
await t("public create with client id", () => assertSucceeds(setDoc(ref, good())));

console.log("Public read/update/delete blocked");
await t("public get blocked", () => assertFails(getDoc(ref)));
await t("public list blocked", () => assertFails(getDocs(runs(pub))));
await t("public overwrite (retry) blocked", () => assertFails(setDoc(ref, good())));
await t("public update blocked", () => assertFails(updateDoc(ref, { score: 999999 })));
await t("public delete blocked", () => assertFails(deleteDoc(ref)));

console.log("Non-admin Google account");
await t("other get blocked", () => assertFails(getDoc(doc(other, "race_runs", "fixed-id"))));
await t("other list blocked", () => assertFails(getDocs(runs(other))));
await t("other delete blocked", () => assertFails(deleteDoc(doc(other, "race_runs", "fixed-id"))));
await t("unverified admin email blocked", () => assertFails(getDocs(runs(unverified))));

console.log("Admin");
await t("admin list ordered", () => assertSucceeds(getDocs(query(runs(admin), orderBy("createdAt", "desc")))));
await t("admin get", () => assertSucceeds(getDoc(doc(admin, "race_runs", "fixed-id"))));
await t("admin valid update", () => assertSucceeds(updateDoc(doc(admin, "race_runs", "fixed-id"), { note: "edited" })));
await t("admin invalid update rejected", () => assertFails(updateDoc(doc(admin, "race_runs", "fixed-id"), { carTier: "Rocket" })));
await t("admin delete", () => assertSucceeds(deleteDoc(doc(admin, "race_runs", "fixed-id"))));

await env.cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
