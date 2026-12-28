import { Scene_Base } from "./base.js";
import { Scene_Battle } from "./battle.js";
import { Scene_Shop } from "./shop.js";
import { createRun } from "../../engine/session/new_run.js";
import { Game_Battler } from "../../objects/battler.js";
import { useConsumableItem } from "../../engine/rules/item_use.js";
import { InterpreterAdapter } from "../../adapters/interpreter_adapter.js";
import { HUDManager } from "../managers/hud_manager.js";
import { ThemeManager } from "../managers/theme.js";
import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { SettingsAdapter } from "../../adapters/settings_adapter.js";
import { InputAdapter } from "../../adapters/input_adapter.js";
import { Window_Desktop } from "../windows/index.js";
import { ProgressionSystem } from "../../engine/systems/progression.js";
import { BattleSystem } from "../../engine/systems/battle.js";
import { ExplorationAdapter } from "../../adapters/exploration_adapter.js";
import { selectPartyHUD } from "../selectors/party.js";
import { selectMapGrid, selectRunInfo } from "../selectors/exploration.js";
import { selectInventory } from "../selectors/inventory.js";
import { selectBattlerDetails } from "../selectors/details.js";
import { selectQuestLog } from "../selectors/quest.js";
import { selectEpilogue, selectChronicle } from "../selectors/chronicle.js";
import { RunSystem } from "../../engine/systems/run.js";
import { addToChronicle, latestKeeper } from "../../engine/rules/chronicle.js";
import { chronicleStorage } from "../../infrastructure/chronicle_storage.js";
import { runStorage } from "../../infrastructure/run_storage.js";
import { SessionSerializer } from "../../engine/session/serializer.js";
import { rng } from "../../core/rng.js";

/**
 * @class Scene_Map
 * @description The main scene for exploration. Currently acts as a central hub
 * handling map logic, UI creation, and delegation to sub-scenes like Battle and Shop.
 * @extends Scene_Base
 */
export class Scene_Map extends Scene_Base {
  /**
   * Creates a new Scene_Map.
   * @param {import("../../data/content_loader.js").ContentLoader} dataManager - The data manager.
   * @param {import("../scene_manager.js").SceneManager} sceneManager - The scene manager.
   * @param {import("../windows/index.js").WindowManager} windowManager - The window manager.
   * @param {Object} [session] - The game session state.
   */
  constructor(dataManager, sceneManager, windowManager, session) {
    super(dataManager, windowManager);
    this.sceneManager = sceneManager;
    if (session) this.bindSession(session);
    this.interpreter = new InterpreterAdapter(this);
    this.inputLocked = false;
    this.revealView = null;
    this.currentInteractionEvent = null;

    this.hud = new Window_Desktop();
    const gameContainer = document.getElementById("game-container");
    gameContainer.innerHTML = "";
    gameContainer.appendChild(this.hud.element);

    this.addEventListeners();

    this.hudManager = new HUDManager(windowManager, gameContainer);
    this.inputController = InputAdapter.create(this);

    // Scene-specific close handlers (defaults are set by HUDManager)
    this.hudManager.eventWindow.onUserClose = this.interpreter.closeEvent.bind(this.interpreter);
    this.hudManager.recruitWindow.onUserClose = this.interpreter.closeRecruitEvent.bind(this.interpreter);
    this.hudManager.formationWindow.onUserClose = this.closeFormation.bind(this);
    this.hudManager.inventoryWindow.onUserClose = this.closeInventory.bind(this);
  }

  bindSession(session) {
    this.session = session;
    if (session?.rng) rng.setState(session.rng);
    this.map = new ExplorationAdapter(session);
  }

  get party() { return this.session.party; }
  get runActive() { return this.map.state?.runActive ?? true; }
  set runActive(value) { this.map.state.runActive = value; }

  get windowLayer() {
      return this.hudManager.windowLayer;
  }

  get eventWindow() {
      return this.hudManager.eventWindow;
  }

  /**
   * Transitions to the battle scene.
   * @method startBattle
   * @param {number} x - The x coordinate of the event.
   * @param {number} y - The y coordinate of the event.
   * @param {Object} [encounterData] - Specific encounter data.
   * @param {boolean} [isSneakAttack] - Whether it is a sneak attack.
   */
  startBattle(x, y, encounterData = null, isSneakAttack = false, isPlayerFirstStrike = false, restoredBattleState = null) {
      this.setStatus("Enemy encountered!");
      if (!restoredBattleState) this.logMessage("[Battle] Shapes uncoil from the dark.");
      this.sceneManager.push(new Scene_Battle(this.dataManager, this.sceneManager, this.windowManager, this.party, null, this.windowLayer, this.map, x, y, this.getSharedWindows(), encounterData, isSneakAttack, isPlayerFirstStrike, this.session, restoredBattleState));
  }

  getSharedWindows() {
      return this.hudManager.getSharedWindows();
  }

