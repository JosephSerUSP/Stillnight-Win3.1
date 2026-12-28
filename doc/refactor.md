# Refactor Plan

This document outlines the architectural refactor to create a single source of truth for runtime state and enforce hard layer boundaries.

## Execution audit (Current State)

* **Deterministic RNG**: implemented (`src/core/rng.js`).
* **Engine skeleton**: implemented (`src/engine/`) with import boundaries.
* **Battle / Exploration / Interpreter**: migrated to engine systems + adapters; legacy simulation managers deleted.
* **Save/load**: player checkpoints cover the party, quest log and exploration state. Battle and interpreter continuation have separate lifetimes, detailed below.
* **Input**: browser keyboard translation is presentation-side in `InputAdapter`.
* **Scene lifecycle**: presentation-side in `src/presentation/scene_manager.js`.
* **Settings**: state + persistence live in `src/infrastructure/settings.js`; no runtime `ConfigManager` class remains.
* **Audio**: browser/WebAudio implementation lives in `src/infrastructure/audio/`, consumed through `AudioAdapter`.
* **Static content**: acquisition lives in `src/data/content_loader.js`; it does not initialize runtime services.
* **Composition**: `src/main.js` wires settings, audio, content, presentation lifecycle, and boot explicitly.
* **Legacy root managers namespace**: retired. `src/managers/` no longer owns runtime behavior or compatibility exports. Presentation-local managers such as theme/window concerns remain presentation-owned.
* **Boundary guardrails**: ESLint globally rejects imports targeting the retired root managers namespace; engine imports are also barred from presentation/browser infrastructure, and presentation windows remain barred from engine systems. `AGENTS.md` records the completed ownership model for future work.

See `doc/refactor-audit-2026-08.md` for the audit that reopened and drove this cleanup.

## Assessment

Phases 0–7 established the module boundaries. Exploration turns and checkpoints were subsequently audited through player-facing entry points (see below). Runtime simulation is organized around engine systems and the session; browser infrastructure is explicit; presentation lifecycle is presentation-owned; static content acquisition is data-owned; and the historical catch-all root `src/managers/` namespace has been removed rather than preserved as a second architectural vocabulary.

The browser debug surface intentionally retains the names `window.ConfigManager` and `window.SoundManager` for existing tests. These are test-facing compatibility surfaces only. `ConfigManager` delegates directly to the settings store. `window.SoundManager` is `AudioDebug`, a wrapper over `AudioAdapter`; its historical underscore getters call explicit SoundService debug queries and reference the single infrastructure-owned caches rather than owning copies. Production `AudioAdapter` exposes only its public contract.

## Target Architecture

### Engine — `src/engine/`
Pure-ish, testable, serializable runtime rules and state: session, systems, rules, events, and engine-required ports.

### Presentation — `src/presentation/`
DOM UI, scenes, selectors, windows, theme/window lifecycle, and the scene stack/browser animation-frame lifecycle.

### Infrastructure — `src/infrastructure/`
Browser persistence and service implementations, including settings and WebAudio/MIDI playback.

### Data — `data/` + `src/data/`
Static authored content plus acquisition/loading code. Loading content does not bootstrap services.

### Adapters — `src/adapters/`
Narrow presentation/composition-facing boundaries over engine systems and browser infrastructure.

## Phases 0–6 — Complete

0. Lock behavior / deterministic RNG.
1. Engine skeleton + import boundaries.
2. Battle migration.
3. Exploration migration.
4. Interpreter/events migration.
5. UI decoupling.
6. Save/load + session authority.

## Phase 7 — Remove the remaining legacy knot (Complete)

