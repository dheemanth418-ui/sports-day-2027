# Sports Day 2027 · Manohar Chowdhry & Associates

Software for the Sports Day 2027 of **Manohar Chowdhry & Associates**,
covering everything from the player auction to the winners' declaration.

- **Teams:** Red · Blue · Purple · Yellow
- **Games:** Chess · Carrom · Badminton · Cricket
- **Overall Champions:** points system to be added in a later phase

## Roadmap

| Phase | Scope | Status |
|------|-------|--------|
| 1 | Player auction: player pool, live bidding, team purses and squads | ✅ Built |
| 2 | Fixtures and match results per game | Planned |
| 3 | Points table and Overall Champions | Planned (points system to be confirmed) |
| 4 | Winners' declaration and certificates | Planned |

## What Phase 1 does

**Public pages (anyone with the link, no login):**
- **Live Auction**: the player on the block, current bid, leading team, a SOLD stamp with confetti, team purses and the latest results. *Projector mode* gives a full-screen view for the big screen.
- **Teams**: each team's captain, purse left, squad, and how many players it has for each game.
- **Players**: the full player pool with search and filters (status, game, team).
- **Rules**: every auction rule in one place. *Bidding rules* are worded from the current settings and enforced by the software. *House rules* are written by the admin.

**Admin (login required):**
- **Auction**: bring up a chosen or random player, one-click team bids (or a custom amount), undo a bid, mark Sold or Unsold, and undo a result.
  Keyboard shortcuts: `1`–`4` bid for each team, `S` sold, `U` unsold, `Z` undo bid, `R` random player.
- **Players**: add, edit or delete players, or paste a whole list from Excel (`Name, Department, Games, Base price`, with games separated by `;`).
- **Teams & rules**: team names, captains, purse, base price, bid increment, maximum squad size, an optional price cap per player, and the house rules (one per line).
- **Data**: download a backup (JSON), export squads to CSV for Excel, restore a backup, restart the auction, or erase everything.

Rules the software enforces:
- Bidding starts at the player's base price, and each raise is at least the bid increment.
- A team cannot raise its own bid.
- A team cannot bid more than its *max bid*, which keeps enough purse to fill its remaining squad slots at the base price.
- A team with a full squad cannot bid.
- An optional price cap limits any single player's price.
- A player with no bids is marked Unsold and can be brought back later.
- Undoing a sale refunds the points to the team.

## Run it on your computer

```powershell
node serve.mjs
```
Then open http://localhost:5527. On first visit, **Admin** asks you to create the admin password.

Without Firebase, the app runs in **local demo mode**: data stays in that browser, and other tabs or a projector window on the same computer update instantly.

## Go live (everyone sees the auction in real time)

The site is hosted free on **GitHub Pages**. Live data uses **Firebase Firestore**, which is free for this size of event.

1. Go to https://console.firebase.google.com and click **Add project** (for example `mca-sports-day-2027`). Google Analytics is not needed.
2. **Build → Firestore Database → Create database**. Pick the region `asia-south1` (Mumbai) and start in **production mode**.
3. **Firestore → Rules**: paste the contents of [`firestore.rules`](firestore.rules), put in your admin e-mail, and click **Publish**.
4. **Build → Authentication → Get started → Email/Password → Enable**. Then **Users → Add user** with the admin e-mail and a strong password.
5. **Authentication → Settings → Authorized domains**: add `<github-username>.github.io`.
6. **Project settings (⚙) → Your apps → Web (`</>`)**: register an app and copy the `firebaseConfig` object.
7. In [`js/config.js`](js/config.js), paste that object as `FIREBASE_CONFIG` and add the admin e-mail to `ADMIN_EMAILS`.
8. Commit and push. GitHub Pages redeploys within a minute, and the badge at the top right turns green **LIVE**.

The Firebase web config is safe to publish. Security comes from the Firestore rules, which let only the admin e-mail write.

## Files

```
index.html        page shell (header, nav, footer)
css/styles.css    teal + gold sports theme
js/app.js         screens, admin console, shortcuts, confetti
js/auction.js     auction rules and actions (bids, sold/unsold, purses)
js/store.js       storage: local demo mode or Firebase live mode
js/config.js      Firebase config + admin e-mails
firestore.rules   Firestore security rules
serve.mjs         local test server
```