  /**
   * Transitions to the shop scene.
   * @method startShop
   * @param {string} [shopId] - The ID of the specific shop to load.
   */
  startShop(shopId) {
      this.sceneManager.push(new Scene_Shop(this.dataManager, this.sceneManager, this.windowManager, this.party, this.windowLayer, shopId));
  }

  /**
   * Starts the map scene by initiating a new run.
   * @method start
   */
  start() {
    if (this.session?.exploration) {
        this.logMessage("Resumed game.");
        this.updateAll();
        this.checkMusic();
        this._resumeSuspendedState();
    } else {
        this.startNewRun();
    }
  }

  _resumeSuspendedState() {
    if (this.session?.battle && !this.session.battle.result) {
        this.startBattle(this.session.battle.tileX, this.session.battle.tileY, null, this.session.battle.isSneakAttack, this.session.battle.isPlayerFirstStrike, this.session.battle);
    } else if (this.session?.interpreter?.dialogue) {
        this.interpreter.resumeDialogue(this.session.interpreter.dialogue);
    }
  }

  /**
   * Resets game state and starts a fresh dungeon run.
   * @method startNewRun
   */
  startNewRun() {
    if (this.sceneManager.currentScene() !== this) return;
    if (this.inputLocked || this.windowManager.stack.length) return;
    this.bindSession(createRun(this.dataManager, latestKeeper(chronicleStorage.read())));
    this.currentInteractionEvent = null;
    this.revealView = null;
    const f = this.map.floors[this.map.floorIndex];

    this.hud.clearLog();
    this.logMessage(this.dataManager.terms.log.new_run);
    this.logMessage(this.dataManager.terms.log.floor_intro + f.intro);
    this.setStatus(
      this.dataManager.terms.status.exploring_floor + (this.map.floorIndex + 1)
    );
    AudioAdapter.play('UI_SELECT');
    this.updateAll();
    this.checkMusic();
  }

  confirmNewGame() {
    this.promptNewRun("Start a new game? This will reset your current run.", "Confirm New Game");
  }

  confirmNewRun() {
    this.promptNewRun("Start a new run? Current progress will be reset.", "Confirm New Run");
  }

  promptNewRun(message, title = "Confirm New Run") {
    this.hud.closeMenus();
    this.showConfirm(message, title, () => this.startNewRun());
  }

  showConfirm(message, title, onConfirm) {
    if (this.sceneManager.currentScene() !== this) return;
    this.hudManager.confirmWindow.titleEl.textContent = title;
    this.hudManager.confirmWindow.messageEl.textContent = message;
    this.windowManager.push(this.hudManager.confirmWindow);

    this.hudManager.confirmWindow.btnOk.onclick = () => {
        this.windowManager.close(this.hudManager.confirmWindow);
        onConfirm();
    };
    this.hudManager.confirmWindow.btnCancel.onclick = () => {
        this.windowManager.close(this.hudManager.confirmWindow);
    };
  }

  resumeMusic() {
      this.checkMusic();
  }

  checkMusic() {
      const f = this.map.floors[this.map.floorIndex];
      if (f && f.music) {
          AudioAdapter.playMusic(f.music);
      }
  }

  /**
   * Sets up global event listeners for the map scene.
   * @method addEventListeners
   */
  addEventListeners() {
    this.hud.menuNewGame?.addEventListener("click", () => this.confirmNewGame());
    this.hud.menuNewRun?.addEventListener("click", () => this.confirmNewRun());
    this.hud.menuSaveGame?.addEventListener("click", () => this.saveGameLocal());
    this.hud.menuLoadGame?.addEventListener("click", () => this.loadGameLocal());
    this.hud.menuSaveSlots?.addEventListener("click", () => this.openSaveSlots());
    this.hud.menuSaveFile?.addEventListener("click", () => this.saveGameFile());
    this.hud.menuLoadFile?.addEventListener("click", () => this.loadGameFile());
    this.hud.menuGameInfo?.addEventListener("click", () => this.openInfo("game"));
    this.hud.menuAbout?.addEventListener("click", () => this.openInfo("about"));

    this.hud.menuRevealAll?.addEventListener("click", this.revealAllFloors.bind(this));
    this.hud.menuTeleport?.addEventListener("click", this.openTeleportPopup.bind(this));
    this.hud.menuRunInfo?.addEventListener("click", () => this.openInfo("run"));

    this.hud.menuChronicle?.addEventListener("click", () => this.openChronicle());

    this.hud.menuInventory?.addEventListener("click", this.openInventory.bind(this));
    this.hud.menuFormation?.addEventListener("click", this.openFormation.bind(this));
    this.hud.menuQuests?.addEventListener("click", () => this.openQuests());

    this.hud.menuSettingsGeneral?.addEventListener("click", this.openSettings.bind(this));
    this.hud.menuSettingsAudio?.addEventListener("click", this.openAudioSettings.bind(this));
    this.hud.menuHelpGeneral?.addEventListener("click", this.openHelp.bind(this));
  }

