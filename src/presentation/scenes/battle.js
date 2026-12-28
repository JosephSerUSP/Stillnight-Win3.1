import { Scene_Base } from "./base.js";
import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { SettingsAdapter } from "../../adapters/settings_adapter.js";
import { bestiaryStorage } from "../../infrastructure/bestiary_storage.js";
import { Window_Battle, Window_Victory, createInteractiveLabel } from "../windows/index.js";
import { BattleSystem, COMMANDER_ORDERS } from "../../engine/systems/battle.js";
import { BattleAdapter } from "../../adapters/battle_adapter.js";
import { EncounterAdapter } from "../../adapters/encounter_adapter.js";
import { Registry } from "../../engine/data/registry.js";
import { RunSystem } from "../../engine/systems/run.js";
import { rng } from "../../core/rng.js";
import { selectBattleScreen } from "../selectors/battle.js";
import { selectInventory } from "../selectors/inventory.js";
import { selectPartyHUD } from "../selectors/party.js";

/**
 * @class Scene_Battle
 * @description Handles the battle logic and UI.
 * Connects the BattleManager to the Window_Battle and manages user interaction during combat.
 * @extends Scene_Base
 */
export class Scene_Battle extends Scene_Base {
  /**
   * Creates a new Scene_Battle.
   */
  constructor(dataManager, sceneManager, windowManager, party, battleManager, windowLayer, map, tileX, tileY, sharedWindows, encounterData = null, isSneakAttack = false, isPlayerFirstStrike = false, session = null, restoredBattleState = null) {
    super(dataManager, windowManager);
    this.sceneManager = sceneManager;
    this.party = party;
    this.session = session;
    this.restoredBattleState = restoredBattleState;

    // NEW: Bridge DataManager to Registry
    this.populateRegistry(dataManager);

    this.battleSystem = new BattleSystem({
        rng: session?.rng || rng,
        content: session?.content || dataManager
    });
    this.battleManager = new BattleAdapter(party, this.battleSystem, session);

    this.windowLayer = windowLayer;
    this.map = map;
    this.tileX = tileX;
    this.tileY = tileY;
    this.encounterData = encounterData;
    this.isSneakAttack = isSneakAttack;
    this.isPlayerFirstStrike = isPlayerFirstStrike;
    this.battleBusy = false;
    this.actionTakenThisTurn = false;
    if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = false;

    this.battleWindow = new Window_Battle();
    this.windowLayer.addChild(this.battleWindow);

    // Use shared windows from Scene_Map
    this.formationWindow = sharedWindows.formation;
    this.inventoryWindow = sharedWindows.inventory;
    this.partySelectWindow = sharedWindows.partySelect;
    this.confirmEffectWindow = sharedWindows.confirmEffect;
    this.confirmWindow = sharedWindows.confirm;
    this.equipItemSelectWindow = sharedWindows.equipItemSelect;
    this.victoryWindow = new Window_Victory();
    this.windowLayer.addChild(this.victoryWindow);

    this.formationWindow.onUserClose = () => this.windowManager.close(this.formationWindow);
    this.inventoryWindow.onUserClose = () => this.windowManager.close(this.inventoryWindow);
    this.partySelectWindow.onUserClose = () => this.windowManager.close(this.partySelectWindow);
    this.confirmEffectWindow.onUserClose = () => this.windowManager.close(this.confirmEffectWindow);
    this.confirmWindow.onUserClose = () => this.windowManager.close(this.confirmWindow);
    this.victoryWindow.onUserClose = () => {/* Prevent closing victory manually without claim? Or allow and re-open? For now, button handles it. */};

    // Use setHandlers for callback delegation
    this.battleWindow.setHandlers({
        onRound: () => this.resolveBattleRound(),
        onFlee: () => this.attemptFlee(),
        onFormation: () => this.onFormationClick(),
        onItem: () => this.onItemClick(),
        onOrder: () => this.onOrderClick(),
        onAutoToggle: (val) => this.toggleAutoBattle(val)
    });
  }

  populateRegistry(dataManager) {
      if (dataManager.skills) Registry.set('skills', dataManager.skills);
      if (dataManager.items) Registry.set('items', dataManager.items);
      if (dataManager.elements) Registry.set('elements', dataManager.elements);
      if (dataManager.passives) Registry.set('passives', dataManager.passives);
      if (dataManager.states) Registry.set('states', dataManager.states);
  }