Completed:
* retired obsolete objects/legacy barrels and ad-hoc manager globals;
* migrated Effect/Trait/Encounter responsibilities to systems/rules;
* retired `InputController` and moved keyboard intent translation presentation-side;
* moved `SceneManager` to presentation lifecycle;
* established a public audio adapter contract and isolated private-cache inspection to the test/debug surface;
* removed audio → configuration coupling and injected an explicit settings query contract from composition;
* separated settings state from `localStorage` persistence;
* separated static content loading from service initialization;
* classified `DataManager` as static content acquisition and replaced it with `ContentLoader` in `src/data/`;
* classified Sound + MIDI playback as browser audio infrastructure and moved them to `src/infrastructure/audio/`;
* retired the runtime `ConfigManager` class while preserving only a debug/test compatibility object;
* retired `src/managers/index.js` and the remaining root `src/managers/` source files;
* removed the composition root's dependency on the managers barrel;
* strengthened ESLint boundaries and repository-level `AGENTS.md` enforcement around the completed ownership model.

### Completion rule

Satisfied at the source-ownership level: no source-layer compatibility manager remains as an alternate owner of runtime state. Phase 7 is closed.

### Executable merge gate

PR CI now validates the ownership refactor rather than relying on static audit alone. The final merge head must pass source-boundary linting, the deterministic golden-log harness, the battle-selector smoke test, and the full Playwright browser regression suite. Stabilization of that suite also exposed a real duplicate-dispatch bug for hidden stepped events; the exploration system now reveals hidden event state while emitting a single gameplay `EVENT` dispatch. A green CI run on the final head is required before merge.

## Exploration and checkpoint audit

The baseline was `692e916`. The audit followed a generated floor through keyboard and pointer input, step costs, event dispatch, redraw, local and file saves, boot restore and restart. It also traced the live battle queue, dialogue interpreter, registry and authored encounter tables to establish what a map checkpoint can reproduce.

| Finding on the baseline | Change and verification |
| --- | --- |
| On an unsafe floor with four active members and +1 movement regeneration, keyboard input changed Commander MP from 820 to 816 and the injured member's HP from 1 to 3. A subsequent mouse step kept MP at 816 and raised HP to 5. | Both inputs resolve through one engine step. Browser coverage checks the exact cost and one point of healing per step. Reusing the current tile advances no enemies and consumes no MP. |
| A party already weakened at zero MP could lose HP without emitting a new state message. The scene only checked for deaths when a message existed. | Death resolution now follows every committed step. A lethal drain ends the run before the destination script or enemy movement. |
| Drawing a pursuer wrote its display glyph into the saved event. Loading JSON stripped the event method required for its next move. The reveal animation also wrote visited tiles over time. | A pure selector projects glyphs. The engine moves plain event records and commits visibility before animation. A headless test compares the next live and restored turn. |
| Both generators modified authored spawn entries. The debug map repeated fog, removal and generation logic and always chose the random generator. | Encounter defaults are resolved during generation. Debug and player maps use the same generator selection and engine rules. Seeded golden logs cover the original generation and battle examples. |
| Saves dropped narrative variables and ended-run status. Restart reused roster slots, flags and learned words. Loading repeatedly pushed a new map and desktop onto the stack. | A new run builds fresh state. The existing desktop binds to the restored session. Integration tests cover restart, repeated load, boot restore and file import. |
| The Run Info dialog promised future features. Closing it could hide the window while leaving it on the modal stack. | The dialog reads current MP, step cost and card discovery from the session. Its Close button returns input to the map. |
| Equipment transfers stored the picker’s entire decorated item, including a reference to its former owner. Repeated transfers could make later saves grow or become circular. | Transfers exchange the two actual held items. Loading older saves strips picker metadata from equipment and inventory. A round-trip test exercises both paths. |

## Ending a run

Killing the Warden used to clear a map tile and nothing else, so no run could be won. Losing a battle left the battle window open with every button disabled.

* `RunRecord` (`src/engine/session/run_record.js`) belongs to the session and is saved with it. It counts steps, victories, sacrifices and the fallen.
* `RunSystem.finish()` is the only way to close a run. It acts once and returns a plain entry. `Scene_Map.finishRun()` presents that entry for both outcomes.
* The chronicle holds entries across runs in `src/infrastructure/chronicle_storage.js`. Its rules are pure (`src/engine/rules/chronicle.js`). An entry is keyed by run, so reloading a save and finishing again replaces it.
* A victorious run's keeper is passed into `createRun()` and written onto that run's Warden event. Checkpoints carry it without reading the chronicle.
* The Warden is authored data: an actor with `phases`, an `eternal_warden` map event and a fixed floor layout. The last floor no longer turns every battle into a boss fight. Older saves have their last-floor enemy converted on load.
* Epilogue text lives in `data/endings.js`.