  /**
   * Handles keyboard input for player movement.
   * @method onKeyDown
   * @param {KeyboardEvent} e - The keyboard event.
   */
  onKeyDown(e) {
    if (e.key === 'Escape' && this.windowManager.stack.length === 0) {
      this.hud.closeMenus();
    }
    if (this.inputLocked || this.revealView) return;
    if (this.handleMenuShortcut(e)) return;
    this.inputController.onKeyDown(e);
  }

  handleMenuShortcut(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return false;
    if (this.windowManager.stack.length > 0) return false;
    const key = e.key.toLowerCase();
    if (key === 'i') {
        e.preventDefault();
        this.openInventory();
        return true;
    }
    if (key === 'f') {
        e.preventDefault();
        this.openFormation();
        return true;
    }
    if (key === 'q') {
        e.preventDefault();
        this.openQuests();
        return true;
    }
    return false;
  }

  /**
   * Attempts to move the player by the given delta.
   * @method movePlayer
   * @param {number} dx - X delta.
   * @param {number} dy - Y delta.
   */
  movePlayer(dx, dy) {
    this.interactAt(this.map.playerX + dx, this.map.playerY + dy);
  }

  handleExplorationResult(result) {
    if (result.type === 'BLOCKED') {
      if (result.reason === 'wall' || result.reason === 'distance') {
        const terms = this.dataManager.terms;
        this.setStatus(result.reason === 'wall' ? terms.log.wall_blocks : terms.status.only_adjacent_tiles);
        AudioAdapter.play('UI_ERROR');
      }
      return;
    }
    if (result.type === 'INTERACT') {
      this.currentInteractionEvent = result.event;
      this.executeEvent(result.event);
      return;
    }
    if (result.type === 'STEP') {
      for (const message of result.messages) this.logMessage(message.msg);
      this.reportDeaths(result.deaths);
      if (this.runActive) {
        this.logMessage("[Step] Your footsteps echo softly.", 'low');
        this.setStatus("You move.");
        AudioAdapter.play('UI_SELECT');
      }
      if (result.reveal) {
        this.logMessage("Map fully explored! The entire floor is revealed.");
        AudioAdapter.play('ITEM_GET');
        this.animateMapReveal(result.reveal);
      }
      this.updateAll();
    }
    if (result.event?.scripts?.onEnter) {
      this.currentInteractionEvent = result.event;
      this.interpreter.executeSequence(result.event.scripts.onEnter, result.event);
    }
  }

