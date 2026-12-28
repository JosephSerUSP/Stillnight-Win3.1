# Project Architecture & Implementation Guide

## 1. Introduction
This document details the architecture of the project. It serves as the primary reference for understanding the codebase's structural decisions, control flow, and data management. It is written to assist both human developers and AI agents in navigating and extending the system.

## 2. Core Philosophies

### 2.1. DOM-First User Interface
Unlike many HTML5 games that rely on `<canvas>` for rendering UI, this project exclusively uses the **HTML DOM** for all Interface elements (Windows, Buttons, Text).
*   **Why**: Ensures crisp text rendering, native accessibility, and simpler styling via CSS.
*   **Implementation**: `Window_Base` wraps a hierarchy of `div` elements. Animations are handled via CSS transitions or `requestAnimationFrame` manipulating style properties.
*   **Constraint**: Do not attempt to "draw" UI on the canvas. Use `document.createElement` or the `UI.build` helper.

### 2.2. Async & Event-Driven Logic
The game **does not** rely on a central "Update Loop" for game logic.
*   **Exploration**: Driven by Input Events (`keydown`, `click`). Movement and interaction happen only when triggered.
*   **Combat**: Driven by an `async/await` flow in `Scene_Battle` (via `BattleAdapter` and `BattleSystem`). The game waits for animations (`await delay()`) rather than counting frames in an `update()` method.
*   **SceneManager**: While it has an `update()` method, it is primarily for global hooks. Most Scenes (`Scene_Map`) do not implement `update()`.

### 2.3. Run ownership

A run is represented by a `GameSession` (`src/engine/session/game_session.js`) owning `party`, `exploration`, `quests`, `record`, optional suspended `battle`, `interpreter` (including resumable graph dialogue `dialogue` cursor), an owned `RNG` instance, and an immutable `ContentCatalog` snapshot (`src/engine/data/registry.js`). `createRun(content)` builds them together. The map scene presents one session at a time, and battle/shop scenes receive its party and session-scoped dependencies by reference. Loading a checkpoint binds the desktop to the restored `GameSession` and automatically resumes any active battle or NPC dialogue cursor.

### 2.4. Unified Effect System
All changes to battler state (Damage, Healing, Buffs, XP) are routed through a unified pipeline:
1.  **Source**: `BattleSystem` (combat skills/items) or `useConsumableItem` (`src/engine/rules/item_use.js` for field & combat consumables).
2.  **Logic**: `EffectSystem` (Pure Logic).
3.  **Application**: `EffectSystem.apply`.

---

## 3. Bootstrapping & Lifecycle

### 3.1. Entry Point (`src/main.js`)
The application bootstraps in `main()`:
1. Load settings, configure audio and create the content loader, scene manager and window manager.
2. Push `Scene_Boot` to acquire authored content, populate the registry and initialize theme and audio.
3. Read the local checkpoint if available and enter `Scene_Map`. A fresh map creates a run on start.
4. Route keyboard input through the window manager and then the active scene.

### 3.2. Scene Lifecycle
Scenes inherit from `Scene_Base`.
1.  **Push**: `sceneManager.push(newScene)` pauses the current scene.
2.  **Start**: `newScene.start()` is called.
3.  **Pop**: `sceneManager.pop()` destroys the current scene and resumes the previous one.

```mermaid
sequenceDiagram
    participant Main
    participant SM as SceneManager
    participant Boot as Scene_Boot
    participant Map as Scene_Map

    Main->>SM: new SceneManager()
    Main->>SM: push(new Scene_Boot)
    SM->>Boot: start()
    Boot->>ContentLoader: loadData()
    Boot->>SM: push(new Scene_Map)
    SM->>Map: start()
    Note over Map: Game Loop (Input Wait)
```

---

## 4. System & Adapter Architecture (The Engine)
The project is transitioning to a "Hexagonal" (Ports & Adapters) architecture. Core logic resides in `src/engine/` and communicates with the UI via `src/adapters/`.

