# AB LIVE Vantage

An esports observer and broadcast HUD desktop app: CS2 and Rocket League HUDs with vMix and ATEM camera following.

> Formerly *AB LIVE HUD* (and before that *CS2 Broadcast HUD*). On first start under the new name the app copies your existing settings, logos, photos and HUD styles across automatically; the old data folder is left in place.

A desktop app for the CS2 observer PC. It reads CS2's Game State Integration (GSI), draws a broadcast HUD, and drives vMix so the observed player's camera follows the observer.

- **Live HUD** — scorebar with series pips, round and timer (bomb / defuse / timeout states), all 10 players along the bottom (alive players raised with photo + HP), observed player's camera slot with HP / name / ammo bar, round-win banner.
- **Custom radar** — top-left, using your SimpleRadar images: numbered player dots with view direction, observed player highlighted, bomb, smokes and molotovs, lower levels for Nuke / Vertigo / Train.
- **Out of game** — top bar with team names, logos, series score and the veto. No map/round info. Player strip and camera slot hidden.
- **Replay** — only players remaining (in the scorebar's spot) and the observed player's name (in the camera bar's spot). Plays back what was recorded at the moment the replay starts, so it matches the replayed footage, not the live game.
- **vMix camera control** — maps each player to a vMix input and switches a Mix, a layer on an input, a MultiView overlay, or Preview when the observer changes player. Optional: switch the HUD to out-of-game automatically when the game input leaves Program.
- **ATEM camera control** — pick any M/E (e.g. M/E 3) or Aux output, map Player 1–10 (observer slots, the numbers on the radar) to ATEM inputs, and the M/E follows the observed player. Straight to program, or via preview + CUT / AUTO. Optional automatic out-of-game when the game input leaves a chosen M/E's program.
- **Kill feed** — top-right, with team-coloured names, weapon, headshot, assist and blind-kill markers; the observed player's kills are highlighted. Position, length, timing and clear-at-round-start are adjustable.
- **Customisable** — team colours (or CT/T side colours), panel colours, opacity, corner radius, scale, Google or uploaded fonts, logos, player photos, camera-slot position, custom CSS.

## Download / build on GitHub

Ready-built apps are on the repo's **Releases** page:
- **Windows:** `AB-LIVE-Vantage-<version>-win-x64.exe` is the installer, and `AB-LIVE-Vantage-<version>-win-portable.exe` runs without installing.
- **Mac:** `AB-LIVE-Vantage-<version>-mac-universal.dmg` works on Apple Silicon and Intel. Until it has a Developer ID signature, open it once, then System Settings → Privacy & Security → **Open Anyway**.

To make a new release:
1. Bump `version` in `package.json` and add a CHANGELOG row.
2. Push to `main`.
3. GitHub builds the Windows and Mac apps (about 10 minutes) and, because that version has no release yet, publishes it on **Releases** with the CHANGELOG row as notes. Installed copies pick it up through their updater.

For a test build without a release, use **Actions → Build AB LIVE Vantage → Run workflow**; the files appear as downloads on that run.
`npm test` runs the same smoke test locally. `start.bat` still builds the Windows app on your own PC.

### Refresh assets

**Refresh assets** pulls every graphic from this repo in one click: map radars with their calibration, weapon and HUD icons, agent portraits, flags, game logos and HUD style images. Find it in the launcher's top bar (↻), or on the Setup and Roster tabs.
- Only missing or changed files download; they go into `<data folder>/library/` and are used ahead of the built-in copies.
- Your own uploads, imported icons and custom radars are never overwritten. A map that has no radar yet is set up automatically.
- Saved roster players with a SteamID64 but no photo get their Steam picture (and country, if empty).
- Only graphics are refreshed. Code and layouts come with app updates, so a newer repo can't break an older app.

To fix a missing graphic for everyone, add or replace it under `public/` in this repo and push. Everyone gets it with their next **Refresh assets**.

### Updates inside the app

The app checks this repo's newest release when it starts and every 6 hours. **File → Check for updates** (or clicking the version badge on the launcher) checks straight away.
- New versions download in the background on **Mac, Windows and Windows portable**, then install with **Restart & update**, or quietly when you close the app.
- It never restarts by itself, so it can't interrupt a show.
- Turn automatic checks, downloads or install-on-close off in **Setup → App updates** (CS2 or Rocket League panel).
- The Mac app has to be in a folder it can write to (Applications) to update itself.

**Releases are automatic:** every push to `main` builds the apps, and when `package.json` has a version that has no release yet, the build publishes it as `v<version>` with notes from the CHANGELOG. To ship an update: bump the version, add a CHANGELOG row, push.

### Signing the apps

The build signs automatically once these **repository secrets** exist (GitHub → Settings → Secrets and variables → Actions → New repository secret). Without them it builds unsigned, as before.

**Mac** (needs an Apple Developer account; signing + notarizing removes the "unidentified developer" warning):

| Secret | What it is |
|---|---|
| `MAC_CERT_P12_BASE64` | Your **Developer ID Application** certificate exported from Keychain as a .p12, then base64-encoded: `base64 -i cert.p12 \| pbcopy` |
| `MAC_CERT_PASSWORD` | The password you set when exporting the .p12 |
| `APPLE_ID` | The Apple ID email of the developer account |
| `APPLE_APP_SPECIFIC_PASSWORD` | An app-specific password from account.apple.com → Sign-In and Security |
| `APPLE_TEAM_ID` | The 10-character Team ID from developer.apple.com → Membership |

**Windows** (needs a code-signing certificate as a .pfx file; removes the SmartScreen "unknown publisher" warning over time):

| Secret | What it is |
|---|---|
| `WIN_CERT_PFX_BASE64` | The .pfx file base64-encoded (`base64 -i cert.pfx \| pbcopy` on a Mac, `[Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx"))` in PowerShell) |
| `WIN_CERT_PASSWORD` | The .pfx password |

## Launcher

The app opens on a launcher with a tile per game. Clicking a tile opens that game's HUD setup window (CS2 opens the control panel; the others show a placeholder until their integration is built). Hover a tile and press **Logo** to upload that game's logo. *File → Launcher* (Ctrl+L) or the ‹ next to the name in the control panel goes back.

To add a game: add an entry to `server/games.js` with `setup: '/your-setup-page/'` and `status: 'ready'`.

## Version

Version **1.N.0 = iteration N** — each round of changes bumps the middle number. See [CHANGELOG.md](CHANGELOG.md). The version is shown on the launcher and in the window title, and the installer is named with it (`AB-LIVE-Vantage-1.43.0-x64.exe`).

## Run it

Requires Node.js 20+ on the observer PC. The app has no runtime npm dependencies (the server, WebSocket and HTTP code are built in); only Electron, electron-builder and the optional ATEM library are installed. Run `npm audit` after `npm install` to check them.

```bash
npm install
npm start            # opens the control panel; HUD server on port 1350
npm run dist         # builds a Windows installer + portable .exe into dist/
```

On Windows you can also just double-click **start.bat**: it checks Node.js is installed, runs `npm install` and `npm run dist`, then opens the `dist` folder.

Building notes: the build doesn't recompile native modules (`npmRebuild: false`). The only native module comes in with the ATEM library and isn't needed for switching. If a build ever fails with *"Attempting to build a module with a space in the path"*, move the project to a folder with no spaces or apostrophes (e.g. `C:\dev\ab-live-vantage`). Building also downloads Electron and NSIS from GitHub once; a timeout there means the network/firewall is blocking it.

No-Electron option: `npm run server` runs the same server, then open `http://localhost:1350/control/` in a browser.

## Setup

**One click:** on each game's *Setup* tab, press **Install automatically** (CS2) or **Turn on automatically** (Rocket League). The app finds the game through Steam (all library drives) or the Epic launcher and writes the file for you; *Choose folder…* covers unusual install locations. Rocket League's ini is backed up to `.bak` before it's changed. If CS2 runs on a different PC from the HUD, use *Download the file for that PC* — it's pre-filled with this PC's address. Restart the game after installing.

The manual steps below do the same thing.

1. **CS2** — copy `cfg/gamestate_integration_customhud.cfg` into
   `…\steamapps\common\Counter-Strike Global Offensive\game\csgo\cfg\` and restart CS2. Spectate / join GOTV; the "CS2" pill goes green.
   Hide the parts of the in-game HUD you're replacing (e.g. `cl_draw_only_deathnotices 1`) and the built-in radar.
   If the HUD runs on a different PC from CS2, change `127.0.0.1` in the cfg to that PC's IP.
2. **HUD into vMix** — add a **Web Browser** input: `http://<observer-pc-ip>:1350/hud/`, 1920×1080. Layer it over the game. (Or use *File → Toggle on-screen overlay* and capture the screen.)
3. **Player camera** — the camera slot is a transparent hole at x 816, y 868, 288×162 (change under *Graphics & fonts → Layout*). Put the player-cam layer there, under the HUD. Either:
   - target **Switch a Mix** (e.g. Mix 2) and use Mix 2 as that layer, or
   - target **Set layer on input** pointing at the input holding the game + cam layer.
4. **vMix tab** — enable, enter the vMix PC IP (Settings → Web Controller must be on), *Refresh inputs*.
5. **Players tab** — pick each player's camera input and upload photos. Teams are assigned automatically and follow halftime swaps.
6. **Radar tab** — upload a SimpleRadar image per map. Calibration (pos_x / pos_y / scale) is pre-filled for the active-duty maps; use offset / zoom if the dots don't line up with the drawing.

## On-screen overlay (see the HUD while observing)

On either game's **Show** tab, press **Show overlay** (or the **F8** hotkey, which works while the game has focus). The HUD of the game you're producing appears over the game on your monitor: see-through, click-through and always on top, so you can keep observing normally. Choose the monitor, opacity and hotkey on the same card. It follows the game whose panel you have open.

Run the game in **Borderless / Windowed fullscreen**: Windows doesn't let any app draw over exclusive fullscreen.

## Saving settings

Changes to settings fields aren't saved as you type: changed fields are outlined and a **Save changes** bar appears at the bottom (or press **Ctrl+S**). **Discard** puts everything back. You can Tab through a whole form first.

## Weapon icons & radar images (CS2)

**Built in:** the app ships with the full CS2 equipment icon set (`public/icons/weapons/`, 104 icons incl. every knife, grenades and the game's kevlar / helmet icons) and radar images for the main maps plus their calibration (`public/radars/`). A fresh install shows icons and radars straight away; maps you've already set up are never overwritten, and anything in your own data folders takes priority. HUD icons live in `public/icons/hud/` — `defuser_white.svg` (defuse kit on dark backgrounds), `defuser.svg` (on the observed player's light strip), `bomb_icon.svg` (bomb carrier and bomb kills), `elimination_headshot.svg` (headshot kills in the kill feed) and `kill.svg` (every other kill); drop a same-named file into `<data folder>/icons/hud/` to replace one. The CS2 tile and panel use the built-in CS2 logo (`public/shared/game-logos/cs2.svg`) unless you upload another on the launcher tile.

These are Valve's game art, so they aren't shipped with the app — the app takes them from your own CS2 install. CS2 panel → **Setup** → *Weapon icons & radar images*:

- **Automatic:** download the command-line version of **Source 2 Viewer** (free, open source) from https://s2v.app, unzip it, point the app at `Source2Viewer-CLI.exe` and press *Get icons & radars from CS2*. It reads CS2's `pak01_dir.vpk` and imports the weapon/grenade icons (`panorama/images/icons/equipment`), the radar images (`panorama/images/overheadmaps`, including lower levels) and each map's radar calibration (`resource/overviews/*.txt`). Run it again after a CS2 update or map-pool change.
- **From a folder:** *Import weapon icons…* takes any folder of SVG/PNG files named like `ak47.svg`. *Import radar images…* takes any folder of images with the map in the name (`de_mirage_radar.png`, `de_nuke_lower_radar.png`) — e.g. a SimpleRadar download — and fills in every map at once. Overview `.txt` files in the folder update the calibration too.

- **Drop folders:** files can also be copied straight in. Weapon icons → `%APPDATA%\AB LIVE Vantage\icons\weapons\` (reload the HUD input after adding). Radar images → `%APPDATA%\AB LIVE Vantage\radars\` — anything there (sub-folders and whole unzipped downloads included) is imported automatically within a few seconds, calibration too if the overview `.txt` files are there. Both folders have an *Open folder* button on the card.
- **Ready-made radars from GitHub:** https://github.com/MurkyYT/cs2-map-icons is extracted from the game automatically and kept up to date. *Code → Download ZIP* and unzip it into the radars drop folder (or use *Import radar images…*): every map's radar (including lower levels) and calibration is set in one go. Old/variant maps without calibration data are skipped.

The radar (all CS2 styles) has a **veto strip** on top — finished maps with the winner's logo and score, the live map with the picking team and a red LIVE tag, then the remaining picks / decider — and shows **player photos** as markers (players without a photo keep the numbered dot). Both can be switched off on the Radar tab. **Armour next to health** (Graphics & fonts): helmet = kevlar + helmet, vest = kevlar only; choose icon, icon + armour value, or hidden.

Icons go to `<data folder>/icons/weapons/`; the HUD cards, the kill feed and the grenade slots use them as soon as they're imported. Weapons without an icon show their name.

## Bomb planted takeover (CS2)

When the bomb is planted, every CS2 HUD style shows a **PLANTED ON A / B** banner under the scorebar: your bomb icon, edged in the planting team's colour. It turns blue (**DEFUSING ON B**) while a CT is defusing and leaves when the round ends. The site comes from the bomb's position and the site positions in the map's overview file (`public/radars/<map>.txt`; Nuke uses the bomb's height); maps without that data show **BOMB PLANTED**. Switch it off under *Graphics & fonts*.

## Agent portraits (CS2)

A player with no photo (none on *Players & cameras* or the Roster) gets an agent portrait for the side they're on: `public/agents/CT/` for CT, `public/agents/T/` for T. The pick is random, never the same as a teammate's on that side, and remembered per SteamID64 (`agentIcons` in the config), so a player keeps the same CT and T portraits across maps, halves and restarts. To set a player's actual agents, use the **CT / T agent pickers** on the Roster tab (saved with the team) or on *Players & cameras* (any player in the match) — the game doesn't send which agent a player uses, so this is set by hand. Chosen agents always win; random picks avoid them so teammates still never match. *Graphics & fonts* has the on/off switch and **Reshuffle agent portraits** for new picks. To use your own set, put images in `<data folder>/agents/CT/` and `<data folder>/agents/T/` with the same names.

## Roster (teams & players)

Each game has a **Roster** tab: save teams (name, short name, colour, logo) and their players (name, photo, country and ID). Players are then recognised automatically in every match — their display name, photo and country flag appear without setting them again, and in CS2 they're put on the right side once their team is set as Team A / B.

- **IDs:** CS2 uses the **SteamID64**. Rocket League accepts a SteamID64, an Epic account ID, the full `Steam|…|0` / `Epic|…|0` ID, or nothing (then the in-game name is used).
- **From Steam:** paste a SteamID64 and the player's Steam name, avatar and country are pulled from their public profile (country only if their profile shows a location). *Fill everyone from Steam* does the whole team; only empty fields are filled.
- **New team from the current match:** builds a team from the players on one side, IDs included.
- **Use as Team A / B** copies the team's name, short name, logo and colour onto the scorebar.
- A name, photo or country set for one player on *Players & cameras* still overrides the roster.
- Flags (all CS2 styles and Rocket League) can be switched off under *Graphics & fonts*. Flag images: flag-icons (MIT, `public/flags/`).

## ATEM PiP (upstream key)

On the ATEM tab, add an output and set **Output** to **PiP (upstream key)**, then pick the **M/E** and **Key** (1–4). Instead of cutting the M/E to the player camera, the app makes that upstream key a **DVE** with the observed player's camera as its fill, sized and placed exactly on the HUD's camera box, and keys it on only while the HUD shows that box (no player observed, replays, out of game and Rocket League goal stacks take it off air).

The panel under the output shows the values for ATEM Software Control → Upstream Key → DVE: **Position X / Y**, **Size X / Y**, Mask off, Rotation 0. They're measured from the HUD itself (open the HUD once), using ATEM's DVE units: the 16:9 frame runs −16…+16 across and −9…+9 up/down, so one unit = 60 px at 1080p and Size 1.00 = full frame. Examples: CS2 default box (288×162 at 816, 868) → Position 0.00 / −6.82, Size 0.15 / 0.15. Rocket League default (380×214 bottom-left) → Position −12.83 / −5.58, Size 0.20 / 0.20 (the app sends the exact 0.198; set the box to 384×216 for a pixel-perfect hand-typed match). Untick *automatically* to set the key by hand.

## Player cameras

> **Web cameras (vdo.ninja) need a "secure" HUD page.** Browsers only let vdo.ninja connect inside a page opened from the same PC (`http://localhost:1350/hud/`) or over https. A HUD input opened as `http://192.168.x.x:1350/hud/` from another PC can't show them — the control panel's *Web camera links* card warns when that happens. If vMix runs on another PC, add each player's vdo.ninja link as its own vMix *Web Browser* input and pick it as that player's *vMix camera*; the app switches to it like any camera. The *Test* button next to each link opens it on its own to check it plays.

**With cameras / No cameras (remote)** on each game's *Show* tab. With no cameras the camera box is removed from the HUD (the observed player's name bar stays), vMix / ATEM stop switching player cameras, and in Rocket League the goal stacks stay out.

**Web camera links.** On *Players & cameras* → *Web camera links*, paste a link per player that shows their camera — for vdo.ninja use the *view* link, e.g. `https://vdo.ninja/?view=TXk2eK2`. The HUD then shows the observed player's camera inside the camera box itself (and the Rocket League goal stacks show each team's three links), so no vMix or ATEM input is needed. Options:
- *Keep every camera connected* (on by default): all links stay loaded out of sight, so switching player is instant.
- *No camera audio* (on by default): adds `&noaudio` to vdo.ninja links so the hidden cameras can't be heard. Other sites keep whatever audio their page plays.

The real HUD page (your vMix/OBS browser input) keeps every link connected. The control-panel preview and the monitor overlay load only the camera on screen (`?cams=active`), and the style previews load none, because with peer-to-peer links each extra viewer uses more of the player's upload.

## HUD styles

Each game's *Graphics & fonts* tab has a **HUD style** picker showing every style as a card with a small live preview (the current match, or a sample match using your team names and colours when no game is running) — click one and Save. Any style can also be opened full size at `/hudpreview/<cs2|rocketleague>/<style>/` without changing what's on air. Built-in: *Default* and *Minimal* for both games, *Tournament* for CS2 (compact centre scorebar with your event / stage line above it, spaced player rows in the bottom corners — dead players shrink to a torn, fractured row with a cracked greyed-out photo — and the observed player's camera in the middle). Every CS2 style shows the observed player's kills / assists / deaths under their name below the camera, plus *Classic* for Rocket League (rounded dark scorebug with series pips and a game/BO pill, compact player boost lists in the top corners, the observed player's camera and a score/shots/goals/assists/saves/touches strip bottom-left, and the same boost ring bottom-right). To make your own, open the data folder's `huds/<game>/` (button on that card), add a folder (e.g. `huds/rocketleague/my-style/`) with a `style.css` — it's loaded on top of the default HUD, so you only write what changes. A file named like a default HUD file (`hud.css`, `hud.js`, `index.html`) replaces it. Optional `style.json`: `{ "name": "My style", "description": "…" }`. Pick it and Save; the HUD (and the vMix input) reloads by itself.

## Flip team sides

**Flip team sides** on each game's Show tab swaps which team is drawn on the left (scorebug, player lists, goal stacks, goal graphic, out-of-game bar). In Rocket League the goal camera stacks swap overlays/keys with it.

### Kill feed icons (CS2)

CS2's game-state data doesn't include kill events, so the HUD works them out:
- **Weapon:** what the killer is holding, unless their HE has just exploded or the victim was burning in their molotov / incendiary; then the grenade is shown.
- **Blind:** the killer was flashed at the moment of the kill.
- **Through smoke:** the line from the killer to the victim passes through a smoke.
- **Jumping:** the killer's height follows a jump or fall arc.
- **Headshot:** from the killer's headshot count.

No-scope can't be shown, because CS2 doesn't send whether a sniper is scoped.

### CS2 sides and colours

- **Swap sides** (CS2 Show tab): use it when Team A is shown on the wrong side. Team A's name, logo, score, players and colour move to the other side, whichever way the sides were detected. The button stays lit while the swap is on; press it again to undo.
- **HUD colours**: **CT / T colours** colours everything by side. Pick any two colours on the same card (CT blue / T gold by default); they stay with the side, so the teams' colours flip automatically at halftime. Picking a colour switches the HUD to CT / T colours. **Standard colours** resets them, **Swap CT ↔ T colours** exchanges them. **Team colours** gives each team its own colour on both sides.
- **F7** switches between the two colour modes, even while CS2 has focus (change or clear the key on the Show tab).
- **F6** swaps the Team A and Team B colours in whichever game's panel is open, and switches that HUD to team colours (change or clear the key on the CS2 Show tab or the Rocket League Teams tab). Web request: `/api/teamcolours/swap`.
- Stream Deck / vMix web requests:
  - `/api/cs2/colours/toggle`, `/api/cs2/colours/side` and `/api/cs2/colours/team` set the colour mode.
  - `/api/cs2/swap` swaps sides.

## Sponsor rotator

One rotator for every game's HUD, set up under *Graphics & fonts → Sponsor rotator* in either game's panel (they share the same list). Add logos (transparent PNG/SVG), reorder them, set seconds per sponsor (or per logo), fade or slide, size and position, an optional label like "PRESENTED BY", and which modes it shows in (live / out of game / replay). It sits top-right; the CS2 kill feed and the Rocket League orange list + stat feed move down while it's showing.

## Rocket League

Open the **Rocket League** tile on the launcher. The HUD for vMix is `http://<pc>:1350/rl/hud/`.

1. On the spectator PC, edit `…\rocketleague\TAGame\Config\DefaultStatsAPI.ini` (or `TAStatsAPI.ini` if present). Under `[TAGame.MatchStatsExporter_TA]` set `PacketSendRate=120` (the maximum — boost and positions update fastest), keep `WebPort=49124`, then start the game.
2. Setup tab: enter that PC's IP (127.0.0.1 if it's this PC).
3. Players & cameras: pick each player's vMix camera and/or ATEM input (or map ATEM inputs by spectator number). The output targets (M/E, Aux, Mix, layer) are the same ones set on the CS2 vMix / ATEM tabs. The vMix camera and ATEM input columns only appear while that switcher is connected (your choices are kept while it's offline). Saved players you no longer need can be removed with **Delete** on their row (this works the same on the CS2 Players & cameras tab).

What it shows: transparent scorebug (event, clock with overtime, series pips, game X of best-of-Y, OVERTIME tab), both teams' boost lists, stat feed (saves, demos, shots…), goal banner (scorer, assist, speed), observed player card and boost gauge. Goal replays switch to the replay HUD automatically. Out of game shows the series and every game's score; finished games are added automatically. The Stats API doesn't send car positions, so there's no minimap. The speed unit label is editable (Graphics) in case your build reports a different unit.

**Goal graphic (its own link).** `http://<pc>:1350/rl/goal/` is a separate 1920×1080 page with just the goal graphic (scoring team's logo, GOAL, the score, scorer, assist and speed). Add it to vMix as its own Web Browser input so you can put it on air independently. It animates in on every goal and out after the hold time. Position, size, hold time and whether it also appears inside the main HUD are on the Show tab.

**Goal cameras.** On a goal, both teams' camera stacks (one vMix/ATEM input per stack, three players each) come in and stay up through the goal replay, with player names under each cam on the HUD. Set it up on the *Goal cameras* tab: pick the left (blue) and right (orange) stack inputs, then either vMix overlay channels (position each stack input in vMix to match the HUD frames — left x 0, right x 1620, y 404, 300×450) or ATEM upstream keys (set up as DVE boxes). While the stacks are up, the single player cam is taken off if it's on a vMix *Overlay channel* output or an ATEM key you choose. **POV camera follows the HUD box.** The switcher layer with the POV camera (vMix overlay 5 by default, or an ATEM key) is on air exactly when the HUD's camera box is: it goes out when the goal stacks come in, during replays, out of game and when nobody is observed, and comes back after the stacks have gone. The app remembers which input was on that overlay (or choose it on the Goal cameras tab). *Test stacks* runs it for 8 seconds. *Also take out overlay channel(s)* (default 5) removes whatever is on those vMix overlays — e.g. the player cam's box — with the player cam, and puts the same input back when the stacks go out.

**Your logo.** *Graphics & fonts → HUD logo* sets the logo above the clock, in the boost gauge and on the out-of-game bar (there's a one-click button for the Alex Bloch Live logo). With no logo the event name shows instead.

vMix and ATEM connections and outputs have their own tabs in every game's panel (they're shared, so changing them in one game changes them for all).

Test without the game: `node tools/simulate-rl.js` (add `--ot` for overtime).

Whichever game's control panel you open becomes the *active* game: it drives camera switching, the F9–F11 hotkeys and `/api/mode/…`. Each game also has its own `/api/cs2/mode/…` and `/api/rl/mode/…`.

## ATEM

`npm install` also installs `atem-connection` (the library that talks to the ATEM). In the **ATEM** tab: enable, enter the switcher's IP, choose the output (e.g. M/E 3, straight to program), then set each Player 1–10 to an ATEM input. Use *Test* to check each one. A player-specific ATEM input on the Players tab overrides the slot mapping. vMix and ATEM can run at the same time.

## Kill feed

CS2's game-state feed has no kill events, so the HUD works them out by comparing updates: a player dropping to 0 HP is matched to the enemy whose kill count rose at the same moment. Weapon is the killer's weapon in hand, headshot comes from the killer's round headshot count. Things CS2 doesn't report (wallbang, through smoke, no-scope) can't be shown. *Graphics & fonts → Kill feed → Send a test kill* lets you style it without a match.

## Mode switching

- Buttons in the control panel, or global hotkeys **F9** live, **F10** out of game, **F11** replay (work while CS2 is focused). **F7** toggles CT / T and team colours, **F6** swaps team colours (both configurable).
- Remote: `GET/POST http://<pc>:1350/api/mode/live | out_of_game | replay` — call from vMix scripting or a Stream Deck web request.
- Replay settings (start offset, speed, nudge) are on the Show tab.

## Weapon icons (optional)

Weapons show as text by default. Drop SVGs named after the weapon (`ak47.svg`, `awp.svg`, `m4a1_silencer.svg`, `usp_silencer.svg` …) into `<data folder>/icons/weapons/` and they're used automatically. The data folder opens from *File → Open data folder*.

## Testing without the game

```bash
npm run server
npm run mock-vmix -- 8089        # fake vMix on 127.0.0.1:8089
npm run simulate                 # fake GSI match on de_mirage
```

## Files

- `main.js` — Electron shell, hotkeys, overlay window
- `server/` — HTTP/WebSocket server (no runtime dependencies), GSI parsing, vMix control, config store
- `public/hud/` — the overlay
- `public/control/` — the control panel
- `cfg/` — CS2 GSI config
- `tools/` — simulator and mock vMix

## Credits

- Tec-9 kill-feed icon is from [Lexogrine's CS2 React HUD](https://github.com/lexogrine/cs2-react-hud) (MIT licence, © 2021 Lexogrine).
