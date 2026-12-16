# AB LIVE Vantage — changelog

Formerly **AB LIVE HUD** (and before that CS2 Broadcast HUD).

Version **1.N.0 = iteration N**: every round of changes bumps the middle number by one.

| Version | Changes |
|---|---|
| 1.58.0 | **Refresh assets**: one button (launcher top bar, Setup and Roster tabs) pulls every graphic from GitHub: map radars and calibration, weapon and HUD icons, agent portraits, flags, game logos and HUD style images. It only downloads what's missing or changed, keeps your own uploads, adds missing maps to the radar and fills in missing roster photos from Steam. **Updates install themselves on every platform**: Mac swaps in the new app, Windows installs silently and the portable .exe replaces itself; restart with Restart & update, or it installs when you close the app. **One universal Mac .dmg** (Apple Silicon + Intel), signed so macOS allows local-network access to vMix / ATEM. Releases publish automatically when the version goes up. The header shows the AB LIVE Software icon with **AB LIVE Vantage**, and the remaining "HUD" labels are renamed. |
| 1.57.0 | **Renamed to AB LIVE Vantage.** New name in the app, windows, shortcuts and download files. Settings, HUD styles, radars and icons are copied across from the AB LIVE HUD folder on first start (the old folder is left untouched). In-app updates keep working from the same Releases page. |
| 1.56.0 | **AB LIVE Software icon tidy-up.** The app icon's red LIVE tag is now centred, and the same icon is used across every AB LIVE app and website. The LIVE in the top-left wordmark is optically centred in its red box at every size. |
| 1.55.0 | **In-app updates** from the GitHub Releases page. The app checks on start and every 6 hours; File → Check for updates or the version badge checks now. Windows (installed) downloads new versions in the background and installs them when the app closes, or straight away with **Restart & update**; it never restarts on its own during a show. Windows portable and Mac show the new version with a one-click download. An App updates card on both Setup tabs can turn off automatic checks and downloads. Releases now also carry the update files (latest.yml, .blockmap). |
| 1.54.0 | **Builds on GitHub.** A GitHub Actions workflow builds the Windows installer + portable .exe and macOS .dmg files (Apple Silicon + Intel). Run it from the Actions tab, or push a version tag (e.g. `v1.54.0`) to publish them on the Releases page. Every build runs `npm test` first, a smoke test that checks every script and starts the server. |
| 1.53.0 | **Redesign in the AB LIVE design pack** for the launcher, game pages and the CS2 / Rocket League control panels. Near-black broadcast canvas with blue studio glow, red **LIVE** wordmark and accents, Barlow Condensed / Barlow / JetBrains Mono type. Mode buttons are tally lights (LIVE red, Out of game blue, Replay amber), status pills have tally dots, the preview is labelled PGM, and the launcher has a live signal chain with a clock. On-air HUD styles are unchanged. |
| 1.52.0 | **Swap team colours hotkey**: **F6** by default; change it on the CS2 Show tab or the Rocket League Teams tab, or leave it empty for none. It works while the game has focus, on whichever game's panel is open. Web requests for Stream Deck / vMix: `/api/teamcolours/swap`, `/api/cs2/teamcolours/swap` and `/api/rl/teamcolours/swap`. A hotkey that's already taken (F8–F11) is never reused. |
| 1.51.0 | **Swap team colours** button: Team A ↔ Team B colours in CS2 (Teams tab + Show tab) and Rocket League (Teams tab, plus Swap blue / orange). It uses the colours showing in the pickers, even before you press Save, and switches the HUD to team colours. Swap CT ↔ T now also uses unsaved picker colours. |
| 1.50.0 | CS2 kill feed: utility kills fixed for real games. CS2 sends grenade owners as 17-digit numbers that were being rounded, so they never matched the killer; they're now read exactly. Molotov kills are also spotted from the victim standing in the flames, and HE kills from the HE's fuse. New **through smoke** icon (the line between killer and victim crosses a smoke) and **jumping** icon (worked out from the killer's height following a jump / fall arc). The blind icon now also uses the observed player's own flash value. No-scope can't be detected, because CS2 doesn't send scope state. |
| 1.49.0 | CS2 kill feed: utility kills show the grenade even while the killer is holding or firing a gun. A kill counts as molotov / incendiary when the victim was burning in the killer's fire, and as HE when the killer's HE has just exploded. Every weapon icon shows from the first kill (Glock, knives, Tec-9, R8, Zeus…), and knife skins with no icon of their own use the plain knife. New **killed while blind** icon (an eye with flash rays), with more reliable blind detection. |
| 1.48.0 | CS2 kill feed: **HE grenade** kills show the HE icon. The app now works this out from the grenades in the air, because by the time the HE lands the player is back on their gun. Molotov and incendiary kills are detected the same way and show their icons; grenade names added. |
| 1.47.0 | CS2: CT / T side colours are fully custom. Pick any two colours and they stay with the side, so they flip when the teams change sides, like the standard ones. Choosing a CT or T colour switches the HUD to side colours; **Standard colours** and **Swap CT ↔ T colours** buttons; side colours are now the default for new setups. |
| 1.46.0 | CS2: **Swap sides** now works however the sides were detected (Team A's name, logo, score, players and colour move to the other side); **CT / T colours ↔ team colours** switch on the Show tab, **F7** hotkey (configurable) and `/api/cs2/colours/toggle`, with side colours following the teams at halftime; new default CT blue / T gold; kill feed shows the headshot icon only on headshots (a normal kill shows just the gun); correct **Tec-9** icon (the old file was a different pistol). |
| 1.45.0 | CS2: **Cache** added — built-in radar image + calibration (also fills in on existing installs), bomb-site detection for PLANTED ON A/B, and Cache in the veto map list (the veto map field now offers the map pool as a dropdown). |
| 1.44.0 | ATEM: new **PiP (upstream key)** output — the player camera as a DVE upstream key on any M/E / key, sized and placed on the HUD's camera box (measured from the HUD), keyed on and off with that box; exact ATEM Software Control values shown under the output. |
| 1.43.0 | CS2: "PLANTED ON A/B" bomb takeover under the scorebar in every style (site worked out from the bomb's position; DEFUSING state); version shown on the launcher and window title; this changelog. |
| 1.42.0 | CS2 radar: bomb carrier marked with the bomb icon instead of a red square; dropped / planted bomb uses the same icon. |
| 1.41.0 | CS2: CT / T agent pickers per player on the Roster and Players & cameras tabs (chosen agents win, random picks avoid them). |
| 1.40.0 | `start.bat`: checks Node.js, runs `npm install` and `npm run dist`, opens the dist folder. |
| 1.39.0 | CS2: agent portraits for players without a photo — random per player per side, never shared by teammates, remembered across maps; reshuffle button. |
| 1.38.0 | Roster tab (CS2 + Rocket League): saved teams and players matched by SteamID64 / Epic ID / name, photo, country, "From Steam", new team from current match, Use as Team A/B; country flags on the HUDs; control-panel preview and monitor overlay show the on-screen web camera. |
| 1.37.0 | CS2 icons: defuse kit (white on dark, colour on light), headshot and normal-kill icons in the kill feed, bomb icon in rows and kill feed. |
| 1.36.0 | Built-in weapon icons, radar images + calibration and CS2 logo; web-camera warning when a HUD input can't load vdo.ninja, Test button per camera link. |
| 1.35.0 | Radar images drop folder (`<data>/radars`), imported automatically. |
| 1.34.0 | Armour icon redesign + setting (icon / icon + value / hidden); radar veto strip and player-photo markers; radar importer handles map variants (GitHub radar sets). |
| 1.33.0 | CS2 Tournament: fractured dead-player rows, wider row spacing; kills / assists / deaths under the observed player's name. |
| 1.32.0 | Weapon icons & radar images card: extract from the CS2 install with Source 2 Viewer, or import a folder; grenade icons. |
| 1.31.0 | Player cameras on/off (remote shows), web-link player cameras (vdo.ninja), CS2 Tournament style. |
| 1.30.0 | Renamed to AB LIVE HUD (settings carried over from the old name). |
| 1.29.0 | HUD style picker with live previews. |
| 1.28.0 | vMix / ATEM columns only shown while that switcher is connected. |
| 1.27.0 | Delete button for saved players. |
| 1.26.0 | Rocket League Classic HUD style. |
| 1.25.0 | Bug-fix batch: half-monitor scaling, mirrored camera icon, Save button instead of auto-save, boost list opacity, flip team sides, white REPLAY text, selectable HUD styles in a HUD folder. |
| 1.24.0 | Goal animation no longer repeats during the replay; replay bar layering fixed. |
| 1.23.0 | vMix overlay 5 (POV camera) follows the HUD camera box reliably. |
| 1.22.0 | POV camera overlay goes in and out with the camera box. |
| 1.21.0 | Goal graphic as its own link. |
| 1.20.0 | On-screen monitor overlay for CS2 and Rocket League, with a button on the Show tab. |
| 1.19.0 | Rocket League: scorebug overlap fixed, player cam leaves during replays, goal stacks no longer stuck. |
| 1.18.0 | Rocket League boost bars animate. |
| 1.17.0 | Rocket League boost updates instantly. |
| 1.16.0 | App icon from the AB LIVE logo. |
| 1.15.0 | Rocket League: own logo slot, player cam on the left, 6-camera goal automation with two stack inputs; vMix / ATEM settings kept per game. |
| 1.14.0 | Fixed `npm run dist` build error. |
| 1.13.0 | npm audit clean-up; one-click GSI / Rocket League Stats API install. |
| 1.12.0 | Sponsor rotator on all HUDs. |
| 1.11.0 | Rocket League HUD (transparent top bar). |
| 1.10.0 | Blue haze colours and AB LIVE logo; game logos on tiles. |
| 1.9.0 | Launcher tiles open each game's setup window. |
| 1.8.0 | New launcher with game tiles (CS2, Rocket League, Dota 2, Apex, PUBG Mobile). |
| 1.7.0 | App reskin. |
| 1.6.0 | Custom kill feed; ATEM control (choose an M/E and map inputs to players). |
| 1.5.0 | Adjustable team colours. |
| 1.4.0 | SimpleRadar-based radar. |
| 1.3.0 | HUD layout matched to the reference screenshot. |
| 1.2.0 | vMix camera control following the observed player; out-of-game and replay states. |
| 1.1.0 | First CS2 HUD desktop app. |