  /**
   * Returns a promise that resolves after the given milliseconds.
   * @method delay
   * @param {number} ms
   * @returns {Promise}
   */
  delay(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Appends a message to the event log.
   * @method logMessage
   * @param {string} msg - The message to log.
   */
  logMessage(msg, priority = 'normal') {
    this.hud.logMessage(msg, priority);

    if (this.windowManager.stack.includes(this.hudManager.eventWindow)) {
        this.hudManager.eventWindow.appendLog(msg);
    }
  }

  /**
   * Updates the status bar message.
   * @method setStatus
   * @param {string} msg - The status message.
   */
  setStatus(msg) {
    this.hud.setStatus(msg);
  }

  /**
   * Checks for party members with 0 HP and handles permadeath or rebirth traits.
   * @method checkPermadeath
   * @param {string|null} [cause] - What to blame if the Commander is among them.
   */
  checkPermadeath(cause = null) {
    const events = this.party.checkDeaths();
    if (events.length) {
      this.reportDeaths(events, cause);
      this.updateAll();
    }
  }

  reportDeaths(events, cause = null) {
    RunSystem.recordDeaths(this.session, events);
    events.forEach(e => {
        if (e.type === 'GAME_OVER') {
             this.logMessage("The Commander falls... Game Over.");
             AudioAdapter.play('GAME_OVER');
        } else if (e.type === 'REBIRTH') {
             this.logMessage(`[Passive] ${e.member.name}'s Rebirth activates!`);
             this.logMessage(`${e.member.name} returned at Lv${e.member.level}.`);
        } else if (e.type === 'DEATH') {
             this.logMessage(`[Death] ${e.member.name} has fallen and is lost forever.`);
        }
    });
    if (events.some(e => e.type === 'GAME_OVER')) this.finishRun('defeat', cause);
  }

  /**
   * Closes the run, writes it into the chronicle and shows its epilogue.
   * @param {'victory'|'defeat'} outcome
   * @param {string|null} [cause]
   */
  finishRun(outcome, cause = null) {
    const entry = RunSystem.finish(this.session, outcome, cause);
    if (!entry) return;
    const past = chronicleStorage.read().filter(other => other.id !== entry.id);
    try {
      chronicleStorage.write(addToChronicle(past, entry));
    } catch (error) {
      this.reportSaveError(error, "Failed to write the chronicle.");
    }
    this.updateAll();
    this.setStatus("Run over.");

    const view = selectEpilogue(entry, past, this.dataManager.endings);
    AudioAdapter.playMusic(view.music);
    this.hudManager.epilogueWindow.setup(view, {
      onNewRun: () => {
        this.windowManager.close(this.hudManager.epilogueWindow);
        this.startNewRun();
      },
      onChronicle: () => this.openChronicle()
    });
    this.windowManager.push(this.hudManager.epilogueWindow);
  }

  openChronicle() {
    if (this.sceneManager.currentScene() !== this) return;
    this.hudManager.chronicleWindow.setup(selectChronicle(chronicleStorage.read()));
    this.windowManager.push(this.hudManager.chronicleWindow);
  }

  /**
   * Triggers a full update of all UI components.
   * @method updateAll
   */
  updateAll() {
    this.updateGrid();
    this.updateCardHeader();
    this.updateCardList();
    this.updateParty();
    this.hud.updateStatus({
        gold: this.party.gold,
        items: this.party.inventory.length,
        runActive: this.runActive
    });
    this.hud.setMode("Exploration");
  }

  /**
   * Re-renders the map grid based on current state (fog, player pos, etc).
   * @method updateGrid
   */
  updateGrid() {
    const gridData = selectMapGrid(this.map.state, this.party, this.revealView);
    this.hud.renderGrid(gridData, (x, y) => this.interactAt(x, y));
  }

  /**
   * Updates the floor title and depth labels.
   * @method updateCardHeader
   */
  updateCardHeader() {
    const floor = this.map.floors[this.map.floorIndex];
    this.hud.updateCardHeader(floor, this.map.floorIndex, this.map.floors.length);
    if (this.hudManager.cardListWindow) {
        this.hudManager.cardListWindow.updateCardHeader(floor, this.map.floorIndex, this.map.floors.length);
    }
  }

  /**
   * Updates the side list of floor cards.
   * @method updateCardList
   */
  updateCardList() {
    const onSelect = (idx) => {
        this.map.floorIndex = idx;
        const floor = this.map.floors[this.map.floorIndex];
        this.map.playerX = floor.startX;
        this.map.playerY = floor.startY;
        this.map.revealAroundPlayer();
        this.logMessage(`[Navigate] You flip to card ${idx + 1} (${floor.title}).`);
        AudioAdapter.play('STAIRS');
        this.updateAll();
        this.checkMusic();
        if (this.hudManager.cardListWindow) {
            this.windowManager.close(this.hudManager.cardListWindow);
        }
    };

    this.hud.updateCardList(
        this.map.floors,
        this.map.floorIndex,
        this.map.maxReachedFloorIndex,
        onSelect
    );

    if (this.hudManager.cardListWindow) {
        this.hudManager.cardListWindow.updateCardList(
            this.map.floors,
            this.map.floorIndex,
            this.map.maxReachedFloorIndex,
            onSelect
        );
    }
  }

  /**
   * Gets the current game context for evolution checks.
   * @returns {Object} { inventory, floorDepth, gold }
   */
  getContext() {
    return {
        inventory: this.party.inventory,
        floorDepth: this.map.floors[this.map.floorIndex] ? this.map.floors[this.map.floorIndex].depth : 1,
        gold: this.party.gold
    };
  }

  /**
   * Updates the party status panel.
   * @method updateParty
   */
  updateParty() {
    const partyView = selectPartyHUD(this.party, this.getContext());
    this.hud.updateParty(partyView, (member, index) => this.openInspect(member, index));
  }

  /**
   * Handles interaction when clicking on a map tile.
   * Manages movement, collisions, and triggering events (battles, shops, etc).
   * @param {number} x
   * @param {number} y
   */
  interactAt(x, y) {
    if (!this.runActive) {
      this.setStatus("The run has ended. Start a new run.");
      return;
    }
    if (this.sceneManager.currentScene() !== this) return;

    if (this.inputLocked || this.revealView || this.windowManager.stack.length) return;
    const result = this.map.handleTileInteraction(x, y);
    this.handleExplorationResult(result);
  }

  /**
   * Executes a map event.
   * @method executeEvent
   * @param {Object} event - The plain floor event record to execute.
   */
  executeEvent(event) {
      if (event.scripts && event.scripts.onInteract) {
          // GENERIC INTERACT TRIGGER
          this.interpreter.executeSequence(event.scripts.onInteract, event);
      }
  }

  revealAllFloors() {
    if (this.sceneManager.currentScene() !== this) return;
    const floor = this.map.floors[this.map.floorIndex];
    const visited = floor.visited.map(row => row.slice());
    for (const f of this.map.floors) {
      f.fullyRevealed = true;
      for (const row of f.visited) row.fill(true);
    }
    this.animateMapReveal(visited);
    this.setStatus("All tiles revealed.");
    this.logMessage("[Debug] You peek behind the fog.");
    AudioAdapter.play('ITEM_GET');
  }

  async animateMapReveal(visited) {
    if (!SettingsAdapter.windowAnimations) {
      this.updateGrid();
      return;
    }
    const floor = this.map.floors[this.map.floorIndex];
    const view = { floor, visited, x: this.map.playerX, y: this.map.playerY, radius: 0 };
    this.revealView = view;
    const maxRadius = Math.ceil(Math.hypot(this.map.MAX_W, this.map.MAX_H));
    for (; view.radius <= maxRadius; view.radius++) {
      if (this.revealView !== view || this.sceneManager.currentScene() !== this ||
          this.map.floors[this.map.floorIndex] !== floor) break;
      this.updateGrid();
      await this.delay(50);
    }
    if (this.revealView === view) {
      this.revealView = null;
      if (this.sceneManager.currentScene() === this) this.updateGrid();
    }
  }

  gainXp(member, amount, silent = false) {
    const result = ProgressionSystem.gainXp(member, amount);
    if (result.leveledUp && !silent) {
      this.logMessage(
        `[Level] ${member.name} grows to Lv${result.newLevel}! HP +${result.hpGain}.`
      );
      AudioAdapter.play('LEVEL_UP');
      this.updateParty();
    }
  }

  getFleeChance() {
    return BattleSystem.getFleeChance(this.party);
  }

  partyRow(index) {
    return index <= 1 ? "Front" : "Back";
  }

  openFormation() {
    if (this.sceneManager.currentScene() !== this) return;
    this.windowManager.push(this.hudManager.formationWindow);

    const handleSwap = (idx1, idx2) => {
        if (this.party.reorderMembers(idx1, idx2)) {
             AudioAdapter.play('UI_SELECT');
             const newView = selectPartyHUD(this.party, this.getContext());
             this.hudManager.formationWindow.refresh(newView, () => {}, handleSwap);
             this.updateParty();
             this.logMessage("[Formation] Party order changed.");
             return true;
        }
        return false;
    };

    const partyView = selectPartyHUD(this.party, this.getContext());
    this.hudManager.formationWindow.refresh(
        partyView,
        () => {},
        handleSwap
    );
  }

  closeFormation() {
    this.windowManager.close(this.hudManager.formationWindow);
  }

  openInventory() {
    if (this.sceneManager.currentScene() !== this) return;
    this.windowManager.push(this.hudManager.inventoryWindow);
    const items = selectInventory(this.party);
    this.hudManager.inventoryWindow.setup(
        items,
        (item, action) => this.onInventoryAction(item, action),
        (item) => this.confirmDiscard(item)
    );
  }

  closeInventory() {
    this.windowManager.close(this.hudManager.inventoryWindow);
  }

  openTeleportPopup() {
    if (this.sceneManager.currentScene() !== this) return;
    this.hud.closeMenus();
    this.updateCardHeader();
    this.updateCardList();
    if (this.hudManager.cardListWindow) {
        this.windowManager.push(this.hudManager.cardListWindow);
    }
  }

  openQuests() {
    this.hud.closeMenus();
    if (this.sceneManager.currentScene() !== this) return;

    const questView = selectQuestLog(this.session.quests, this.dataManager);
    this.hudManager.questLogWindow.setup(questView);
    this.windowManager.push(this.hudManager.questLogWindow);
  }

  openHelp() {
    if (this.sceneManager.currentScene() !== this) return;
    this.windowManager.push(this.hudManager.helpWindow);
  }

  openInfo(mode = "game") {
    if (this.sceneManager.currentScene() !== this) return;
    this.hudManager.infoWindow.setInfo(mode, mode === "run" ? selectRunInfo(this.session) : undefined);
    this.windowManager.push(this.hudManager.infoWindow);
  }

  openSettings() {
    if (this.sceneManager.currentScene() !== this) return;

    const themes = ThemeManager.getThemes().map(t => ({
        label: t.name,
        value: t.id
    }));

    const options = [
        {
            label: "Theme",
            type: "select",
            value: ThemeManager.getCurrentThemeId(),
            options: themes,
            onChange: (val) => {
                ThemeManager.applyTheme(val);
                AudioAdapter.play('UI_SELECT');
            }
        },
        {
            label: "Audio Settings",
            type: "action",
            action: () => this.openAudioSettings()
        },
        {
            label: "Audio Player",
            type: "action",
            action: () => {
                this.windowManager.push(this.hudManager.audioPlayerWindow);
                AudioAdapter.play('UI_SELECT');
            }
        },
        {
            label: "Auto Battle",
            type: "toggle",
            value: SettingsAdapter.autoBattle,
            onChange: (_val) => {
                SettingsAdapter.toggleAutoBattle();
                AudioAdapter.play('UI_SELECT');
            }
        },
        {
            label: "Window Animations",
            type: "toggle",
            value: SettingsAdapter.windowAnimations,
            onChange: (val) => {
                SettingsAdapter.setWindowAnimations(val);
                AudioAdapter.play('UI_SELECT');
            }
        }
    ];

    this.hudManager.optionsWindow.setup(options);
    this.windowManager.push(this.hudManager.optionsWindow);
  }

  openAudioSettings() {
      if (this.sceneManager.currentScene() !== this) return;
      const options = [
          {
              label: "Master",
              type: "slider",
              value: SettingsAdapter.masterVolume,
              onChange: (val) => {
                  if (typeof SettingsAdapter.setMasterVolume === 'function') {
                      SettingsAdapter.setMasterVolume(val);
                  }
                  AudioAdapter.updateVolumes();
              }
          },
          {
              label: "Music",
              type: "slider",
              value: SettingsAdapter.musicVolume,
              onChange: (val) => {
                  if (typeof SettingsAdapter.setMusicVolume === 'function') {
                      SettingsAdapter.setMusicVolume(val);
                  }
                  AudioAdapter.updateVolumes();
              }
          },
          {
              label: "SFX",
              type: "slider",
              value: SettingsAdapter.sfxVolume,
              onChange: (val) => {
                  if (typeof SettingsAdapter.setSfxVolume === 'function') {
                      SettingsAdapter.setSfxVolume(val);
                  }
                  AudioAdapter.updateVolumes();
              }
          }
      ];
      this.hudManager.audioWindow.setup(options);
      this.windowManager.push(this.hudManager.audioWindow);
  }

  saveGameLocal() {
    this.saveCheckpoint(false, 1);
  }

  saveGameFile() {
    this.saveCheckpoint(true);
  }

  saveCheckpoint(asFile, slotIndex = 1) {
    const activeScene = this.sceneManager.currentScene();
    const canSaveHere = activeScene === this || (activeScene instanceof Scene_Battle && !activeScene.battleBusy);
    if (this.inputLocked || !canSaveHere) {
      this.setStatus("Finish the current event before saving.");
      return false;
    }
    try {
      const text = JSON.stringify(SessionSerializer.toJSON(this.session), null, asFile ? 2 : undefined);
      if (asFile) runStorage.download(text);
      else runStorage.writeSlot(slotIndex, text);
      this.logMessage(
        asFile
          ? "[System] Save file generated."
          : (slotIndex === 1 ? "[System] Game saved successfully." : `[System] Game saved to Slot ${slotIndex}.`)
      );
      AudioAdapter.play('UI_SELECT');
      return true;
    } catch (error) {
      this.reportSaveError(error, "Failed to save game.");
      return false;
    }
  }

  openSaveSlots() {
    this.hud.closeMenus();
    const activeScene = this.sceneManager.currentScene();
    const canSave = !this.inputLocked && (activeScene === this || (activeScene instanceof Scene_Battle && !activeScene.battleBusy));
    const refresh = () => {
      this.hudManager.saveSlotsWindow.setup(
        { slots: runStorage.listSlots(), canSave },
        {
          onSave: (slot) => {
            if (this.saveCheckpoint(false, slot)) refresh();
          },
          onLoad: (slot) => {
            const raw = runStorage.readSlot(slot);
            if (!raw) return;
            this.windowManager.close(this.hudManager.saveSlotsWindow);
            this.confirmLoad(`Load Slot ${slot}`, () => raw);
          },
          onDelete: (slot) => {
            this.showConfirm(`Delete saved game in Slot ${slot}?`, `Delete Slot ${slot}`, () => {
              runStorage.clearSlot(slot);
              this.logMessage(`[System] Cleared Save Slot ${slot}.`);
              AudioAdapter.play('UI_CANCEL');
              refresh();
            });
          }
        }
      );
    };
    refresh();
    this.windowManager.push(this.hudManager.saveSlotsWindow);
  }

  loadGameLocal() {
    try {
      const text = runStorage.read();
      if (!text) {
        this.logMessage("[System] No saved game found.", 'low');
        AudioAdapter.play('UI_ERROR');
        return;
      }
      this.confirmLoad("Load Game", () => text);
    } catch (error) {
      this.reportSaveError(error, "Failed to load game.");
    }
  }

  loadGameFile() {
    this.confirmLoad("Load Game File", async () => {
      const file = await runStorage.chooseFile();
      return file ? file.text() : null;
    });
  }

  confirmLoad(title, readText) {
    if (this.inputLocked || this.windowManager.stack.length) return;
    this.hud.closeMenus();
    const original = this.session;
    this.showConfirm("Overwrite current game? Unsaved progress will be lost.", title, async () => {
      try {
        const text = await readText();
        if (text === null || this.session !== original || this.sceneManager.currentScene() !== this) return;
        if (this.inputLocked || this.windowManager.stack.length) return;
        this.restoreCheckpoint(text);
        AudioAdapter.play('UI_SELECT');
      } catch (error) {
        this.reportSaveError(error, "Failed to load game.");
      }
    });
  }

  restoreCheckpoint(text) {
    const session = SessionSerializer.readCheckpoint(text, this.dataManager);
    const previous = this.session;
    this.bindSession(session);
    try {
      this.updateAll();
    } catch (error) {
      this.bindSession(previous);
      this.updateAll();
      throw error;
    }
    this.currentInteractionEvent = null;
    this.revealView = null;
    this.hud.clearLog();
    this.logMessage("Resumed game.");
    this.setStatus(this.runActive ? "Exploration" : "Run over.");
    this.checkMusic();
    this._resumeSuspendedState();
  }

  reportSaveError(error, message) {
    console.error(error);
    this.logMessage(`[System] ${message}`, 'low');
    AudioAdapter.play('UI_ERROR');
  }

  onInventoryAction(item, action) {
      if (action === 'use') {
          if (item.type === 'equipment') return;

          const recruitEffect = item.effects && item.effects.find(e => e.type === 'recruit_egg');
          if (recruitEffect) {
              const recruitId = recruitEffect.value;
              this.windowManager.close(this.hudManager.inventoryWindow);
              this.interpreter.openRecruitEvent({
                  forcedId: recruitId,
                  cost: 0,
                  onRecruit: () => this.discardItem(item)
              });
              return;
          }

          this.hudManager.partySelectWindow.setup(this.party, `Use ${item.name} on:`, (target) => {
              this.windowManager.close(this.hudManager.partySelectWindow);
              this.hudManager.confirmEffectWindow.setupUse(target, item, () => {
                  this.windowManager.close(this.hudManager.confirmEffectWindow);
                  this.useItem(item, target);
              });
              this.windowManager.push(this.hudManager.confirmEffectWindow);
          }, this.getContext());
          this.windowManager.push(this.hudManager.partySelectWindow);
      } else if (action === 'equip') {
          this.hudManager.partySelectWindow.setup(this.party, `Equip ${item.name} on:`, (target) => {
              this.windowManager.close(this.hudManager.partySelectWindow);
              this.checkEquip(target, item);
          }, this.getContext());
          this.windowManager.push(this.hudManager.partySelectWindow);
      }
  }

  checkEquip(target, item) {
      const oldItem = target.equipmentItem;
      let swapMsg = null;
      if (item && item.equippedMember && item.equippedMember !== target) {
          swapMsg = `Swapping with ${item.equippedMember.name}.`;
      } else if (!item) {
          swapMsg = "Unequipping.";
      }
      this.hudManager.confirmEffectWindow.setupEquip(target, item, oldItem, "Held Item", () => {
          this.windowManager.close(this.hudManager.confirmEffectWindow);
          this.windowManager.close(this.hudManager.inventoryWindow);
          this.equipItem(target, item);
      }, swapMsg);
      this.windowManager.push(this.hudManager.confirmEffectWindow);
  }

  useItem(item, target) {
      const events = useConsumableItem({
          party: this.party,
          subject: this.party,
          item,
          target,
          rng: this.session?.rng
      });

      if (events.length > 0) {
          events.forEach(e => {
              this._playEventAudio(e);
              if (e.msg) this.logMessage(e.msg);
              if (e.type === 'xp' && e.result && e.result.leveledUp) {
                 this.logMessage(`[Level] ${target.name} grows to Lv${e.result.newLevel}! HP +${e.result.hpGain}.`);
                 AudioAdapter.play('LEVEL_UP');
              }
          });
          this.updateParty();
          if (this.windowManager.stack.includes(this.hudManager.inventoryWindow)) {
               this.hudManager.inventoryWindow.updateItems(selectInventory(this.party));
          }
          this.updateAll();
      } else {
          this.logMessage("No effect.");
      }
  }

  _playEventAudio(event) {
      switch (event.type) {
          case 'damage':
          case 'hp_drain':
              AudioAdapter.play('DAMAGE');
              break;
          case 'heal':
          case 'mp_heal':
          case 'state_remove':
              AudioAdapter.play('HEAL');
              break;
          default:
              break;
      }
  }

  confirmDiscard(item) {
      this.hudManager.confirmWindow.titleEl.textContent = "Discard Item";
      this.hudManager.confirmWindow.messageEl.textContent = `Are you sure you want to discard ${item.name}?`;
      this.windowManager.push(this.hudManager.confirmWindow);

      this.hudManager.confirmWindow.btnOk.onclick = () => {
          this.windowManager.close(this.hudManager.confirmWindow);
          this.discardItem(item);
      };
      this.hudManager.confirmWindow.btnCancel.onclick = () => {
          this.windowManager.close(this.hudManager.confirmWindow);
      };
  }

  discardItem(item) {
      const index = this.party.inventory.indexOf(item);
      if (index > -1) {
          this.party.inventory.splice(index, 1);
          if (this.windowManager.stack.includes(this.hudManager.inventoryWindow)) {
              this.hudManager.inventoryWindow.updateItems(selectInventory(this.party));
          }
          this.updateAll();
          this.logMessage(`[Inventory] Discarded ${item.name}.`);
          AudioAdapter.play('UI_CANCEL');
      }
  }

  openInspect(member, index) {
    if (this.sceneManager.currentScene() !== this) return;
    const detailsView = selectBattlerDetails(member, this.getContext(), this.dataManager);
    this.hudManager.inspectWindow.setup(detailsView, {
        onEquip: () => this.openEquipmentScreen(member),
        onSacrifice: (val) => {
             this.hudManager.confirmWindow.titleEl.textContent = "Sacrifice Unit";
             this.hudManager.confirmWindow.messageEl.textContent = `Sacrifice ${member.name} for ${val} Gold? This cannot be undone.`;
             this.windowManager.push(this.hudManager.confirmWindow);
             this.hudManager.confirmWindow.btnOk.onclick = () => {
                 this.windowManager.close(this.hudManager.confirmWindow);
                 this.sacrificeMember(member, val);
             };
             this.hudManager.confirmWindow.btnCancel.onclick = () => {
                 this.windowManager.close(this.hudManager.confirmWindow);
             };
        },
        onEvolve: (evoData) => this.openEvolution(member, evoData)
    });

    if (member.role === 'Summoner') {
        this.hudManager.inspectWindow.btnSacrifice.style.display = "none";
    } else {
        this.hudManager.inspectWindow.btnSacrifice.style.display = "block";
    }

    this.windowManager.push(this.hudManager.inspectWindow);
    this.setStatus(`Inspecting ${member.name}`);
    if (member.role === 'Summoner') {
        this.logMessage(`[Inspect] ${member.name} – Lv${member.level}, HP ${member.hp}/${member.maxHp}, MP ${member.mp}/${member.maxMp}.`);
    } else {
        this.logMessage(`[Inspect] ${member.name} – Lv${member.level}, ${this.partyRow(index)}, HP ${member.hp}/${member.maxHp}.`);
    }

    this.hudManager.inspectWindow.onUserClose = () => this.closeInspect();
  }

  sacrificeMember(member, value) {
      const result = ProgressionSystem.sacrifice(this.party, member, value);
      if (result.ok) {
          RunSystem.recordSacrifice(this.session);
          this.logMessage(`[Sacrifice] ${result.name} was sacrificed for ${result.value}G.`);
          AudioAdapter.play('GAME_OVER');
          this.closeInspect();
          this.updateAll();
      }
  }

  closeInspect() {
    this.hudManager.inspectWindow.btnSacrifice.style.display = "none";
    this.windowManager.close(this.hudManager.inspectWindow);
    this.setStatus("Exploration");
  }

  openEquipmentScreen(member) {
    const inventoryItems = this.party.inventory.filter(i => i.type === "equipment");
    const otherMemberItems = this.party.members
      .filter((m) => m !== member && m.equipmentItem)
      .map((m) => ({
        ...m.equipmentItem,
        equippedBy: m.name,
        equippedMember: m,
      }));
    const allItems = [...inventoryItems, ...otherMemberItems];

    this.hudManager.equipItemSelectWindow.setup(allItems, member.equipmentItem, "Equipment", (item) => {
        this.windowManager.close(this.hudManager.equipItemSelectWindow);
        this.checkEquip(member, item);
    });
    this.windowManager.push(this.hudManager.equipItemSelectWindow);
  }

  openEvolution(member, evolutionData) {
      this.closeInspect();
      const nextId = evolutionData.evolvesTo;
      const nextData = this.dataManager.actors.find(a => a.id === nextId);
      if (!nextData) return;

      const nextBattler = Game_Battler.create(nextData, member.level);
      nextBattler.equipmentItem = member.equipmentItem;

      const currentView = selectBattlerDetails(member, this.getContext(), this.dataManager);
      const nextView = selectBattlerDetails(nextBattler, this.getContext(), this.dataManager);

      this.hudManager.evolutionWindow.setup(currentView, nextView);

      this.hudManager.evolutionWindow.btnConfirm.onclick = () => {
          this.confirmEvolution(member, nextBattler, evolutionData);
      };

      this.windowManager.push(this.hudManager.evolutionWindow);
  }

  confirmEvolution(member, nextBattler, evolutionData) {
      let msg = `Evolve ${member.name} into ${nextBattler.name}?`;
      if (evolutionData.item) {
          const item = this.dataManager.items.find(i => i.id === evolutionData.item);
          if (item) {
              msg += `\nConsumes ${item.name}.`;
          }
      }
      if (evolutionData.gold) {
          msg += `\nCosts ${evolutionData.gold} Gold.`;
      }

      this.hudManager.confirmWindow.titleEl.textContent = "Confirm Evolution";
      this.hudManager.confirmWindow.messageEl.innerText = msg;

      this.windowManager.push(this.hudManager.confirmWindow);

      this.hudManager.confirmWindow.btnOk.onclick = () => {
          this.windowManager.close(this.hudManager.confirmWindow);
          this.executeEvolution(member, nextBattler, evolutionData);
      };
      this.hudManager.confirmWindow.btnCancel.onclick = () => {
          this.windowManager.close(this.hudManager.confirmWindow);
      };
  }

  executeEvolution(member, nextBattler, evolutionData) {
      const result = ProgressionSystem.evolve(this.party, member, nextBattler, evolutionData);
      if (result.ok) {
          this.logMessage(`[Evolution] ${result.previousName} evolved into ${result.evolved.name}!`);
          AudioAdapter.play('LEVEL_UP');

          this.windowManager.close(this.hudManager.evolutionWindow);
          this.updateAll();
      }
  }

  equipItem(member, item) {
      const result = this.party.equipItem(member, item);
      this.logMessage(`[Equip] ${result.msg}`);
      AudioAdapter.play('EQUIP');
      this.openInspect(member, this.party.slots.indexOf(member));
      this.updateAll();
  }
}