  /**
   * Initializes the battle, spawns enemies (or hydrates a restored battle), and shows the battle window.
   * @method start
   */
  start() {
    this.battleWindow.updateAutoButton(SettingsAdapter.autoBattle);
    this.battleWindow.setSpeedScale(SettingsAdapter.battleSpeedScale);
    this.battleBusy = false;
    this.battleWindow.logEl.textContent = "";
    this.battleWindow.btnRound.disabled = false;
    this.battleWindow.btnFlee.disabled = false;

    if (this.restoredBattleState) {
        this.battleManager.attachState(this.restoredBattleState);
        this.isBossBattle = !!this.restoredBattleState.isBossBattle;
        this.isSneakAttack = !!this.restoredBattleState.isSneakAttack;
        this.isPlayerFirstStrike = !!this.restoredBattleState.isPlayerFirstStrike;
        this.actionTakenThisTurn = !!this.restoredBattleState.actionTakenThisTurn;
        if (this.actionTakenThisTurn) this.disableActionButtons();
        else this.enableActionButtons();

        this.battleWindow.appendLog("Resumed battle.");
        if (!this.battleManager.isBattleFinished && (!this.battleManager.turnQueue || this.battleManager.turnQueue.length === 0)) {
            this.battleManager.planRound();
        }
        this.renderBattleAscii();
        this.windowManager.push(this.battleWindow);
        if (this.sceneManager.previous()?.hud) {
            this.sceneManager.previous().hud.setMode("Battle");
        }
        AudioAdapter.playMusic(this.isBossBattle ? 'event4_darkJester' : 'battle1');
        return;
    }

    this.actionTakenThisTurn = false;
    if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = false;

    const floor = this.map.floors[this.map.floorIndex];
    const depth = floor.depth;

    const enemies = EncounterAdapter.generateEnemies(floor, this.encounterData, depth, this.dataManager, {
        rng: this.session?.rng,
        content: this.session?.content
    });
    this.isBossBattle = enemies.some(enemy => enemy.role === 'Boss');

    this.battleManager.setup(enemies, this.tileX, this.tileY, this.isSneakAttack, {
        isPlayerFirstStrike: this.isPlayerFirstStrike,
        isBossBattle: this.isBossBattle
    });
    bestiaryStorage.recordEncounter(enemies.map(e => e.actorData?.id).filter(Boolean));

    this.battleWindow.logEnemyEmergence(enemies, this.dataManager.terms.battle);
    if (this.isSneakAttack) {
        this.battleWindow.appendLog("Sneak Attack! Enemies have the upper hand.");
        AudioAdapter.play('UI_ERROR');
    } else if (this.isPlayerFirstStrike) {
        this.battleWindow.appendLog("First Strike! You have the upper hand.");
        AudioAdapter.play('UI_SUCCESS');
    }

    const startEvents = this.battleManager.applyBattleStartPassives();
    startEvents.forEach(ev => { if (ev.msg) this.battleWindow.appendLog(ev.msg); });

    // Plan the first round immediately so actions are visible
    if (!this.battleManager.isBattleFinished) {
        this.battleManager.planRound(this.isPlayerFirstStrike);
    }

    this.renderBattleAscii();
    this.windowManager.push(this.battleWindow);
    if (this.sceneManager.previous()?.hud) {
        this.sceneManager.previous().hud.setMode("Battle");
    }
    AudioAdapter.play('BATTLE_START');
    AudioAdapter.playMusic(this.isBossBattle ? 'event4_darkJester' : 'battle1');

    if (this.battleManager.isVictoryPending) {
        this.victoryPopupShown = true;
        this.showVictoryPopup();
    } else if (this.isPlayerFirstStrike) {
        this.resolveBattleRound(true);
    } else if (SettingsAdapter.autoBattle) {
        this.resolveBattleRound();
    }
  }

