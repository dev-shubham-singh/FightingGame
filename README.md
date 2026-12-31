# Storm & Flame

A browser 3D anime fighting game with online 1v1 (no server to set up) and an offline VS CPU mode (Easy, Medium, Hard).
Eight original fighters, three arenas, Training mode, desktop, touch and Xbox controls.

| Fighter | Element | Ultimate |
|---|---|---|
| Raizen | Lightning | Storm Dragon |
| Kairu | Fire | Phoenix Burst |
| Marin | Water | Leviathan Tide |
| Torvak | Rock | Mountain Fall |
| Zephra | Wind | Sky Tempest |
| Isfrin | Ice | Absolute Zero |
| Akane | Blade (sword) | Thousand Petals |
| Vesper | Shadow | Eclipse |

## Play online

Open **Versus online**, create a private room and share the 6-digit code or invite link, or use **Quick match**.
The room runs inside the creator's browser, and the two players connect directly (WebRTC). PeerJS's free public
service only introduces them.

- The host should keep the game open and on screen, especially on a phone. If the host leaves, the match ends.
- A guest who drops or reloads has 30 seconds to come back to the same match.
- Some mobile or office networks block direct connections. Try another network if joining fails.

## Run locally

Needs Node 22+.

```bash
npm ci
npm run dev:client   # game on http://localhost:5173
```

## Put it online

**Settings → Pages → Source**: choose **GitHub Actions** (not "Deploy from a branch"). Every push to `main` then
publishes the game at `https://dev-shubham-singh.github.io/FightingGame/`.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Move / camera | WASD / mouse (click to capture) | left stick / drag the right side |
| Light, heavy, kick | J or left click, K, L | ATK, HEAVY, KICK |
| Jump, dodge, block | Space, Shift, F or right click | JUMP, DODGE, BLOCK |
| Abilities, ultimate | 1 2 3, R | S1 S2 S3, ULT |

### Xbox controller

Left stick move, right stick camera, X punch, Y heavy, B kick, A jump, RB dodge, LB block, **LT + X / Y / B** abilities,
RT ultimate, Menu pause. Menus work with the D-pad, A and B. Press any button once if the browser has not noticed the pad.

### Full screen and offline

- **Android:** matches go full screen automatically (switch off in Settings), or use **Full screen** / **Install app** on the menu.
- **iPhone:** Safari has no full screen button for games; use Share → Add to Home Screen.
- **Offline:** open the game once with internet and it is cached. VS CPU and Training then work without a connection.

- **Rounds:** VS CPU and online matches are best of 3. Energy carries over between rounds.
- **Screen shake:** off by default; switch on in Settings.

- **Air combo:** punch, punch, punch (the launcher), Jump as it connects, then punch, punch, Heavy.
- **Hit-stop:** both fighters freeze for an instant on contact; presses made during it are kept.
- **Combo protection:** the 5th hit in a string throws you clear and ends the combo. After 2 hits, press Dodge to break free
  (once every 4 seconds).
- **Combos:** light × 3; cancel a light hit into kick, heavy or an ability.
- **Perfect dodge / parry:** dodge or block just before impact, then attack to counter.
- **Guard break:** heavy attacks drain the yellow guard bar.
- **Dash strike:** attack during a dodge.

## Testing

```bash
npm test                            # combat rules
npm run balance                     # CPU-vs-CPU win rates for every fighter
npm run screens                     # screenshots of each screen (after a build)
npm run perf -- 22                  # long-session memory and load test (after a build)
npm run build && npm run test:e2e   # separate Chrome processes connected over WebRTC
npm run test:features               # VS CPU, simulated controller, full screen, offline
```

The end-to-end test uses a local PeerJS broker and covers rooms, invite links, a full room, a wrong code, selection,
movement, attacks, abilities, a dropped connection, a page reload, rounds, rematch, forfeit and quick match.
It needs Google Chrome installed.

**Not yet tested:** two physical devices over the public internet and public PeerJS service, real iPhone or Android
hardware, and frame rates on any of them.

## How it works

```
shared/   combat simulation, move data, room logic, protocol
client/   net (peer-to-peer link, prediction, reconciliation, interpolation), render, character, physics, input, audio, ui
scripts/  model generator (npm run models) and combat tests
tests/    multiplayer and feature tests
client/dev  fighter lineup page used to render portraits (npm run portraits); not part of the build
```

The guest sends only inputs; the host's copy of the room decides movement, hits, damage and results. That means the
host has no lag and could cheat with a modified game, so this suits matches between friends rather than ranked play.
The earlier dedicated-server version is in the git history.

## Performance

Low / Medium / High presets plus Auto, which lowers resolution and then quality when frames drop.
Drawing is capped at 60 frames a second (30 in menus). **Settings → Performance readout** shows live figures on your device.
Pooled particles, instanced scenery, Meshopt-compressed models (about 750 KB for all eight), lazy-loaded physics and cached assets.

## Known limits

- Characters are built by code (painted faces on stylised 3D bodies), and animations are code-driven poses, not
  hand-keyed artist work. There is no skinning, so joints are separate pieces.
- Voice acting and recorded sound effects are not included; all sound is synthesised.
- Scenery breaks near ultimates and heavy impacts; it is cosmetic.
- No accounts, ranking, friends list or leaderboard.
