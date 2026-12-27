# Sports Day 2027 · MCA

Software for the Sports Day 2027 of **MCA**,
covering everything from the player auction to the winners' declaration.

- **Teams:** Red · Blue · Purple · Yellow
- **Games:** Chess · Carrom · Badminton · Cricket
- **Overall Champions:** points system to be added in a later phase

Site: hosted on Vercel. The address is in the Vercel project under **Settings → Domains**. It isn't listed here because this repository is public. Every push to `main` redeploys it automatically.

## Roadmap

| Phase | Scope | Status |
|------|-------|--------|
| 1 | Player auction: player pool, bidding, team purses and squads | ✅ Built |
| 2 | Fixtures and match results per game | ✅ Built |
| 3 | Points table and Overall Champions | ✅ Built (points editable in Admin) |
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

## Sound effects & announcer

Every moment has its own sound, designed in code with the Web Audio API (no files, works offline), and an **announcer voice** (the browser's own speech) calls it out:

| Moment | Sound | Announcer says |
|---|---|---|
| Player taken up | drum roll, boom, brass chord | "Next on the block, *name*. Favourite game, Chess, Pro level. Base price, 20 points. Let the bidding begin!" |
| Bid | two marimba notes, each team in its own key | "Team Red, 45 points!" (always the latest bid) |
| Going once | deep hit + one bell; the music speeds up and a clock ticks | "Going once! Team Red, at 45 points." |
| Going twice | deep hit + two bells; trembling strings join the music | "Going twice! Last chance... Team Red, 45 points." |
| SOLD | build-up, gavel slam, air horn, crowd cheering | "Sold! *name* goes to Team Red, for 55 points!" |
| Unsold | sad trombone | "*name* goes unsold." |
| Bid undone | tape rewind | "Bid withdrawn. Team Blue leads at 40 points." |
| Match starts | referee whistle, crowd | "Chess, Match 1. Team Red versus Team Blue. The match is on!" |
| Result | boom, air horn, cheer | "Chess, Match 1. Team Red wins!" |
| Game champions | cymbal, "Charge!" on the organ, fireworks | "Team Red are the Chess champions!" |
| Overall Champions | timpani roll, double "Charge!", fireworks, long ovation | "And the Overall Champions of Sports Day 2027 are... Team Red!" |

**Going once, going twice:** the auctioneer presses **SOLD** (or `S`) as usual. The screens then show *Going once…*, then *Going twice…* (about 3½ seconds each), and the player is sold. A new bid stops the countdown; **✋ Stop** cancels it; pressing SOLD again during the countdown sells at once.

**Suspense music** (a heartbeat, a dark pulsing bass and drone) plays on every screen showing the auction stage while a player is on the block. It builds as bids come in, speeds up with a ticking clock at *Going once*, adds trembling strings at *Going twice*, and stops on SOLD or UNSOLD.

**The announcer is an Indian man.** The app picks, in order: *Microsoft Prabhat (Natural), English (India)* (in Microsoft Edge), *Microsoft Ravi* (Windows English (India) speech pack), *Rishi* (Mac/iPhone). If none is on the computer, Admin → Data & sound shows how to get one; until then a male English voice is used.

The announcer speaks in a lively **cricket-commentary style** ("Team Blue come straight back, 45! This is heating up!", "SOLD! … What a signing!") at **1.2× speed** by default; the Speed slider in Admin → Data & sound goes from 0.8× to 1.8×.

Sound effects go quieter while the announcer speaks. Use the 🔊 button in the header to mute everything. **Admin → Data & sound** has volume, previews, and the announcer settings (on/off, voice, speed). These settings apply **to that screen only**: keep the voice on the projector and turn it off on the auctioneer's laptop if both are in the same room. Browsers stay silent until the page is clicked once, so each screen shows a "Click anywhere to turn on sound" tip. For the most natural voice, run the projector screen in **Microsoft Edge** (it has natural Indian English voices, chosen automatically).

## Site layout

The site opens on a **home screen with two doors: 🔨 Auction and 🏅 Sports**. Each door shows a live status line (player on the block, matches live, points leader). Inside an area, the top menu shows only that area's pages, plus 🏠 Home and Admin:

- **🔨 Auction**: Live auction · Teams · Players · Rules
- **🏅 Sports**: Overview (live matches, each game's progress, the next matches, the Overall Champions race) · Fixtures · Results · Points

Old links (`#/auction/live`, `#/fixtures/chess`, `#/live`…) still open the same pages. Admin opened from the Sports area starts on Fixtures & results; from the Auction area, on the Auction tools.

Tabs inside the Sports pages:

- **📅 Fixtures**: All games · Chess · Carrom · Badminton · Cricket (live matches at the top, then upcoming by date, then played)
- **🏆 Results**: Overview (each game's champions, medal table, latest results) · one tab per game (podium, league table, knockout matches)
- **🏅 Points**: Points table (Overall Champions) · How points work

The **Admin** console mirrors this: 🔨 Auction (Auctioneer · Players · Teams & rules), 📅 Fixtures & results (one tab per game), 🏅 Points and 💾 Data & sound.

## Fixtures & results (Phase 2)

1. **Admin → 📅 Fixtures & results**, pick a game and choose a format:
   - **League + Final**: every team plays every other team once (6 matches), the top two play the Final.
   - **Knockout**: two semi-finals, a 3rd-place match and the Final.
   - **League only**: 6 matches, top of the table wins.
   - **Custom**: add every match yourself.
   Optionally give a date, first match time, minutes per match and venue: times are filled in automatically. Every match can be edited later.
2. On the day, press **▶ Start** on a match. It shows as **Live** on the Fixtures page, with a referee's whistle.
3. Press **Enter result**: each team's score (free text, e.g. `86/4 (8 ov)` or `21-17, 21-15`), the winner and an optional note.
   League matches can be a draw/tie; semi-finals and finals need a winner.
4. The next round fills itself in: the Final takes the top two of the league table, or the semi-final winners (losers go to the 3rd-place match).
5. When a game is decided, its champions appear on the Results page with a fanfare and confetti, and the medal table updates.

League tables: win 2 pts, draw 1 (changeable under Fixtures & results). Teams level on points are split by wins, then head-to-head.
If the top teams are still level, the Sports Committee decides; the admin can set the Final teams by editing the Final, or add a play-off as a Final.
A result that later matches depend on cannot be changed until those matches are cleared, so the draw never gets out of step.

## Live scoring & awards

- **Formats** (Admin → Fixtures → Create fixtures picks these by default):
  - Chess and Carrom: each team plays 5 games against opponents drawn by chit, then 3rd place and Final from the league table.
  - Badminton: every team plays every other team twice, then 3rd place and Final.
  - Cricket: two semi-finals, 3rd place and Final.
- **Scorers** use `#/score` on their phone and sign in with a PIN. Set the PINs in Admin → 🎯 Scoring & awards: one per game, plus "All games" for the head scorer. A PIN only scores its own game; changing it signs that scorer out.
- **Every tap shows live** on match cards, the projector and `#/match/<id>`, the public match centre with the full cricket scorecard (batting, bowling, extras, fall of wickets, over by over).
- **Scoring is a list of taps** (`match.sheet.ev`), so ↶ Undo removes the last one. "Finish now" saves a result when time is up. Only the admin can reopen a saved result.
- **Match rules**: chess minutes, carrom target, badminton points/cap/games for league and Final, cricket overs, players, overs per bowler and wide/no-ball runs. Set in Admin; each match can override them on the scorer screen.
- **Awards** (`#/awards`) are worked out from the scores: Orange and Purple Caps, Player of the series, Players of the match (suggested by impact points, umpires confirm), highest score, best bowling, most sixes, best fielder, badminton best pair and player, Grandmaster of MCA, best carrom duo, Sports Day MVP and Best Female Player. The committee adds special awards (Fair Play, Best Catch…) in Admin.
- **Rule 17**: the scorer list and Admin show which teams have fielded a woman in each sport.
- Code: `js/scoring.js` (rules, no imports, also used by the server), `/api/score` and `/api/scorers` in `lib/core.js`, tests in `tests/scoring.test.mjs`.

## Points table & Overall Champions (Phase 3)

- Each game gives points for **1st, 2nd, 3rd and 4th** place. Default 10 · 7 · 5 · 3, set separately per game in **Admin → 🏅 Points** (e.g. give Cricket more weight).
- Optional extra points for every match won or drawn (off by default).
- **Bonus & penalty points** for anything outside the four games (March Past, cheering, fair play, misconduct), each shown publicly with its reason.
- A game's points are added once its final standings are known. The table says *Provisional* until all four games are decided.
- Teams level on points are split by more golds, then silvers, then bronzes. If still level, the Sports Committee decides (add a bonus point to settle it).
- When all four games are decided, the **Overall Champions** banner appears with a drum roll, fanfare and confetti.

## Mentors, captains & retained players

- **Mentors** are imported with the players (write `Mentor` in the 5th import column, or tick *Mentor* when adding a player). They are never auctioned and are listed separately on the Players page.
- In **Admin → Players**, use **Assign to team** to place a mentor, captain or retained player in a team without bidding. A retained player costs 100 points (editable); a team can retain only 1.
- **Remove from team** undoes it: a mentor goes back to waiting for a team, anyone else goes back into the auction pool.
- Import format: `Name, M/F (or Department), Games, Base price, Mentor, Note`. Only the name is required.

## Player photos

In **Admin → Players → Edit**, choose a photo. It is cropped to a square, shrunk to about 20 KB and stored in the database (not in this repository). Screens without a photo show the player's initials.

## Player forms (sent by Outlook)

**Admin → Auction → 📨 Player forms** gives every player a private link to their own form: photo, name, level in Chess, Carrom, Badminton and Cricket (Beginner / Intermediate / Pro), favourite sport and previous achievements. Every field is required.

- Add e-mail addresses with **📋 Paste e-mail list** (two columns copied from Excel: Name, e-mail) or type them in the table. E-mails and links are admin-only; they are never part of the public data.
- **✉️ Outlook** opens a ready-to-send e-mail for one player. **⬇ Mail merge file** downloads a CSV for Word → Mailings → E-mail Messages, which sends one personal e-mail per player through Outlook.
- Answers and photos appear on the auction screens as soon as a player sends the form. **Answers** shows them; if the player wrote their name differently, **Use this name in the app** updates it.

## Auction pages

- **Live auction**: the audience view (player, bid, leading team, SOLD stamp, purses, latest results).
- **Teams**: each team's captain, purse left, squad, and players per game.
- **Players**: the player pool with search and filters.
- **Rules**: bidding rules (worded from the settings and enforced by the software) and house rules.

Rules the software enforces (all numbers editable in **Admin → Teams & rules**):
- Purse 700 points per team, base price 20, squad of 14 (counting the mentor, captain and retained player).
- Bids go up by exactly +3 until 50 points, then +5. Jump bids are blocked (can be switched on).
- At least 4 female players per team, at most 5, and only 1 team may go above 4. A team that still needs female players cannot fill those places with male players.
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
- **Offline:** `node serve.mjs` saves to the `data/` folder.

## Later phases

The winners' declaration and certificates (Phase 4) will be added later. The code can also sync to a free Firebase database (`js/config.js`, `firestore.rules`) so people can follow along on their phones. It is off for now.

## Files

```
index.html        page shell (header, nav, footer)
css/styles.css    light theme with teal + gold accents
js/app.js         screens, auctioneer controls, shortcuts, confetti
js/auction.js     auction rules and actions (bids, sold/unsold, purses)
js/fixtures.js    fixtures, results, league tables and game winners
js/points.js      points system, bonus/penalty points, Overall Champions
js/sfx.js         sound effects (designed with Web Audio)
js/store.js       saves to the server, browser backup, sync status
lib/core.js       save API: Postgres / Redis / file storage, admin password
api/*.js          Vercel serverless functions (state, login, setup)
js/config.js      optional Firebase config (off)
firestore.rules   optional Firestore security rules
serve.mjs         offline server (saves to ./data)
tests/            logic tests: node tests/auction.test.mjs, node tests/photos.test.mjs (photos + player forms), node tests/fixtures.test.mjs, node tests/points.test.mjs
```