Coverage: `tests/finale.node.js` and `tests/finale.spec.js`.

### Remaining ownership gaps

- **Imperative script mid-wait suspension**: graph-based NPC dialogue cursors and active battle turns serialize and resume through `GameSession`, whereas imperative multi-step `InterpreterAdapter.executeSequence` async waits still complete in place before unlocking input.
- **Test-only legacy facades**: `Game_Action` (`src/objects/action.js`) and `Game_Event` (`src/objects/event.js`) remain exposed solely on the `?test=true` debug surface (`src/debug_tools.js`) for backwards compatibility with existing Playwright specs; production code no longer depends on them.

### Global Singleton Decoupling & Legacy Retirement (Proposal 3, 2026-12)

- **Instance-scoped RNG & immutable content (`ContentCatalog`)**: `GameSession` (`src/engine/session/game_session.js`) now owns an `RNG` instance and a frozen `ContentCatalog` (`src/engine/data/registry.js`). `createRun()`, `SessionSerializer`, `BattleSystem`, `BattleAdapter`, `ExplorationSystem`, `DungeonGenerator`, `EncounterRules`, `EncounterAdapter`, `EffectSystem`, `ProgressionSystem`, `TransitionLogic`, `InterpreterSystem`, and `InterpreterAdapter` accept/thread session-scoped `{ rng, content }` while keeping module-level `rng` and `Registry` as backwards-compatible defaults for standalone tests and golden-log harnesses.
- **Retired duplicate `Game_Action` execution**: extracted pure consumable execution into `useConsumableItem` (`src/engine/rules/item_use.js`). Both `BattleSystem._executeItem` and `Scene_Map.useItem` now route through it, and `Game_Action` is reduced to a `@deprecated` `?test=true` compatibility facade.
- **Unified plain floor event records**: extracted `createEventRecord` (`src/engine/rules/exploration.js`). `DungeonGenerator` now emits plain JSON-serializable records matching checkpoint-restored floors field-for-field, and `Game_Event` is reduced to a `@deprecated` `?test=true` wrapper.
- **Pre-commit fixes**: restored `GIVE_ITEM` `itemType: 'random'` treasure selection (excluding `key` and `quest` items) and excluded `quest` items from shop buy-fallback/sell lists.

### Authored Progression & Content Integrity (Proposal 1, 2026-12)

- **Closed broken progression loops**: added missing `guild_pass` (rewarded by `silent_shipment`), `obsidian_shard`, and `melted_wax` items; corrected `water_scepter`'s description; added the missing `npc_dungeon_merchant` event definition; fixed Floor 1/2/6 `treasures` arrays and added `treasure` chests to Floors 4 (`shattered_blade`) and 5 (`untarnished_signet`); added `CLEAR_EVENT` to chests/shrines; replaced `shrine_idol`'s simulated log with `MODIFY_PARTY_MAX_HP`; wired `flameRebirth` (heal + `regen`) and `etherealBody` (`EVA: 0.15`); and set `boss_killed_floor_3` / `boss_killed_floor_6` flags.
- **Automated CI content gate**: added `tests/content_integrity.node.js` and wired it into `.github/workflows/ci.yml` to enforce referential integrity across actors, maps, events, shops, quests, graphs, flags, skills, passives, states, and elements.

### Battle UX & Tactical Clarity (Proposal 2, 2026-12)

- **Tactical battle HUD**: extended `BattleSystem.getPlannedAction` and `selectBattleScreen`/`selectBattlerView` to project round number, boss/strike banner, flee chance, Front/Back row badges (`[F]`/`[B]`), turn-order badges (`#N`), active status badges (`[PSN 2]`, `[SLP 3]`, etc.), and elemental `WEAK!`/`RES` preview hints while preserving existing DOM stacking contracts.
- **Inspect stats, Formation clarity & battle shortcuts**: replaced unused `agi`/`luk` fields in `selectBattlerDetails` with real `asp`/`cri`/`eva` stats shown in `Window_Inspect`; documented Front/Back row trade-offs in `Window_Formation`; and added `Enter`/`Space`/`I`/`F`/`A` idle-turn keyboard shortcuts to `Scene_Battle`.

