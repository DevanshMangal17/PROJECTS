# Apex Lane

**Created by Devansh Mangal.** A neon top-down arcade highway racer.

**Play now:** https://devanshmangal17.github.io/games/apex-lane/

A neon top-down HTML5 Canvas highway racer for the public, plus a private in-app Admin Dashboard that only one Google account can open.

- **No build step.** Plain HTML, CSS and ES modules. The Firebase JS SDK v10.12.2 loads from Google's CDN.
- **Free tier only.** It uses client-side Firestore and Firebase Auth (Google sign-in) on the Spark plan. There's no Admin SDK, no Cloud Functions, no billing and no IAM setup.
- **No external assets.** All cars, road, pickups and sound effects are generated in code (Canvas 2D and the Web Audio API).

---

## 1. Project layout

```
apex-lane/
├── public/                    ← everything that gets hosted
│   ├── index.html
│   ├── css/styles.css
│   └── js/
│       ├── firebase-config.js ← ★ EDIT: your Firebase keys + ADMIN_EMAIL
│       ├── firebase.js        lazy SDK loader (game never waits on Firebase)
│       ├── game.js            canvas engine, sprites, spawning, collisions
│       ├── audio.js           Web Audio synth (engine, coin, nitro, crash)
│       ├── submit.js          run submission (create-only, duplicate-proof)
│       ├── admin.js           Google sign-in, KPIs, table, delete, CSV
│       └── main.js            UI wiring, controls, HUD, screens
├── firestore.rules            ← ★ EDIT: your admin email
├── firestore.indexes.json
├── firebase.json              Hosting + Firestore config
├── .firebaserc                ← ★ EDIT: your project ID
├── tests/                    34 security-rule tests (Firestore emulator)
├── build.mjs                 copies public/ → dist/ for GitHub Pages
└── package.json
```

## 2. Setup (about 10 minutes)

1. **Create a project** at <https://console.firebase.google.com>. You don't need Google Analytics.
2. **Firestore:** go to *Build → Firestore Database → Create database*, then pick **Production mode** and a region.
3. **Auth:** go to *Build → Authentication → Get started → Sign-in method*, then enable **Google**.
4. **Web app keys:** go to *Project settings → General → Your apps → Web (`</>`)*, register the app and copy the `firebaseConfig` object.
5. **Edit 3 files:**
   - `public/js/firebase-config.js`: paste `firebaseConfig`, then set `ADMIN_EMAIL = "you@gmail.com"`.
   - `firestore.rules`: replace `[YOUR_GMAIL@gmail.com]` with the **same** email.
   - `.firebaserc`: replace `YOUR_PROJECT_ID`.
6. **Deploy:**
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase deploy --only hosting,firestore:rules
   ```
   Your game goes live at `https://YOUR_PROJECT_ID.web.app`.
7. **Custom domain (optional):** if you host anywhere other than `*.web.app` / `*.firebaseapp.com`, add that domain under *Authentication → Settings → Authorized domains*, or Google sign-in will fail with `auth/unauthorized-domain`.

> The Firebase web config is **not a secret**. Every visitor's browser needs it. Security comes entirely from `firestore.rules`.

**GitHub Pages:** the public link above is built from this folder by the games repo's Pages workflow. Until you paste Firebase keys into `firebase-config.js`, the game runs in play-only mode: no submission form and no Admin link. Once keys are in, add `devanshmangal17.github.io` under *Authentication → Settings → Authorized domains* so admin sign-in works there.

**Local preview:** run `npm run serve` and open <http://localhost:8000>, or run `firebase emulators:start --only hosting` and open <http://localhost:5000>. Opening `index.html` directly from disk will not work because ES modules need a web server. Google sign-in works on `localhost`.

## 3. How the game works

| Element | Behaviour |
|---|---|
| Lanes | 4 lanes; lane changes are animated with a spring (about 0.15 s) |
| Speed | Starts at about 92 km/h and climbs to about 220 km/h (×1.3 for Hyper, ×1.25 more during nitro) |
| Traffic density | Rows go from 1 car to up to 3 blocked lanes; the gap between rows shrinks from 1.05 s to 0.42 s over 2 minutes |
| Fairness | Every row keeps a free lane that was also free in the previous row, so there is always an escape path |
| Coin | +100 × multiplier; combo +0.2 (max ×3), which resets after 5 s without a coin |
| Nitro | ×2 score and +25% speed for 6 s |
| Car tier | Street ×1.0 pts · Sport ×1.25 pts, +15% speed · Hyper ×1.6 pts, +30% speed |
| Controls | ← → / A D · P or Esc to pause · on-screen arrows, tap either half of the road, or swipe |
| Local best | Saved in `localStorage` |

The game auto-pauses when the tab is hidden or the Admin panel opens.

## 4. Data model: `race_runs/{autoId}`

| Field | Type | Notes |
|---|---|---|
| `driverName` | string | 1–24 chars, trimmed |
| `score` | number | 0 – 100,000,000 |
| `carTier` | string | `Street` \| `Sport` \| `Hyper` |
| `note` | string | 0–120 chars (empty string if none) |
| `distanceKm` | number | optional |
| `createdAt` | timestamp | must equal the server time (`serverTimestamp()`) |

**Duplicate protection:**
- The Submit button and fields lock while a run is saving, and stay locked after "Run Saved!".
- Each run pre-allocates one document ID. A retry targets the same ID, and the rules forbid public overwrites, so one run can never create two documents.

## 5. Security rules summary

| Who | create | read / list | update | delete |
|---|---|---|---|---|
| Public, no login | ✅ validated | ❌ | ❌ | ❌ |
| Any other Google account | ✅ validated | ❌ | ❌ | ❌ |
| `ADMIN_EMAIL` (verified) | ✅ validated | ✅ | ✅ validated | ✅ |
| Any other collection | ❌ | ❌ | ❌ | ❌ |

The admin email check in `admin.js` only decides what the UI shows. The **rules** are the real lock, so a tampered client still cannot read anyone's runs.

**Run the rule tests** (needs Java 11+):
```bash
cd tests
npm install
npm test                # 34 tests: valid and invalid creates, public reads blocked, admin access
```
The tests read the email from `firestore.rules`. If you change the placeholder, also update `ADMIN` at the top of `tests/rules.test.mjs`.

## 6. Known limits (worth knowing)

- **Scores can be faked.** In any client-only game, a determined user can call Firestore directly with a made-up score. The rules cap values and validate the data's shape, and the dashboard's Delete button handles cleanup. Fully preventing fake scores needs server-side verification, which means Cloud Functions on the paid Blaze plan.
- **Spam rate.** Rules can't rate-limit anonymous writes. If spam appears, enable **Firebase App Check** with reCAPTCHA v3 (free) and enforce it on Firestore.
- **Free-tier quota.** The Spark plan allows 50k reads and 20k writes per day. Each dashboard open or Refresh reads every run once: 1,000 runs costs 1,000 reads. That's fine for thousands of runs. Past roughly 20k runs, add pagination.

## 7. Customising

- **Difficulty:** in `game.js`, change `_update()` (the speed curve) and `_spawnRow()` (density and gaps).
- **Colours and tiers:** change `TIERS` and `TRAFFIC_COLORS` in `game.js`, and the CSS variables in `styles.css`.
- **SDK version:** change `FIREBASE_SDK_VERSION` in `firebase-config.js`.
- **Creator credit:** `CREATOR` in `game.js` sets the name shown on the start screen, in the race-start splash, in the roadside watermark and on the Game Over card.
