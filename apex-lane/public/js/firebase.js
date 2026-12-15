// Lazy Firebase loader — the game never waits on (or breaks because of) Firebase.
// Uses the client-side modular SDK only (no Admin SDK, no billing, no IAM).
import { firebaseConfig, FIREBASE_SDK_VERSION } from "./firebase-config.js";

const CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
let cache = null;

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
      !firebaseConfig.apiKey.startsWith("YOUR_") &&
      firebaseConfig.projectId &&
      !firebaseConfig.projectId.startsWith("YOUR_")
  );
}

export async function getFirebase() {
  if (cache) return cache;
  if (!isFirebaseConfigured()) {
    throw new Error(
      "Firebase isn't configured yet. Add your project keys to public/js/firebase-config.js."
    );
  }
  cache = (async () => {
    const [appMod, fsMod, authMod] = await Promise.all([
      import(`${CDN}/firebase-app.js`),
      import(`${CDN}/firebase-firestore.js`),
      import(`${CDN}/firebase-auth.js`),
    ]);
    const app = appMod.initializeApp(firebaseConfig);
    const db = fsMod.getFirestore(app);
    const auth = authMod.getAuth(app);
    return { app, db, auth, fs: fsMod, authMod };
  })();
  try {
    return await cache;
  } catch (err) {
    cache = null; // allow retry (e.g. offline the first time)
    throw err;
  }
}