### 4.1. Core Engine (`src/engine/systems/`)
*   **BattleSystem**: Stateless logic for Turn Order, AI decisions, and Round resolution.
*   **ExplorationSystem**: Logic for grid movement, collisions, event triggers, and visibility.
*   **InterpreterSystem**: Logic for event command execution and state management.
*   **EffectSystem** (`src/engine/rules/effects.js`): Pure registry of effect handlers.
*   **TraitRules** (`src/engine/rules/traits.js`): Pure logic for parameter calculations and passive traits.
*   **EncounterRules** (`src/engine/rules/encounter_rules.js`): Pure logic for initiative calculation. (Encounter generation is handled by Generators/ExplorationSystem).

### 4.2. Adapters (`src/adapters/`)
*   **BattleAdapter**: Connects `Scene_Battle` (UI) to `BattleSystem`.
*   **ExplorationAdapter**: Connects `Scene_Map` to `ExplorationSystem`.
*   **InterpreterAdapter**: Connects `Scene_Map` events to `InterpreterSystem` and handles UI side-effects (Show Text, Quest Offers).

### 4.3. Browser and presentation services

`src/infrastructure/` implements settings storage, checkpoint storage and file transfer, and WebAudio/MIDI. `src/data/content_loader.js` acquires static content. Scene and window stacks live in presentation. The map input adapter translates browser keys into movement intents.

---

## 5. Game Objects

### 5.1. Game_Party (`src/objects/party.js`)
*   **Storage**: Holds the `slots` array and inventory. The `members` getter returns occupied slots.
*   **Slots**: Fixed indices (0-3: Active, 4: Summoner, 5+: Reserve).
*   **Ownership**: Created for a run and shared with battle and shop scenes.

### 5.2. Game_Battler (`src/objects/battler.js`)
*   **Composition**: Combines `actorData` (Static Template) with instance state (`hp`, `level`, `equipment`).
*   **Stats**: Calculates parameters dynamically using `TraitRules`.

### 5.3. Exploration state

`ExplorationState` holds generated floors, their event records and visited tiles, the party position, floor progress, and run activity. `ExplorationAdapter` reads that state from the bound session. The standalone `Game_Map` used by debug tools delegates generation and fog operations to the same exploration system.

---

## 6. The UI System

### 6.1. Window_Base (`src/presentation/windows/base.js`)
The ancestor of all UI components.
*   **Structure**:
    ```html
    <div class="window-frame">
      <div class="window-header">...</div>
      <div class="window-content">...</div>
      <div class="window-footer">...</div>
    </div>
    ```
*   **Lifecycle**: `open()` / `close()` with CSS-based animations.

### 6.2. UI.build (`src/presentation/windows/builder.js`)
A helper utility to construct DOM trees declaratively.

```javascript
UI.build(parent, {
    type: 'panel',
    props: { className: 'my-class' },
    children: [...]
});
```

---

## 7. Combat System (Scene_Battle)

### 7.1. Round-Based Turn System
*   **System**: `BattleSystem` (`src/engine/systems/battle.js`).
*   **Logic**:
    1.  `planRound()`: Sorts participants by Total Speed (Action Speed + Skill Speed). Excludes Summoner from turn queue. Handles First Strike / Sneak Attack logic.
    2.  `resolveRound()`: Iterates through the sorted queue.
*   **Flow**:
    *   Pre-round: Command Input.
    *   Execution: Actions execute sequentially.

### 7.2. Action Pipeline
All production actions flow through `EffectSystem` (`src/engine/rules/effects.js`):

**A. Combat Pipeline (`BattleSystem`):**
Used during combat rounds for full determinism, turn order control, and event batching.
1.  **Selection**: `BattleSystem.getAIAction` or Player Input.
2.  **Execution**: `BattleSystem.executeAction` calls `_executeSkill` (or delegates consumables to `useConsumableItem`).
3.  **Resolution**: Invokes `EffectSystem.apply()` using session-scoped `{ rng, content }`.

