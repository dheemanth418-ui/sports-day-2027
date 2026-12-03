# Sports Day 2027 · Manohar Chowdhry & Associates

Software for the Sports Day 2027 of **Manohar Chowdhry & Associates**,
covering everything from the player auction to the winners' declaration.

- **Teams:** Red · Blue · Purple · Yellow
- **Games:** Chess · Carrom · Badminton · Cricket
- **Overall Champions:** points system to be added in a later phase

Site: **https://sports-day-2027.vercel.app** (run the auction here). Every push to `main` redeploys it automatically.

## Roadmap

| Phase | Scope | Status |
|------|-------|--------|
| 1 | Player auction: player pool, bidding, team purses and squads | ✅ Built |
| 2 | Fixtures and match results per game | Planned |
| 3 | Points table and Overall Champions | Planned (points system to be confirmed) |
| 4 | Winners' declaration and certificates | Planned |

## How the auction runs

One computer, one **admin login: the auctioneer**. The auctioneer's screen is projected for everyone in the room.

1. Open the site and go to **Admin**. The first time, create the admin password (it is saved in that browser).
2. Under **Admin → Players**, add the players or paste the list from Excel (`Name, Department, Games, Base price`, with games separated by `;`).
3. Under **Admin → Teams & rules**, set captains, purse, base price, bid increment, squad size, optional price cap and house rules.
4. On **Admin → Auction**, click **⛶ Projector** for a full-screen view. Then for each player:
   - **1:** pick a player and click **Bring up**, or press `N` for a random one.
   - **2:** when a team raises its paddle, type the points and click the team, or press its key: `R` Red, `B` Blue, `P` Purple, `Y` Yellow. Leave the points blank to record the next standard raise.
   - **3:** press **SOLD** (`S`) or **Unsold** (`U`). `Z` undoes the last bid. *Results log & undo* reverses a sale and refunds the points.
5. Download a backup under **Admin → Data** before and after the auction.

Every change is saved on the server immediately (Vercel → Postgres), so refreshing, closing the browser or switching laptops loses nothing. The header shows **✓ Saved**, **Saving…** or **⚠ Offline / Not saved**. A change that could not be saved is undone on screen with a message, so the screen never shows anything that isn't saved. The server also keeps the last 200 versions.

Optional: if the laptop and projector are set up as two separate screens, **Audience screen ↗** opens a controls-free view to drag onto the projector.

## Sound effects

Every moment has its own sound, designed in code with the Web Audio API (no files, works offline):

- ✨ **Player brought up:** spotlight whoosh and shimmer
- 🔔 **Bid:** auction bell, a different pitch for each team
- 🔨 **SOLD:** three gavel strikes (bang, bang, BANG!), a brass fanfare and crowd applause, with confetti on the last strike
- 😔 **Unsold:** a soft "bwomp"
- ↶ **Undo** and ⛔ **bid refused:** short cues for the auctioneer

Use the 🔊 button in the header to mute. Volume and previews are under **Admin → Data → Sound**. To use your own recordings, see [sounds/README.md](sounds/README.md).

## Other pages

- **Live Auction**: the audience view (player, bid, leading team, SOLD stamp, purses, latest results).
- **Teams**: each team's captain, purse left, squad, and players per game.
- **Players**: the player pool with search and filters.
- **Rules**: bidding rules (worded from the settings and enforced by the software) and house rules.

Rules the software enforces:
- Bidding starts at the player's base price, and each raise is at least the bid increment.
- A team cannot raise its own bid.
- A team cannot bid more than its *max bid*, which keeps enough purse to fill its remaining squad slots at the base price.
- A team with a full squad cannot bid.
- An optional price cap limits any single player's price.
- A player with no bids is marked Unsold and can be brought back later.
- Undoing a sale refunds the points to the team.

## Run it offline

To run it on a laptop without internet, install Node.js, then in this folder run:

```powershell
node serve.mjs
```

and open http://localhost:5527.

## Where the data lives

- **Vercel:** the site plus the `api/` functions. The data is stored in the Prisma Postgres database connected under Vercel → Storage (tables `sd2027_kv` and `sd2027_history`). Upstash Redis also works if connected instead.
- **Admin password:** created on first visit to Admin, stored scrypt-hashed in the database. Setting an `ADMIN_PASSWORD` environment variable in Vercel overrides it (use this to reset a forgotten password).
- **GitHub Pages copy** (dheemanth418-ui.github.io/sports-day-2027): has no server, so it saves in the browser only and shows a warning. Don't run the auction there.
- **Offline:** `node serve.mjs` saves to the `data/` folder.

## Later phases

Fixtures, match results, the points table and Overall Champions will be added later. The code can also sync to a free Firebase database (`js/config.js`, `firestore.rules`) so people can follow along on their phones. It is off for now.

## Files

```
index.html        page shell (header, nav, footer)
css/styles.css    light theme with teal + gold accents
js/app.js         screens, auctioneer controls, shortcuts, confetti
js/auction.js     auction rules and actions (bids, sold/unsold, purses)
js/sfx.js         sound effects (designed with Web Audio)
js/store.js       saves to the server, browser backup, sync status
lib/core.js       save API: Postgres / Redis / file storage, admin password
api/*.js          Vercel serverless functions (state, login, setup)
js/config.js      optional Firebase config (off)
firestore.rules   optional Firestore security rules
serve.mjs         offline server (saves to ./data)
```
