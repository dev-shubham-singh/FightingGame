# Storm & Flame

A browser 3D anime fighting game with server-authoritative online 1v1 and an offline VS CPU mode (Easy, Medium, Hard).
Two original fighters (Raizen and Kairu), three arenas, desktop and touch controls.

## Run locally

Needs Node 22+.

```bash
npm ci
npm run dev:server   # game server on :2567
npm run dev:client   # game on http://localhost:5173
```

Open the game in two browser windows. To try two devices on the same Wi-Fi, open `http://<your-computer-ip>:5173` on both
(addresses starting `192.168.` find the server automatically; otherwise set it in Settings).

## Put it online

### 1. Game server (Render)

GitHub Pages only serves static files, so the multiplayer server is hosted separately.

1. Sign in at render.com with GitHub.
2. New → **Blueprint** → pick this repository. `render.yaml` configures the service.
3. When it is live, copy its address, for example `https://storm-flame-server.onrender.com`, and check `/health`.

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake, and may be restarted at any time (which ends running matches).
Any host that runs Node and allows WebSockets also works: build with `npm ci --omit=dev`, start with `npm start`.

### 2. Game site (GitHub Pages)

1. Repository **Settings → Secrets and variables → Actions → Variables**: add `VITE_SERVER_URL` = `wss://<your-server-address>`.
2. **Settings → Pages → Source**: choose **GitHub Actions** (not "Deploy from a branch").
3. **Actions → Deploy game to GitHub Pages → Run workflow**.

The game is then at `https://dev-shubham-singh.github.io/FightingGame/`.
Without the variable you can still paste the server address into the in-game Settings on each device.

## Environment variables

| Where | Name | Purpose |
|---|---|---|
| Server | `PORT` | Listen port (hosts usually set this) |
| Server | `ALLOWED_ORIGINS` | Sites allowed to connect |
| Server | `RECONNECT_SECONDS` | Reconnect window, default 30 |
| Server | `START_ENERGY`, `MATCH_SECONDS` | Testing only |
| Client build | `VITE_SERVER_URL` | Server address |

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

- **Combos:** light × 3; cancel a light hit into kick, heavy or an ability.
- **Perfect dodge / parry:** dodge or block just before impact, then attack to counter.
- **Guard break:** heavy attacks drain the yellow guard bar.
- **Dash strike:** attack during a dodge.

## Testing

```bash
npm test                        # combat rules
npm run build && npm run test:e2e   # two separate Chrome processes against a real server
npm run test:features              # VS CPU, simulated controller, full screen, offline
```

The end-to-end test covers rooms and invite links, selection, movement, attacks, abilities, health, a cut network connection,
a page reload, the result screens, rematch, forfeit and quick match. It needs Google Chrome installed.

**Not yet tested:** two physical devices over the public internet, real iPhone or Android hardware, and frame rates on any of them.

## How it works

```
shared/   combat simulation, move data, protocol (used by both sides)
server/   Colyseus room: matchmaking, lobby, authoritative 60 Hz simulation, 30 Hz snapshots
client/   net (prediction, reconciliation, interpolation), render, character, physics, input, audio, ui
scripts/  model generator (npm run models) and combat tests
tests/    two-browser multiplayer test
```

Clients send only inputs. The server decides movement, hits, damage, energy, cooldowns and results.
Your own fighter is predicted locally and corrected from server snapshots; the opponent is interpolated 100 ms behind.

## Performance

Low / Medium / High presets plus Auto, which lowers resolution and then quality when frames drop (including from thermal throttling).
Pooled particles, instanced scenery, Meshopt-compressed models (under 100 KB for both), lazy-loaded physics and cached assets.

## Known limits

- Art is stylised low-poly, generated by code. Attack animations are code-driven poses, not motion capture or authored clips.
- No KTX2 textures: models use vertex colours and there are no image textures to compress.
- Rapier drives destruction debris only. Fighter movement and hits use the shared simulation so server and client agree exactly.
- Scenery breaks near ultimates and heavy impacts; it is cosmetic.
- No accounts, ranking, friends list or leaderboard.