  /**
   * Keyboard shortcuts during idle battle turns.
   * @param {KeyboardEvent} e
   */
  onKeyDown(e) {
      if (e.altKey || e.ctrlKey || e.metaKey || this.battleBusy || this.battleManager?.isBattleFinished) return;
      const top = this.windowManager.stack[this.windowManager.stack.length - 1];
      if (top !== this.battleWindow) return;
      const key = e.key.toLowerCase();
      if (e.key === 'Escape' && this.battleWindow.ordersBarEl && !this.battleWindow.ordersBarEl.hidden) {
          e.preventDefault();
          this.battleWindow.hideCommanderOrders();
          return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.resolveBattleRound();
      } else if (key === 'i') {
          e.preventDefault();
          this.onItemClick();
      } else if (key === 'f') {
          e.preventDefault();
          this.onFormationClick();
      } else if (key === 'o') {
          e.preventDefault();
          this.onOrderClick();
      } else if (key === 'a') {
          e.preventDefault();
          this.toggleAutoBattle();
      }
  }

  toggleAutoBattle(e) {
      // Logic adjusted to handle both direct boolean and event
      const autoBattleEnabled = (typeof e === 'boolean')
          ? SettingsAdapter.setAutoBattle(e)
          : SettingsAdapter.toggleAutoBattle();

      this.battleWindow.updateAutoButton(autoBattleEnabled);
      AudioAdapter.play('UI_SELECT');
      if (autoBattleEnabled && !this.battleBusy && !this.battleManager.isBattleFinished) {
          this.resolveBattleRound();
      }
  }

  onFormationClick() {
      if (this.actionTakenThisTurn || this.battleBusy) return;

      this.battleWindow.hideCommanderOrders();
      this.windowManager.push(this.formationWindow);

      const partyView = selectPartyHUD(this.party, this.sceneManager.previous().getContext());
      this.formationWindow.refresh(partyView,
          () => {
             this.renderBattleAscii();
          },
          (idx1, idx2) => {
              this.confirmWindow.titleEl.textContent = "Confirm Swap?";
              this.confirmWindow.messageEl.textContent = "Swapping members counts as your turn action.";
              this.windowManager.push(this.confirmWindow);

              this.confirmWindow.btnOk.onclick = () => {
                  this.windowManager.close(this.confirmWindow);

                  if (this.party.reorderMembers(idx1, idx2)) {
                      this.windowManager.close(this.formationWindow);
                      this.actionTakenThisTurn = true;
                      if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
                      this.disableActionButtons();
                      this.battleWindow.appendLog("Formation changed.");
                      this.renderBattleAscii();
                      AudioAdapter.play('UI_SELECT');
                  }
              };
              this.confirmWindow.btnCancel.onclick = () => {
                  this.windowManager.close(this.confirmWindow);
                  this.formationWindow.selectedSlotIndex = null;
                  this.formationWindow.renderFormationGrid();
              };
          }
      );
  }

  onItemClick() {
      if (this.actionTakenThisTurn || this.battleBusy) return;

      this.battleWindow.hideCommanderOrders();
      this.windowManager.push(this.inventoryWindow);
      const items = selectInventory(this.party);
      this.inventoryWindow.setup(
          items,
          (item, action) => this.onInventoryAction(item, action),
          null
      );
  }

  onOrderClick() {
      if (this.actionTakenThisTurn || this.battleBusy || this.battleManager?.isBattleFinished) return;
      if (this.battleWindow.ordersBarEl && !this.battleWindow.ordersBarEl.hidden) {
          this.battleWindow.hideCommanderOrders();
          return;
      }
      const mp = this.party.summoner?.mp ?? 0;
      this.battleWindow.showCommanderOrders(
          Object.values(COMMANDER_ORDERS),
          mp,
          (orderId) => this.executeCommanderOrder(orderId)
      );
      AudioAdapter.play('UI_SELECT');
  }

  async executeCommanderOrder(orderId) {
      if (this.actionTakenThisTurn || this.battleBusy || this.battleManager?.isBattleFinished) return;
      this.battleWindow.hideCommanderOrders();

      const res = this.battleManager.executeCommanderOrder(orderId);
      if (!res.ok) {
          if (res.reason === 'insufficient_mp' && res.order) {
              this.battleWindow.appendLog(`Not enough Commander MP (${res.order.mpCost} MP required).`);
          } else {
              this.battleWindow.appendLog("Order could not be issued.");
          }
          AudioAdapter.play('UI_ERROR');
          return;
      }

      this.battleWindow.setSpeedScale(SettingsAdapter.battleSpeedScale);
      this.battleBusy = true;
      this.actionTakenThisTurn = true;
      if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
      this.disableActionButtons();
      this.battleWindow.btnRound.disabled = true;
      this.battleWindow.btnFlee.disabled = true;
      AudioAdapter.play(orderId === 'mend' ? 'HEAL' : 'UI_SELECT');

      await this.animateEvents(res.events);
      this.battleBusy = false;
      if (!this.battleManager.isBattleFinished) {
          this.battleWindow.btnRound.disabled = false;
          this.battleWindow.btnFlee.disabled = false;
      }
      this.renderBattleAscii();
      this.sceneManager.previous()?.updateParty?.();
  }

