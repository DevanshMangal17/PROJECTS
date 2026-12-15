// ─────────────────────────────────────────────────────────────
//  Apex Lane — Firebase configuration
//  1. Paste your web app config from:
//     Firebase Console → Project settings → General → Your apps → SDK setup
//  2. Replace ADMIN_EMAIL with your Google account (must match firestore.rules).
//  These values are NOT secrets — security is enforced by firestore.rules.
// ─────────────────────────────────────────────────────────────

export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID",
};

// The ONLY Google account allowed into the Admin Dashboard.
export const ADMIN_EMAIL = "[YOUR_GMAIL@gmail.com]";

// Firebase JS SDK version loaded from Google's CDN (no build step needed).
export const FIREBASE_SDK_VERSION = "10.12.2";

export const RUNS_COLLECTION = "race_runs";
