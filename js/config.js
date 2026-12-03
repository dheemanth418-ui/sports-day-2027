// ─────────────────────────────────────────────────────────────
//  Sports Day 2027 — configuration
// ─────────────────────────────────────────────────────────────
//
//  LOCAL DEMO MODE (default)
//    Leave FIREBASE_CONFIG as null. Everything is saved in this
//    browser only. Open "Live Auction" in a second tab / projector
//    window on the same computer and it updates instantly.
//
//  LIVE MODE (everyone, everywhere sees the auction in real time)
//    1. Create a free Firebase project (see README.md, "Go live").
//    2. Paste the web-app config object below.
//    3. Put the admin login e-mail(s) in ADMIN_EMAILS.
//    4. Commit + push. GitHub Pages redeploys automatically.
//
export const FIREBASE_CONFIG = null;
// Example:
// export const FIREBASE_CONFIG = {
//   apiKey: "AIza...",
//   authDomain: "mca-sports-day-2027.firebaseapp.com",
//   projectId: "mca-sports-day-2027",
//   storageBucket: "mca-sports-day-2027.appspot.com",
//   messagingSenderId: "1234567890",
//   appId: "1:1234567890:web:abcdef",
// };

// Only these Firebase users can run the auction (must match firestore.rules).
export const ADMIN_EMAILS = [
  // "sportsday.admin@mca.co.in",
];
