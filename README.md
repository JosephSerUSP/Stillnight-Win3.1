# Stillnight

Stillnight is a browser dungeon RPG set inside a Windows 3.1-style desktop. The town is your first floor card. Recruit a party, choose its formation, and spend the Commander's MP to explore deeper cards. The map, party sheet, and event log stay visible together.

The Eternal Warden waits on the sixth floor. Beating it ends the run, and the strongest creature you had left stays below: you will meet its echo beside the Warden next time.

## Play locally

From the repository root, run `python -m http.server 8080` and open [Stillnight in your browser](http://localhost:8080/). The game uses native ES modules and loads its authored data over HTTP. It has no build step.

| Control | Action |
| --- | --- |
| Arrow keys, WASD, or click an adjacent tile | Move one tile or interact with an obstacle / breakable wall |
| Click the tile under the party | Use its event again, such as stairs you previously declined |
| I, F, Q | Open inventory, formation, or quests |
| Battle: Enter / Space, O, I, F, A, Escape | Resolve round, Commander orders (`Mend` / `Ward` / `Focus`), item, formation, auto-battle, or cancel |
| Settings → General | Change theme, auto-battle, window animations, or **Battle Speed** (`Normal` / `Fast` / `Instant`) |
| Run → Info | Check the current floor, cards discovered, and MP cost per step |
| Run → Chronicle | Read how your finished runs ended |
| Run → Bestiary | Browse encountered, defeated, and recruited creatures across runs |
| Game → Save Game / Save Slots... / Save Game File | Keep checkpoints in 3 browser slots (with mid-battle / mid-dialogue continuation) or export JSON |

## Development

CI uses Node 20. Install development dependencies with `npm ci`. Run `npm run check` to execute ESLint boundary checks, the deterministic golden-log harness, all four Node test suites (`exploration_turns`, `finale`, `improvements`, `content_integrity`), and the standalone adapter/selector/graph/serializer tests. With an HTTP server running on port 8080, install Chromium using `npx playwright install chromium` and run `npm test` for the browser suite.

The [architecture guide](doc/ARCHITECTURE.md) follows a run from boot through a map turn. The [refactor tracker](doc/refactor.md) records ownership decisions, audit evidence, and remaining work.
