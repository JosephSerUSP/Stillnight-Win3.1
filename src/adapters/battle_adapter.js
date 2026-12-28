// src/adapters/battle_adapter.js
import { Registry } from "../engine/data/registry.js";

/**
 * Wraps BattleSystem to look like BattleManager for legacy compatibility,
 * and keeps session.battle synchronized as the single runtime source of truth.
 */
export class BattleAdapter {
  constructor(party, battleSystem, session = null) {
    this.party = party;
    this.system = battleSystem;
    this.session = session;

    // Legacy properties
    this.enemies = [];
    this.tileX = 0;
    this.tileY = 0;
    this.isSneakAttack = false;
    this.round = 0;
    this.isBattleFinished = false;
    this.isVictoryPending = false;
    this.turnQueue = [];

    this.state = null;
  }

  setup(enemies, tileX, tileY, isSneakAttack = false, options = {}) {
    this.enemies = enemies;
    this.tileX = tileX;
    this.tileY = tileY;
    this.isSneakAttack = isSneakAttack;
    this.round = 0;
    this.isBattleFinished = false;
    this.isVictoryPending = false;

    // Create Engine Session
    this.state = this.system.createSession({
      party: this.party,
      enemies: this.enemies
    }, { tileX, tileY, isSneakAttack });
    this.state.isPlayerFirstStrike = !!options.isPlayerFirstStrike;
    this.state.isBossBattle = !!options.isBossBattle;
    this.state.actionTakenThisTurn = false;

    if (this.session) {
      if (typeof this.session.setBattle === 'function') this.session.setBattle(this.state);
      else this.session.battle = this.state;
    }

    // Sync adapter props with state
    this._sync();
  }

  /**
   * Hydrates the adapter from a restored BattleState for mid-battle checkpoint continuation.
   */
  attachState(battleState) {
    this.state = battleState;
    this.enemies = battleState.participants?.enemies || [];
    this.tileX = battleState.tileX || 0;
    this.tileY = battleState.tileY || 0;
    this.isSneakAttack = !!battleState.isSneakAttack;
    this.isBattleFinished = false;
    this.isVictoryPending = false;
    if (this.session) {
      if (typeof this.session.setBattle === 'function') this.session.setBattle(battleState);
      else this.session.battle = battleState;
    }
    this._sync();
  }

  clearSessionBattle() {
    if (!this.session) return;
    if (typeof this.session.clearBattle === 'function') this.session.clearBattle();
    else this.session.battle = null;
  }

  planRound(isFirstStrike = false) {
    this.system.planRound(this.state, isFirstStrike);
    this._sync();
  }

  getPlannedAction(battler) {
      return this.system.getPlannedAction(this.state, battler);
  }

  getNextBattler() {
    const ctx = this.system.getNextBattler(this.state);
    this._sync();
    return ctx;
  }

  startTurn(battlerContext) {
    const { battler, isEnemy } = battlerContext;

    // Pass fixed 4-slot party row array for neighbor traits (SYMBIOSIS/PARASITE)
    // so empty slots keep positions aligned and the Summoner (slot 4) is excluded.
    const allies = isEnemy
      ? this.enemies
      : (Array.isArray(this.party.slots) ? this.party.slots.slice(0, 4) : this.party.activeMembers);
    const opponents = isEnemy ? this.party.activeMembers : this.enemies;

    const dm = { states: this.system?.content?.get?.('states') || Registry.get('states') || {} };
    const events = battler.onTurnStart(allies, opponents, dm);
    if (this.state) {
      this.system._checkBattleEnd(this.state, events);
      this._sync();
    }
    return events;
  }

  executeAction(action) {
    const events = this.system.executeAction(this.state, action);
    this._sync();
    return events;
  }

  executeCommanderOrder(orderId, options = {}) {
    if (!this.state) return { ok: false, reason: 'no_battle', events: [] };
    const result = this.system.executeCommanderOrder(this.state, orderId, options);
    this._sync();
    return result;
  }

  applyBattleStartPassives() {
    if (!this.state) return [];
    const events = this.system.applyBattleStartPassives(this.state);
    this._sync();
    return events;
  }

  attemptFlee() {
    if (!this.state) return { escaped: false, msg: "No active battle." };
    const res = this.system.attemptFlee(this.state);
    this._sync();
    return res;
  }

  calculateRewards(itemsData = null) {
    if (!this.state) return { totalGold: 0, totalXp: 0, droppedItems: [] };
    return this.system.calculateRewards(this.state, itemsData);
  }

  claimVictoryRewards(rewards) {
    if (!this.state) return { levelUps: [], passiveMessages: [] };
    return this.system.claimVictoryRewards(this.state, rewards);
  }

  _sync() {
    this.round = this.state.round;
    this.turnQueue = this.state.turnQueue;
    if (this.state.result) {
      this.isBattleFinished = true;
      if (this.state.result.outcome === 'victory') {
        this.isVictoryPending = true;
      }
    }
  }
}