### Multi-Slot Save/Load UX & Manual Test Cleanup (Proposal 4, 2026-12)

- **Multi-slot checkpoints**: extended `runStorage` (`src/infrastructure/run_storage.js`) with 3 local slots (`slotKey`, `readSlot`, `writeSlot`, `clearSlot`, `summarize`, `listSlots`) while keeping Slot 1 bound to `stillnight_save_data` for Quick Save/Load and auto-resume.
- **Win3.1 Save Slots dialog**: added `Window_SaveSlots` (`src/presentation/windows/save_slots.js`), mounted via `HUDManager`, exposed under `Game → Save Slots...`, and wired through `Scene_Map.openSaveSlots()` with save/load/delete actions, overwrite confirmation, and `[In Battle]` / `[In Dialogue]` / `[Run Over]` / `[Corrupt]` tags.
- **Cleanup**: removed the 5 obsolete unreferenced scripts under `tests/manual/` and added automated coverage in `tests/improvements.node.js` and `tests/exploration_run.spec.js`.

### Portraits, Decomposition, Win3.1 Polish & E2E Coverage (Tracks 1, 2, 3, 5 — 2026-12)

- **Track 1 — Assets & Integrity**: fixed case-sensitive `spriteKey` mismatches for `golem` (`Golem`) and `crimsonLord` (`Vampire`), generated and fitted a `128×192` retro pixel-art `assets/portraits/warden.png`, and added case-sensitive disk asset assertions (portraits, location art, event images, MIDI tracks) to `tests/content_integrity.node.js`.
- **Track 3 — Coordinator Decomposition**: split `src/presentation/windows/utils.js` (`unit_slots.js`, `creature_info.js`), `src/adapters/interpreter_adapter.js` (`recruit_handler.js`, `dialogue_handler.js`), and `src/presentation/scenes/map.js` (`src/presentation/controllers/{checkpoint,party_menu,settings}_controller.js`), preserving all public APIs and ESLint boundaries.
- **Track 5 — Win3.1 Polish**: added `#desktop-tray` / `#btn-restore-app` minimize-restore strip, double-click title-bar maximize/restore, consistent `:focus-visible` dotted rings, and etched disabled button styling.
- **Track 2 — E2E Coverage**: added `tests/continuation_and_quests.spec.js` testing mid-battle/mid-dialogue checkpoint reload continuation, `silent_shipment` → `guild_pass` → dungeon descent, Floor 4 `shattered_blade` chest clearing → `Shattered Edge` shop unlock, battle keyboard shortcuts (`F`, `I`, `Escape`), and Win3.1 minimize/restore tray.

### Dormant World Activation & Commander Tactical Orders (2026-12)