  async processItemAction(item, target) {
      // Use Summoner as subject if available, otherwise fallback to generic party context
      const subject = this.party.summoner || this.party;

      const action = {
          subject,
          itemId: item.id,
          target
      };

      const events = this.battleManager.executeAction(action);

      if (events.length > 0) {
           this.battleWindow.setSpeedScale(SettingsAdapter.battleSpeedScale);
           await this.animateEvents(events);
           this.renderBattleAscii();
           this.actionTakenThisTurn = true;
           if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
           this.disableActionButtons();
      } else {
           this.battleWindow.appendLog("No effect.");
      }
  }

  onInventoryAction(item, action) {
      if (action === 'use') {
          if (item.type === 'equipment') return;

          this.partySelectWindow.setup(this.party, `Use ${item.name} on:`, (target) => {
              this.windowManager.close(this.partySelectWindow);
              this.confirmEffectWindow.setupUse(target, item, () => {
                  this.windowManager.close(this.confirmEffectWindow);
                  this.windowManager.close(this.inventoryWindow);
                  this.processItemAction(item, target);
              });
              this.windowManager.push(this.confirmEffectWindow);
          }, this.sceneManager.previous().getContext());
          this.windowManager.push(this.partySelectWindow);

      } else if (action === 'equip') {
          this.partySelectWindow.setup(this.party, `Equip ${item.name} on:`, (target) => {
              this.windowManager.close(this.partySelectWindow);
              this.checkEquip(target, item);
          }, this.sceneManager.previous().getContext());
          this.windowManager.push(this.partySelectWindow);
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
      this.confirmEffectWindow.setupEquip(target, item, oldItem, "Held Item", () => {
          this.windowManager.close(this.confirmEffectWindow);
          this.windowManager.close(this.inventoryWindow);
          this.equipItem(target, item);
      }, swapMsg);
      this.windowManager.push(this.confirmEffectWindow);
  }

  equipItem(member, item) {
      const result = this.party.equipItem(member, item);
      this.battleWindow.appendLog(result.msg);
      this.renderBattleAscii();
      this.actionTakenThisTurn = true;
      if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
      this.disableActionButtons();
      AudioAdapter.play('EQUIP');
  }

  disableActionButtons() {
      this.battleWindow.btnFormation.classList.add('disabled');
      this.battleWindow.btnItem.classList.add('disabled');
      if (this.battleWindow.btnOrder) this.battleWindow.btnOrder.classList.add('disabled');
      this.battleWindow.hideCommanderOrders();
  }

  enableActionButtons() {
      this.battleWindow.btnFormation.classList.remove('disabled');
      this.battleWindow.btnItem.classList.remove('disabled');
      if (this.battleWindow.btnOrder) this.battleWindow.btnOrder.classList.remove('disabled');
  }

  /**
   * Closes the battle window and restores the previous mode label.
   * @method stop
   */
  stop() {
    this.windowManager.close(this.victoryWindow);
    this.windowManager.close(this.battleWindow);
    this.windowLayer.removeChild(this.victoryWindow);
    this.windowLayer.removeChild(this.battleWindow);
    if (this.sceneManager.previous()?.hud) {
        this.sceneManager.previous().hud.setMode("Exploration");
    }
  }

  /**
   * Renders the battle interface using the BattleManager's state.
   * @method renderBattleAscii
   */
  renderBattleAscii() {
    if (!this.battleManager) return;
    const floorDepth = this.map?.floors?.[this.map.floorIndex]?.depth || 1;
    const screenData = selectBattleScreen(this.party, this.battleManager.enemies, this.battleManager, floorDepth);
    this.battleWindow.refresh(screenData);
  }

  /**
   * Resolves a full round of battle (turns for all participants).
   * Orchestrates the turn flow: Next Battler -> Start Turn -> Action -> Execute -> Animate.
   * @method resolveBattleRound
   * @async
   */
  async resolveBattleRound(_isFirstStrike = false) {
    if (!this.battleManager || this.battleManager.isBattleFinished || this.battleBusy) return;

    this.battleBusy = true;
    this.battleWindow.btnRound.disabled = true;
    this.battleWindow.btnFlee.disabled = true;
    this.disableActionButtons();

    // Note: Actions are already planned by planRound() call at start or end of previous round.

    const speedScale = SettingsAdapter.battleSpeedScale;
    this.battleWindow.setSpeedScale(speedScale);
    const delay = (ms) => (speedScale <= 0
        ? Promise.resolve()
        : new Promise((res) => setTimeout(res, Math.max(1, Math.round(ms * speedScale)))));
    AudioAdapter.play('UI_SELECT');

    while (true) {
        const battlerContext = this.battleManager.getNextBattler();
        if (!battlerContext) break;

        const startEvents = this.battleManager.startTurn(battlerContext);
        await this.animateEvents(startEvents);
        if (this.battleManager.isBattleFinished) break;

        const action = battlerContext.action;

        if (action) {
             // Animate action preview consumption before execution
             await this.battleWindow.animateActionConsumption(battlerContext.battler);

             const actionEvents = this.battleManager.executeAction(action);
             await this.animateEvents(actionEvents);
        }

        if (this.battleManager.isBattleFinished) break;

        await delay(100);
    }

    this.sceneManager.previous().updateParty();
    this.renderBattleAscii();

    this.actionTakenThisTurn = false;
    if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = false;

    if (this.battleManager.isVictoryPending) {
         if (!this.victoryPopupShown) {
             this.showVictoryPopup();
             this.victoryPopupShown = true;
         }
    } else if (!this.battleManager.isBattleFinished) {
      this.battleWindow.btnRound.disabled = false;
      this.battleWindow.btnFlee.disabled = false;

      this.enableActionButtons();

      this.battleWindow.appendLog("Use Resolve Round or Flee.");

      // Plan next round so user can see intentions
      this.battleManager.planRound();
      this.renderBattleAscii();

      this.battleBusy = false;

      if (SettingsAdapter.autoBattle) {
          await delay(500);
          if (this.sceneManager.currentScene() === this && !this.battleManager.isBattleFinished) {
              this.resolveBattleRound();
          }
      }
    } else {
        this.leaveDefeat();
    }
  }

  /**
   * Returns a lost battle to the map, which closes the run.
   */
  leaveDefeat() {
      const killers = this.battleManager.enemies.filter(e => e.hp > 0).map(e => e.name);
      const map = this.sceneManager.previous();
      this.battleBusy = false;
      this.battleManager.clearSessionBattle();
      this.sceneManager.pop();
      map.checkPermadeath([...new Set(killers)].join(' and ') || null);
  }

  showVictoryPopup() {
      const { totalGold, totalXp, droppedItems } = this.battleManager.calculateRewards(this.dataManager.items);

      let spoilText = `Gold: +${totalGold}G\nXP: +${totalXp}\n`;
      if (droppedItems.length > 0) {
          spoilText += "\nItems Found:\n";
          droppedItems.forEach(i => spoilText += `- ${i.name}\n`);
      }

      this.victoryData = { totalGold, totalXp, droppedItems };

      this.victoryWindow.setup(spoilText, () => this.claimVictoryRewards());
      this.windowManager.push(this.victoryWindow);
      AudioAdapter.playMusic('victory1');
  }

  claimVictoryRewards() {
      this.windowManager.close(this.victoryWindow);
      const { totalGold, totalXp, droppedItems } = this.victoryData;
      const mapScene = this.sceneManager.previous();

      const { levelUps, passiveMessages } = this.battleManager.claimVictoryRewards(this.victoryData);
      bestiaryStorage.recordDefeat(this.battleManager.enemies.map(e => e.actorData?.id).filter(Boolean));
      levelUps.forEach(({ member, newLevel, hpGain }) => {
          mapScene.logMessage(`[Level] ${member.name} grows to Lv${newLevel}! HP +${hpGain}.`);
          AudioAdapter.play('LEVEL_UP');
      });

      mapScene.logMessage(`[Battle] Victory! Gained ${totalGold}G and ${totalXp} XP.`);
      if (droppedItems.length > 0) {
          const names = droppedItems.map(i => i.name).join(", ");
          mapScene.logMessage(`[Battle] Found: ${names}`);
          AudioAdapter.play('ITEM_GET');
      }
      passiveMessages.forEach(msg => mapScene.logMessage(msg));

      mapScene.updateAll();
      RunSystem.recordBattleWon(mapScene.session);
      mapScene.checkPermadeath();
      this.clearEnemyTileAfterBattle();

      this.battleManager.isVictoryPending = false;
      this.victoryPopupShown = false;
      this.battleManager.clearSessionBattle();
      this.sceneManager.pop();
      if (this.sceneManager.currentScene()?.setStatus) {
          this.sceneManager.currentScene().setStatus("Victory.");
          this.sceneManager.currentScene().resumeMusic();
      }
      if (this.isBossBattle) {
          if (this.party?.storyFlags) this.party.storyFlags.boss_killed_floor_6 = true;
          this.sceneManager.currentScene().finishRun('victory');
      }
  }

  /**
   * Animates a sequence of battle events (damage, healing, messages).
   * @method animateEvents
   * @async
   * @param {Array} events - The list of events to animate.
   */
  async animateEvents(events) {
      const speedScale = SettingsAdapter.battleSpeedScale;
      this.battleWindow.setSpeedScale(speedScale);
      const delay = (ms) => (speedScale <= 0
          ? Promise.resolve()
          : new Promise((res) => setTimeout(res, Math.max(1, Math.round(ms * speedScale)))));
      let appendNextResult = false;

      for (let i = 0; i < events.length; i++) {
            const event = events[i];

            if (event.battler && event.battler.name) {
                await this.battleWindow.animateBattlerName(event.battler);
            }

            // --- Custom Rich Log Logic ---
            let logged = false;
            if (event.type === 'use_skill' || event.type === 'use_item') {
                if (event.item) {
                     const frag = document.createDocumentFragment();
                     frag.appendChild(document.createTextNode(`${event.battler?.name || 'Player'} uses `));

                     // Use 'skill' or 'item' based on type
                     const itemType = event.type === 'use_skill' ? 'skill' : 'item';
                     const label = createInteractiveLabel(event.item, itemType);
                     // Slightly customize label style for inline flow
                     label.style.display = "inline-flex";
                     label.style.verticalAlign = "middle";
                     label.style.margin = "0 4px";

                     frag.appendChild(label);

                     if (event.type === 'use_item' && event.msg.includes(' on ')) {
                          // Try to parse target name from msg if target obj not in event (event has battler but target implied)
                          // Actually event usually has NO target property for 'use_skill' in battle system (checked code).
                          // Wait, executeSkill/Item does not attach 'target' to the 'use_skill' event object explicitly!
                          // But msg says "... on Target".
                          // Let's rely on extracting target name from msg or modifying system again (too risky/churny).
                          // Or just append the rest of the message.
                          // "X uses Y!" -> We just replaced "X uses Y".
                          // "X uses Y on Z." -> We replace "X uses Y".
                          // Let's verify msg format.
                          // Skill: `${battler.name} uses ${skillName}!`
                          // Item: `${subject.name} uses ${item.name} on ${target.name}.`

                          if (event.type === 'use_item') {
                              const suffix = event.msg.substring(event.msg.indexOf(` on `));
                              frag.appendChild(document.createTextNode(suffix));
                          } else {
                              frag.appendChild(document.createTextNode("!"));
                          }
                     } else {
                          frag.appendChild(document.createTextNode("!"));
                     }

                     this.battleWindow.appendLog(frag);
                     logged = true;
                }

                // Look ahead logic (unchanged)
                let resultCount = 0;
                for (let j = i + 1; j < events.length; j++) {
                    const nextEvent = events[j];
                    if (nextEvent.type === 'use_skill' || nextEvent.type === 'use_item') break;
                    if (nextEvent.msg && nextEvent.msg.startsWith('  ')) {
                        resultCount++;
                    }
                }
                appendNextResult = (resultCount === 1);
            }
            // -----------------------------

            if (event.type === 'phase') {
                const line = document.createElement('span');
                line.className = 'battle-phase';
                line.textContent = event.msg;
                this.battleWindow.appendLog(line);
                this.battleWindow.animateBattler(event.battler, 'shake');
                AudioAdapter.play('BATTLE_START');
                logged = true;
            }

            if (event.msg && !logged) {
                const isDependentResult = event.msg.startsWith('  ');
                const priority = isDependentResult ? 'low' : undefined;
                const trimmedMsg = event.msg.trim();

                if (isDependentResult && appendNextResult) {
                     this.battleWindow.appendToLastLog(trimmedMsg, { priority });
                     appendNextResult = false; // Only append the first one
                } else {
                     this.battleWindow.appendLog(isDependentResult && priority === 'low' ? trimmedMsg : event.msg, { priority });
                }
            }

            let targetOldHp = event.target ? event.target.hp : 0;
            let targetNewHp = event.target ? event.target.hp : 0;

            if (event.hpBefore !== undefined) {
                targetOldHp = event.hpBefore;
                targetNewHp = event.hpAfter;
            }
            if (event.type === 'passive_drain' || event.type === 'hp_drain') {
                 targetOldHp = event.hpBeforeTarget;
                 targetNewHp = event.hpAfterTarget;
            }

            if (event.type === 'damage' && event.target) {
                this.battleWindow.animateBattler(event.target, 'flash');

                if (event.isCritical) {
                    this.battleWindow.logEl.classList.add('flash');
                    setTimeout(() => {
                        this.battleWindow.logEl.classList.remove('flash');
                    }, 200);
                    AudioAdapter.play('UI_ERROR');
                }

                await this.battleWindow.animateBattleHpGauge(event.target, targetOldHp, targetNewHp);

                if (targetNewHp <= 0) {
                     await this.battleWindow.playAnimation(event.target, 'death', this.dataManager);
                     this.renderBattleAscii();
                }

            } else if (event.type === 'heal' && event.target) {
                if (event.animation) {
                     await this.battleWindow.playAnimation(event.target, event.animation, this.dataManager);
                }
                await this.battleWindow.animateBattleHpGauge(event.target, targetOldHp, targetNewHp);

            } else if (event.type === 'passive_drain' || event.type === 'hp_drain') {
                this.battleWindow.animateBattler(event.target, 'flash');
                await this.battleWindow.animateBattleHpGauge(event.target, targetOldHp, targetNewHp);
                if (event.source) {
                    await this.battleWindow.animateBattleHpGauge(event.source, event.hpBeforeSource, event.hpAfterSource);
                }

            } else if (event.type === 'end') {
                if (event.result === 'defeat') {
                    if (this.sceneManager.previous().logMessage) {
                         this.sceneManager.previous().logMessage(this.dataManager.terms.log.party_falls);
                    }
                }
            }

            await delay(300);
      }
  }

  applyPostBattlePassives() {
    this.sceneManager.previous().updateParty();
  }

  applyBattleStartPassives() {
    const startEvents = this.battleManager.applyBattleStartPassives();
    startEvents.forEach(ev => { if (ev.msg) this.battleWindow.appendLog(ev.msg); });
  }

  attemptFlee() {
    if (this.battleBusy || this.battleManager.isBattleFinished) return;
    const result = this.battleManager.attemptFlee();
    if (result.escaped) {
      this.battleManager.clearSessionBattle();
      this.sceneManager.previous().logMessage(result.msg);
      AudioAdapter.play('ESCAPE');
      this.sceneManager.pop();
      if (this.sceneManager.currentScene()?.resumeMusic) {
          this.sceneManager.currentScene().resumeMusic();
      }
    } else {
      this.battleWindow.appendLog(result.msg);
      AudioAdapter.play('UI_ERROR');
    }
  }

  /**
   * Removes the enemy marker from the map after a victory.
   * @method clearEnemyTileAfterBattle
   */
  clearEnemyTileAfterBattle() {
    if (!this.battleManager) return;
    const { tileX, tileY } = this.battleManager;
    this.map.removeEvent(this.map.floorIndex, tileX, tileY);
    this.map.revealAroundPlayer();
    this.sceneManager.previous().updateGrid();
  }
}