**B. Field Consumable Pipeline (`useConsumableItem`):**
Used for item usage from Menus (`Scene_Map.useItem`) and shared with `BattleSystem._executeItem`.
1.  **Call**: `useConsumableItem({ party, subject, item, target, rng })`.
2.  **Resolution**: Deducts the item from inventory, runs `EffectSystem.apply()`, and returns formatted `Event[]`.

*(Legacy `Game_Action` in `src/objects/action.js` is retained solely as a `@deprecated` `?test=true` compatibility facade.)*

```mermaid
flowchart LR
    Start([Turn Start]) --> Select{Action Type}
    Select -->|Attack| Atk[Apply Attack Logic]
    Select -->|Skill| Skill[Apply Skill Effects]
    Select -->|Item| Item[Consume & Apply Effects]

    Atk --> Events[Generate Event Log]
    Skill --> EffectSys[Call EffectSystem]
    Item --> EffectSys

    EffectSys --> Events
    Events --> UI[Animate in Scene_Battle]
```

---

## 8. Exploration System (Scene_Map)

### 8.1. A map turn

Both clicks and keys submit a tile destination. The engine checks bounds, distance, walls, and visible obstacles before committing movement.

| Outcome | Simulation | Presentation |
| --- | --- | --- |
| `BLOCKED` | Keeps position and consumes no turn | Reports the applicable movement restriction |
| `INTERACT` | Interacts with an obstacle from the current tile | Runs its authored `onInteract` script |
| `EVENT` | Reuses the event on the occupied tile | Runs `onEnter` again, allowing the player to reopen stairs or a shop |
| `STEP` | Moves, reveals nearby tiles, applies step costs and checks deaths. Surviving parties regenerate once, reveal a completed floor, uncover the destination event, and advance pursuers. | Draws the resulting state, plays feedback, and dispatches the destination script once |

`selectMapGrid` derives glyphs and classes from the floor, events, and party perception. The reveal animation holds a temporary mask over the completed grid. A checkpoint taken during the animation contains the fully revealed floor.

### 8.2. Event Execution
*   **System**: `InterpreterSystem` (`src/engine/systems/interpreter.js`).
*   **Adapter**: `InterpreterAdapter` (`src/adapters/interpreter_adapter.js`).
*   **Command Pattern**: Events are lists of commands (`TEXT`, `GIVE_ITEM`, `BATTLE`).
*   **Async**: `executeSequence` pauses map input until the event chain completes.

---

## 9. Guidelines for AI Agents

When modifying this codebase, strictly adhere to these rules:

1.  **NO Canvas Drawing**: Never try to draw UI on a canvas. Create a `Window_X` class extending `Window_Base` and use DOM elements.
2.  **Respect State Ownership**: Do not look for `window.$gameParty`. Access `this.party` within the context of the current Scene or Adapter.
3.  **Use the Action Pipeline**: Do not modify HP directly in battle or field item logic. Route combat actions through `BattleSystem` and consumables through `useConsumableItem` (`src/engine/rules/item_use.js`) so logs, animations, and side-effects occur.
4.  **Async/Await Over Update**: If adding a sequence (like a tutorial), write an `async` function and `await` the steps. Do not try to implement a state-machine in an `update()` loop.
5.  **Data-Driven**: Hardcode as little as possible. Define new items/skills in `data/` JSON files, and new behavior in `EffectSystem` or `TraitRules`.

---

## 10. Checkpoint scope

The local slot, boot restore, and JSON import use the same version 1 map checkpoint reader. Generated and restored floor event records are both plain JSON-serializable objects created via `createEventRecord` (`src/engine/rules/exploration.js`) and driven by the same chase rule. Legacy saves can omit narrative variables, run activity, or RNG state; the reader defaults missing fields safely and infers a lost run when the Commander has zero HP. Older saves lack a marker for a run completed with a living Commander.

Active battle state (`session.battle`), graph-based NPC dialogue cursors (`session.interpreter.dialogue`), and PRNG position (`session.rng`) are serialized and restored through `GameSession`. Only imperative multi-step `InterpreterAdapter.executeSequence` async waits still complete in place. See the [ownership audit](refactor.md#exploration-and-checkpoint-audit) for details.