- **Dormant world & mechanics awakened**: placed `npc_yukio` on Floor 3 (`Rusted Choir`), added `breakable_wall` support (`placement: 'wall'` via `DungeonGenerator._populateEvents`'s `pickWallCell()` helper) on Floor 2 (random interior wall) and Floor 6 (`Stillnight Sanctum` at `(11, 7)`), enriched `loc_temple` and `loc_abandoned_house` with `HEAL_PARTY` + new `RESTORE_COMMANDER_MP` interpreter command (full MP + removes `weakened`), and assigned all 6 unused passives in `data/passives.js` to non-initial-party actors (`shadowStalker`, `crimsonLord`, `highPixie`, `archangel`, `larva`). Added unreachable-graph and unused-passive assertions to `tests/content_integrity.node.js`.
- **Commander Tactical Orders in Battle**: added `ward` (`+6 DEF`, 2 turns) and `focus` (`+25% ATK`, `+15% CRI`, 2 turns) states in `data/states.js`; exported `COMMANDER_ORDERS` and implemented `BattleSystem.executeCommanderOrder()` (`mend` 30 MP, `ward` 40 MP, `focus` 25 MP with focus-fire retargeting) routed through `BattleAdapter`; surfaced `[WRD]`/`[FCS]` badges in `unit_slots.js`, added the `Orders` button and `#commander-orders-bar` in `Window_Battle` (data-passed from `Scene_Battle` to preserve ESLint boundaries), and wired `'o'`/`Escape` shortcuts plus unit and E2E tests.

### QoL, Bestiary Codex, Battle Decomposition & Floor Secrets (Roadmap 0–4, 2026-12)

- **Step 1 — Player Feel & QoL**: added persistent `battleSpeed` (`normal` / `fast` / `instant`) in `settings.js`, `SettingsAdapter`, `SettingsController`, `Window_Battle`, and `Scene_Battle`; updated `Window_Help` with battle shortcuts, Commander Orders, the 5-color pentagon, row modifiers, breakable walls, and town sanctuaries; added compact inline trait summaries (`formatTraitSummary`) in `Window_EquipItemSelect` and `Window_Shop`; and made `elixir_of_insight` apply to the entire living party (`scope: "all-ally"`).
- **Step 2 — Persistent Win3.1 Bestiary**: added pure codex rules (`src/engine/rules/bestiary.js`), `localStorage` persistence (`src/infrastructure/bestiary_storage.js`), `selectBestiary` (`src/presentation/selectors/bestiary.js`), and split-pane `Window_Bestiary` (`src/presentation/windows/bestiary.js`) under `Run → Bestiary`, tracking seen/defeated/recruited counts across runs.
- **Step 3 — Battle Architecture Decomposition**: extracted `src/engine/systems/commander_orders.js` from `src/engine/systems/battle.js`, `src/presentation/windows/battle_animator.js` from `src/presentation/windows/battle.js`, and `src/presentation/controllers/battle_action_controller.js` from `src/presentation/scenes/battle.js`, keeping all public APIs, ESLint boundaries, and golden logs unchanged.
- **Step 4 — Deeper Floor Content & Secrets**: extended `BREAKABLE_WALL` in `InterpreterSystem` to push `onBreak` reward scripts, added `breakable_wall_cache` (`35G` + `sigil_ink`) on Floor 2 and a shortcut message on Floor 6, and added Yukio's Floor 3 contract quest (`yukio_obsidian_contract`: `obsidian_shard` → `120G`, `150 XP`, `wind_charm`, `yukio_contract_done` + Warden insight) alongside a Floor 3 treasure chest.

### Quest XP, 5-Color Skills, A11y Polish & Large-Window Cleanup (Roadmap 0–1–3–4–2, 2026-12)

- **Quest XP & 5-Color Skill Pentagon**: wired `rewards.xp` in `QuestSystem.applyRewards()` (`src/engine/systems/quest.js`) and `DialogueHandler.completeQuest()` so quest completions distribute XP and log level-ups alongside `rewards.flags`; added `tidalPulse` (`Blue`) and `emberFang` (`Red`) in `data/skills.js` on non-initial-party actors and enforced 5-element offensive skill coverage in `tests/content_integrity.node.js`.
- **Keyboard-First & Accessibility**: added `WindowManager.handleInput()` delegation to `topWindow.onKeyDown(e)`, ARIA listbox/list roles and `ArrowUp`/`ArrowDown`/`Home`/`End` navigation in `Window_Bestiary` and `Window_SaveSlots`, keyboard scrolling in `Window_Help`, and a live active-quest counter (`#status-quests`) in the desktop status bar.
- **Large-Window Decomposition**: extracted `DesktopMenuBar` (`src/presentation/windows/menu_bar.js`) from `src/presentation/windows/desktop.js` and `TypewriterRenderer` / `tokenizeInlineHtml` (`src/presentation/windows/typewriter.js`) from `src/presentation/windows/event.js`, preserving all public APIs and ESLint boundaries.

### Desktop QoL, Combat SFX & Bestiary Lineages (Roadmap 2–3–4, 2026-12)

- **Interactive Desktop QoL & Mute**: added `describeTile()` hover tooltips in `src/presentation/selectors/exploration.js` (rendered onto tile `title` attributes in `Window_Exploration`), made `Floor`/`Items`/`Quests` status-bar counters clickable shortcuts (`#btn-status-floor`, `#btn-status-items`, `#btn-status-quests`), and added a persistent `#btn-mute` title-bar toggle backed by `settings.muted` and `SoundService._volume()`.
- **Retro WebAudio SFX**: added `ORDER_WARD`, `ORDER_FOCUS`, `CRIT`, `WALL_HIT`, and `WALL_BREAK` synthesized cues to `data/sounds.json`, wired them into `BattleActionController`, `Scene_Battle`, and `InterpreterSystem`, and enforced core cue presence in `tests/content_integrity.node.js`.
- **Bestiary Lineages & Matchups**: extended `selectBestiary()` and `Window_Bestiary` to display elemental `Weak to`/`Strong vs` matchups and spoiler-safe `Evolution` lineages (`From:` / `Into:`, masking undiscovered targets as `???`).

### 3-Track Ontological Refactor (2026-12)

- **Track A — True Combat Ontology**: unified `data/elements.json` onto the 5-color pentagon (`Red`/`Green`/`Blue`/`White`/`Black`) with shared `calculateElementMultiplier` (`src/engine/rules/elements.js`); added `poison` to `data/states.js` with negative-`HRG` DoT; implemented `restriction >= 4` action skipping and `removeAtDamage` wake checks; implemented real `CRI`, `EVA`, `DEF`, and Front/Back (`1.15x`/`0.85x`) row modifiers in `BattleSystem`; emitted `hpBefore`/`hpAfter` deltas from `EffectSystem` for live HP gauge animations; moved battle-start passives, fleeing, victory rewards, and post-battle healing into `BattleSystem` / `BattleAdapter`.
- **Track B — Engine & Session Sovereignty**: introduced `GameSession` (`src/engine/session/game_session.js`) as the explicit runtime aggregate; moved evolution execution and unit sacrifice rules into `ProgressionSystem`; added `Registry.getPassive()` and made `Game_Battler` Registry-first; stopped `Window_Battle` from mutating domain `target.hidden`; extended `eslint.config.js` engine purity boundaries to cover `src/objects/**`.
- **Track C — Full Battle & Dialogue Continuation**: wired `session.battle` and `session.interpreter.dialogue` through `BattleAdapter`, `DirectorSystem` (`getCursor` / `resumeFromCursor`), `InterpreterAdapter` (`resumeDialogue`), `SessionSerializer`, `Scene_Battle`, and `Scene_Map` so active NPC conversations and idle battle turns persist and resume cleanly across checkpoints.

### Hardening pass (2026-12)

- **Random continuation**: `RNG` (`src/core/rng.js`) now exposes validated `getState()` / `setState()` snapshots; `SessionSerializer` stores/restores `rng` on version 1 checkpoints (backwards-compatible with older saves lacking `rng`), and remaining gameplay `Math.random()` calls in `TransitionLogic` and `InterpreterSystem` were replaced with the shared PRNG.
- **Engine boundary cleanup**: removed `window.*` test-global assignments from `src/engine/` modules (`quest_state.js`, `progression.js`, `quest.js`) and centralized them in `src/debug_tools.js`; deleted unused `src/objects/sprites.js` and `src/engine/rules/battle_hooks.js`; removed production reliance on `window.dataManager` in `BattleAdapter`.
- **Safe formula evaluation & content completeness**: replaced `new Function` in `evaluateFormula` (`src/core/utils.js`) with a pure recursive-descent arithmetic parser; sanitized inline HTML tags in `Window_Event`; implemented `mp_heal`, `remove_status`, `MUSIC`, and `SET_STATUS` for authored pub drinks and shrines; indexed and connected nested Pub NPC graphs (`npc_drunkard`, `pub_alicia`); and hardened `SessionSerializer` battle queue reconnection and deep cloning.
