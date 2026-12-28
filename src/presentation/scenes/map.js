import { Scene_Base } from "./base.js";
import { Scene_Battle } from "./battle.js";
import { Scene_Shop } from "./shop.js";
import { createRun } from "../../engine/session/new_run.js";
import { InterpreterAdapter } from "../../adapters/interpreter_adapter.js";
import { HUDManager } from "../managers/hud_manager.js";
import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { SettingsAdapter } from "../../adapters/settings_adapter.js";
import { InputAdapter } from "../../adapters/input_adapter.js";
import { Window_Desktop } from "../windows/index.js";
import { ProgressionSystem } from "../../engine/systems/progression.js";
import { BattleSystem } from "../../engine/systems/battle.js";
import { ExplorationAdapter } from "../../adapters/exploration_adapter.js";
import { selectPartyHUD } from "../selectors/party.js";
import { selectMapGrid } from "../selectors/exploration.js";
import { selectEpilogue, selectChronicle } from "../selectors/chronicle.js";
import { RunSystem } from "../../engine/systems/run.js";
import { addToChronicle, latestKeeper } from "../../engine/rules/chronicle.js";
import { chronicleStorage } from "../../infrastructure/chronicle_storage.js";
import { bestiaryStorage } from "../../infrastructure/bestiary_storage.js";
import { rng } from "../../core/rng.js";
import { CheckpointController } from "../controllers/checkpoint_controller.js";
import { PartyMenuController } from "../controllers/party_menu_controller.js";
import { SettingsController } from "../controllers/settings_controller.js";

/**
 * @class Scene_Map
 * @description Main exploration scene. Delegates checkpoint persistence, party menus,
 * and auxiliary dialogs to focused controllers under `src/presentation/controllers/`.
 * @extends Scene_Base
 */
export class Scene_Map extends Scene_Base {
  constructor(dataManager, sceneManager, windowManager, session) {
    super(dataManager, windowManager);
    this.sceneManager = sceneManager;
    if (session) this.bindSession(session);
    this.interpreter = new InterpreterAdapter(this);
    this.checkpoints = new CheckpointController(this);
    this.partyMenus = new PartyMenuController(this);
    this.settingsMenus = new SettingsController(this);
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
  get windowLayer() { return this.hudManager.windowLayer; }
  get eventWindow() { return this.hudManager.eventWindow; }

  startBattle(x, y, encounterData = null, isSneakAttack = false, isPlayerFirstStrike = false, restoredBattleState = null) {
    this.setStatus("Enemy encountered!");
    if (!restoredBattleState) this.logMessage("[Battle] Shapes uncoil from the dark.");
    this.sceneManager.push(new Scene_Battle(this.dataManager, this.sceneManager, this.windowManager, this.party, null, this.windowLayer, this.map, x, y, this.getSharedWindows(), encounterData, isSneakAttack, isPlayerFirstStrike, this.session, restoredBattleState));
  }

  getSharedWindows() {
    return this.hudManager.getSharedWindows();
  }

  startShop(shopId) {
    this.sceneManager.push(new Scene_Shop(this.dataManager, this.sceneManager, this.windowManager, this.party, this.windowLayer, shopId));
  }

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

  startNewRun() {
    if (this.sceneManager.currentScene() !== this) return;
    if (this.inputLocked || this.windowManager.stack.length) return;
    this.bindSession(createRun(this.dataManager, latestKeeper(chronicleStorage.read())));
    this.currentInteractionEvent = null;
    this.revealView = null;
    for (const member of this.party.members || []) {
      if (member && member.role !== 'Summoner') {
        const id = member.actorData?.id || member.id;
        if (id) bestiaryStorage.recordRecruit(id);
      }
    }
    const f = this.map.floors[this.map.floorIndex];

    this.hud.clearLog();
    this.logMessage(this.dataManager.terms.log.new_run);
    this.logMessage(this.dataManager.terms.log.floor_intro + f.intro);
    this.setStatus(this.dataManager.terms.status.exploring_floor + (this.map.floorIndex + 1));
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

  resumeMusic() { this.checkMusic(); }

  checkMusic() {
    const f = this.map.floors[this.map.floorIndex];
    if (f && f.music) AudioAdapter.playMusic(f.music);
  }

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
    this.hud.menuBestiary?.addEventListener("click", () => this.openBestiary());
    this.hud.menuInventory?.addEventListener("click", this.openInventory.bind(this));
    this.hud.menuFormation?.addEventListener("click", this.openFormation.bind(this));
    this.hud.menuQuests?.addEventListener("click", () => this.openQuests());
    this.hud.menuSettingsGeneral?.addEventListener("click", this.openSettings.bind(this));
    this.hud.menuSettingsAudio?.addEventListener("click", this.openAudioSettings.bind(this));
    this.hud.menuHelpGeneral?.addEventListener("click", this.openHelp.bind(this));
    this.hud.statusFloorBtn?.addEventListener("click", () => this.openTeleportPopup());
    this.hud.statusItemsBtn?.addEventListener("click", () => this.openInventory());
    this.hud.statusQuestsBtn?.addEventListener("click", () => this.openQuests());
  }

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
    if (key === 'i') { e.preventDefault(); this.openInventory(); return true; }
    if (key === 'f') { e.preventDefault(); this.openFormation(); return true; }
    if (key === 'q') { e.preventDefault(); this.openQuests(); return true; }
    return false;
  }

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

  delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

  logMessage(msg, priority = 'normal') {
    this.hud.logMessage(msg, priority);
    if (this.windowManager.stack.includes(this.hudManager.eventWindow)) {
      this.hudManager.eventWindow.appendLog(msg);
    }
  }

  setStatus(msg) { this.hud.setStatus(msg); }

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

  updateAll() {
    this.updateGrid();
    this.updateCardHeader();
    this.updateCardList();
    this.updateParty();
    this.hud.updateStatus({
      gold: this.party.gold,
      items: this.party.inventory.length,
      runActive: this.runActive,
      quests: this.session?.quests?.active?.length || 0
    });
    this.hud.setMode("Exploration");
  }

  updateGrid() {
    const gridData = selectMapGrid(this.map.state, this.party, this.revealView);
    this.hud.renderGrid(gridData, (x, y) => this.interactAt(x, y));
  }

  updateCardHeader() {
    const floor = this.map.floors[this.map.floorIndex];
    this.hud.updateCardHeader(floor, this.map.floorIndex, this.map.floors.length);
    if (this.hudManager.cardListWindow) {
      this.hudManager.cardListWindow.updateCardHeader(floor, this.map.floorIndex, this.map.floors.length);
    }
  }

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

    this.hud.updateCardList(this.map.floors, this.map.floorIndex, this.map.maxReachedFloorIndex, onSelect);
    if (this.hudManager.cardListWindow) {
      this.hudManager.cardListWindow.updateCardList(this.map.floors, this.map.floorIndex, this.map.maxReachedFloorIndex, onSelect);
    }
  }

  getContext() {
    return {
      inventory: this.party.inventory,
      floorDepth: this.map.floors[this.map.floorIndex] ? this.map.floors[this.map.floorIndex].depth : 1,
      gold: this.party.gold
    };
  }

  updateParty() {
    const partyView = selectPartyHUD(this.party, this.getContext());
    this.hud.updateParty(partyView, (member, index) => this.openInspect(member, index));
  }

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

  executeEvent(event) {
    if (event.scripts && event.scripts.onInteract) {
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
      this.logMessage(`[Level] ${member.name} grows to Lv${result.newLevel}! HP +${result.hpGain}.`);
      AudioAdapter.play('LEVEL_UP');
      this.updateParty();
    }
  }

  getFleeChance() { return BattleSystem.getFleeChance(this.party); }
  partyRow(index) { return index <= 1 ? "Front" : "Back"; }

  // Delegated CheckpointController API
  saveGameLocal() { return this.checkpoints.saveGameLocal(); }
  saveGameFile() { return this.checkpoints.saveGameFile(); }
  saveCheckpoint(asFile, slotIndex = 1) { return this.checkpoints.saveCheckpoint(asFile, slotIndex); }
  openSaveSlots() { return this.checkpoints.openSaveSlots(); }
  loadGameLocal() { return this.checkpoints.loadGameLocal(); }
  loadGameFile() { return this.checkpoints.loadGameFile(); }
  confirmLoad(title, readText) { return this.checkpoints.confirmLoad(title, readText); }
  restoreCheckpoint(text) { return this.checkpoints.restoreCheckpoint(text); }
  reportSaveError(error, message) { return this.checkpoints.reportSaveError(error, message); }

  // Delegated PartyMenuController API
  openFormation() { return this.partyMenus.openFormation(); }
  closeFormation() { return this.partyMenus.closeFormation(); }
  openInventory() { return this.partyMenus.openInventory(); }
  closeInventory() { return this.partyMenus.closeInventory(); }
  onInventoryAction(item, action) { return this.partyMenus.onInventoryAction(item, action); }
  checkEquip(target, item) { return this.partyMenus.checkEquip(target, item); }
  useItem(item, target) { return this.partyMenus.useItem(item, target); }
  _playEventAudio(event) { return this.partyMenus.playEventAudio(event); }
  confirmDiscard(item) { return this.partyMenus.confirmDiscard(item); }
  discardItem(item) { return this.partyMenus.discardItem(item); }
  openInspect(member, index) { return this.partyMenus.openInspect(member, index); }
  sacrificeMember(member, value) { return this.partyMenus.sacrificeMember(member, value); }
  closeInspect() { return this.partyMenus.closeInspect(); }
  openEquipmentScreen(member) { return this.partyMenus.openEquipmentScreen(member); }
  openEvolution(member, evolutionData) { return this.partyMenus.openEvolution(member, evolutionData); }
  confirmEvolution(member, nextBattler, evolutionData) { return this.partyMenus.confirmEvolution(member, nextBattler, evolutionData); }
  executeEvolution(member, nextBattler, evolutionData) { return this.partyMenus.executeEvolution(member, nextBattler, evolutionData); }
  equipItem(member, item) { return this.partyMenus.equipItem(member, item); }

  // Delegated SettingsController API
  openTeleportPopup() { return this.settingsMenus.openTeleportPopup(); }
  openQuests() { return this.settingsMenus.openQuests(); }
  openHelp() { return this.settingsMenus.openHelp(); }
  openBestiary() { return this.settingsMenus.openBestiary(); }
  openInfo(mode = "game") { return this.settingsMenus.openInfo(mode); }
  openSettings() { return this.settingsMenus.openSettings(); }
  openAudioSettings() { return this.settingsMenus.openAudioSettings(); }
}
