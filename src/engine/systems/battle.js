import { BattleState } from "../session/battle_state.js";
import { EffectSystem } from "../rules/effects.js";
import { ProgressionSystem } from "./progression.js";
import { Registry, createContentCatalog } from "../data/registry.js";
import { calculateElementMultiplier } from "../rules/elements.js";
import { useConsumableItem } from "../rules/item_use.js";
import { randInt, random, probabilisticRound, elementToAscii, rng } from "../../core/utils.js";

export const COMMANDER_ORDERS = Object.freeze({
  mend: Object.freeze({
    id: 'mend',
    name: 'Mend',
    mpCost: 30,
    description: 'Restore 35% HP & cure Weakened on the most injured ally.'
  }),
  ward: Object.freeze({
    id: 'ward',
    name: 'Ward',
    mpCost: 40,
    description: 'Grant Ward (+6 DEF, 2 turns) to all living allies.'
  }),
  focus: Object.freeze({
    id: 'focus',
    name: 'Focus',
    mpCost: 25,
    description: 'Grant Focus (+25% ATK, +15% CRI, 2 turns) & focus fire on weakest enemy.'
  })
});

/**
 * Pure-ish system for Battle logic.
 */
export class BattleSystem {
  constructor({ rng: rngInstance = rng, content = null } = {}) {
    this.rng = rngInstance;
    this.content = createContentCatalog(content);
  }

  _getSkill(id) {
    return this.content?.getSkill?.(id) ?? Registry.getSkill(id);
  }

  _getItem(id) {
    return this.content?.getItem?.(id) ?? Registry.getItem(id);
  }

  _getState(id) {
    return this.content?.getState?.(id) ?? Registry.getState(id);
  }

  _getElements() {
    return this.content?.get?.('elements') ?? Registry.get('elements');
  }

  _getItems() {
    return this.content?.get?.('items') ?? Registry.get('items') ?? [];
  }

  /**
   * Initializes a new battle state.
   */
  createSession(participants, options = {}) {
    const state = new BattleState(participants);
    state.tileX = options.tileX || 0;
    state.tileY = options.tileY || 0;
    state.isSneakAttack = !!options.isSneakAttack;
    return state;
  }

  /**
   * Calculates turn order for the round.
   * @param {BattleState} state
   * @param {boolean} isFirstStrike
   */
  planRound(state, isFirstStrike = false) {
    if (state.result) return;
    state.round++;

    // 1. Gather all potential combatants
    const combatants = [];

    // Use activeMembers (now includes Summoner) but filter Summoner out of turn queue
    let partyMembers = [];
    if (state.participants.party.activeMembers) {
        partyMembers = state.participants.party.activeMembers;
    } else {
        // Fallback for mocks
        partyMembers = (state.participants.party.slots || []).slice(0, 5).filter(b => b);
    }

    partyMembers.forEach((battler, index) => {
        // Requirement: Summoner does not participate in the turn queue
        if (battler.role === 'Summoner') return;

        combatants.push({ battler, index, isEnemy: false });
    });

    const enemies = state.participants.enemies || [];
    enemies.forEach((b, i) => combatants.push({ battler: b, index: i, isEnemy: true }));

    // 2. Plan Actions & Calculate Total Speed
    const plannedQueue = combatants.map(ctx => {
        const action = this.getAIAction(state, ctx);

        let totalSpeed = ctx.battler.asp || 0;
        if (action) {
            totalSpeed = action.speed ?? totalSpeed;
        }

        return { ...ctx, action, totalSpeed };
    });

    // 3. Sort by Total Speed
    const sortBySpeed = (queue) => queue.sort((a, b) => b.totalSpeed - a.totalSpeed);

    // 4. Determine Execution Order
    if (isFirstStrike) {
        state.turnQueue = sortBySpeed(plannedQueue.filter(c => !c.isEnemy));
    } else if (state.round === 1 && state.isSneakAttack) {
        const enemies = sortBySpeed(plannedQueue.filter(c => c.isEnemy));
        const party = sortBySpeed(plannedQueue.filter(c => !c.isEnemy));
        state.turnQueue = [...enemies, ...party];
    } else {
        state.turnQueue = sortBySpeed(plannedQueue);
    }
  }

  /**
   * Retrieves the intended action for a specific battler from the current turn queue.
   * @param {BattleState} state
   * @param {Object} battler - The battler to query.
   * @returns {Object|null} The planned action info or null.
   */
  getPlannedAction(state, battler) {
      if (!state.turnQueue) return null;

      const idx = state.turnQueue.findIndex(e => e.battler === battler);
      if (idx === -1) return null;
      const entry = state.turnQueue[idx];
      if (!entry || !entry.action) return null;

      const action = entry.action;
      const skill = (action.skillId ? this._getSkill(action.skillId) : null) || action.item || action._item || null;
      const actionName = skill?.name || (action.skillId ? "Skill" : "Action");

      const skillElement = skill?.element || null;
      const hasOffensive = !!skill?.effects?.some(e => e.type === 'hp_damage' || e.type === 'hp_drain');
      const elementMultiplier = (skillElement && action.target && hasOffensive)
          ? this._elementMultiplier([skillElement], action.target.elements)
          : 1.0;

      return {
          actionName,
          target: action.target,
          hitsAll: !!skill?.target?.includes('all-'),
          turnOrder: idx + 1,
          skillElement,
          elementMultiplier
      };
  }

  /**
   * Gets the next battler from the queue.
   * @param {BattleState} state
   */
  getNextBattler(state) {
      if (state.result) return null;

      let p = state.turnQueue.shift();
      while (p && p.battler.hp <= 0) {
           p = state.turnQueue.shift();
      }
      return p || null;
  }

  /**
   * Determines AI action.
   * @param {BattleState} state
   * @param {Object} battlerContext
   */
  getAIAction(state, battlerContext) {
      const { battler } = battlerContext;

      const skills = battler.skills || [];
      if (skills.length === 0) {
          return null; // Do nothing if no skills
      }

      const skillId = battler.actorData?.phases
          ? this._nextPatternSkill(battler)
          : skills[randInt(0, skills.length - 1, this.rng)];

      let action = {
          subject: battler,
          speed: battler.asp || 0
      };

      const skill = this._getSkill(skillId);
      let scope = 'enemy';

      if (skill) {
           action.skillId = skillId;
           action.speed += (skill.speed || 0);
           action.item = skill; // Attach data for convenience
           scope = skill.target || 'enemy';
      } else {
           // Skill defined in actor but not in registry?
           // Fallback to null (wait)
           return null;
      }

      const validTargets = this._getValidTargets(state, battler, scope);

      if (validTargets.length > 0) {
          // Smart targeting for healing
          if (scope.includes('ally') && action.item && action.item.effects.some(e => e.type === 'hp_heal' || e.type === 'hp')) {
              action.target = validTargets.reduce((prev, curr) => {
                  return (curr.hp / curr.maxHp) < (prev.hp / prev.maxHp) ? curr : prev;
              });
          } else {
              action.target = validTargets[randInt(0, validTargets.length - 1, this.rng)];
          }
      }

      return action;
  }

  /**
   * Bosses follow the authored pattern of their current phase, so the player can plan around the preview.
   */
  _nextPatternSkill(battler) {
      this._advancePhase(battler);
      const { pattern } = battler.actorData.phases[battler.phase];
      const skillId = pattern[battler.patternStep % pattern.length];
      battler.patternStep++;
      return skillId;
  }

  /**
   * Moves a boss into the deepest phase its HP has reached. Healing never moves it back.
   * @returns {Object|null} The phase just entered, or null.
   */
  _advancePhase(battler) {
      const { phases } = battler.actorData;
      const previous = battler.phase;
      const ratio = battler.hp / battler.maxHp;
      const reached = phases.findLastIndex(phase => ratio <= phase.hpBelow);
      battler.phase = Math.max(previous ?? 0, reached);
      if (battler.phase === previous) return null;
      battler.patternStep = 0;
      return phases[battler.phase];
  }

  _getValidTargets(state, subject, scope = 'enemy') {
      const isEnemy = subject.isEnemy;

      // Define Teams
      let myTeam = [];
      let opposingTeam = [];

      // Get Opposing Team (Player Party vs Enemies)
      if (isEnemy) {
           // Enemy pov
           opposingTeam = this._getPartyActive(state);
           myTeam = state.participants.enemies || [];
      } else {
           // Player pov
           opposingTeam = (state.participants.enemies || []).filter(m => m.hp > 0);
           myTeam = this._getPartyActive(state);
      }

      // Filter by Scope
      if (scope.includes('self')) {
          return [subject];
      }

      let targets = [];
      if (scope.includes('ally')) {
          targets = myTeam;
      } else {
          targets = opposingTeam;
      }

      // The creatures shield the Commander while any of them stand.
      if (scope.includes('vanguard')) {
          const shield = targets.filter(b => b.hp > 0 && b.role !== 'Summoner');
          if (shield.length > 0) return shield;
      }

      // Default filter: alive
      if (!scope.includes('dead')) {
          targets = targets.filter(b => b.hp > 0);
      } else {
          targets = targets.filter(b => b.hp <= 0);
      }

      return targets;
  }

  _getPartyActive(state) {
      if (state.participants.party.activeMembers) {
          return state.participants.party.activeMembers.filter(m => m.hp > 0);
      }
      return (state.participants.party.slots || []).slice(0, 5).filter(m => m && m.hp > 0);
  }

  /**
   * Executes a Commander tactical order spending Commander MP.
   * @param {BattleState} state
   * @param {string} orderId
   * @param {Object} [options]
   * @returns {{ ok: boolean, reason?: string, order?: Object, events: Array }}
   */
  executeCommanderOrder(state, orderId, options = {}) {
      if (!state || state.result) {
          return { ok: false, reason: 'ended', events: [] };
      }
      const summoner = state.participants?.party?.summoner;
      if (!summoner || summoner.hp <= 0) {
          return { ok: false, reason: 'no_commander', events: [] };
      }
      const order = COMMANDER_ORDERS[orderId];
      if (!order) {
          return { ok: false, reason: 'invalid_order', events: [] };
      }
      if ((summoner.mp ?? 0) < order.mpCost) {
          return { ok: false, reason: 'insufficient_mp', order, events: [] };
      }

      summoner.mp -= order.mpCost;
      const events = [{
          type: 'order',
          battler: summoner,
          orderId: order.id,
          mpCost: order.mpCost,
          msg: `${summoner.name} issues ${order.name}! (-${order.mpCost} MP)`
      }];

      const livingAllies = this._getPartyActive(state);

      if (order.id === 'mend') {
          let target = options.target && livingAllies.includes(options.target) ? options.target : null;
          if (!target && livingAllies.length > 0) {
              target = livingAllies.reduce((prev, curr) =>
                  (curr.hp / curr.maxHp) < (prev.hp / prev.maxHp) ? curr : prev
              );
          }
          if (target) {
              const healAmount = Math.max(1, Math.round(target.maxHp * 0.35));
              const result = EffectSystem.apply('hp_heal', healAmount, summoner, target, {
                  rng: this.rng,
                  progressionSystem: ProgressionSystem
              });
              if (result) {
                  result.animation = 'healing_sparkle';
                  result.msg = `  ${target.name} heals ${result.value} HP.`;
                  events.push(result);
              }
              if (target.isStateAffected?.('weakened')) {
                  target.removeState('weakened');
                  events.push({
                      type: 'state_remove',
                      target,
                      status: 'weakened',
                      msg: `  ${target.name} is no longer Weakened.`
                  });
              }
          }
      } else if (order.id === 'ward') {
          for (const member of livingAllies) {
              member.addState?.('ward');
              events.push({
                  type: 'status',
                  target: member,
                  status: 'ward',
                  msg: `  ${member.name} is shielded by Ward!`
              });
          }
      } else if (order.id === 'focus') {
          const creatures = livingAllies.filter(m => m.role !== 'Summoner');
          for (const member of creatures) {
              member.addState?.('focus');
              events.push({
                  type: 'status',
                  target: member,
                  status: 'focus',
                  msg: `  ${member.name} is Focused!`
              });
          }
          const livingEnemies = (state.participants?.enemies || []).filter(e => e.hp > 0);
          if (livingEnemies.length > 0 && Array.isArray(state.turnQueue)) {
              const weakest = livingEnemies.reduce((prev, curr) => curr.hp < prev.hp ? curr : prev);
              let retargeted = 0;
              for (const entry of state.turnQueue) {
                  if (entry.isEnemy || !entry.action) continue;
                  const skill = (entry.action.skillId ? this._getSkill(entry.action.skillId) : null) || entry.action.item || null;
                  const isSingleTarget = !skill?.target?.includes('all-');
                  const isOffensive = !!skill?.effects?.some(e => e.type === 'hp_damage' || e.type === 'hp_drain');
                  if (isSingleTarget && isOffensive) {
                      entry.action.target = weakest;
                      retargeted++;
                  }
              }
              if (retargeted > 0) {
                  events.push({
                      type: 'retarget',
                      target: weakest,
                      msg: `  Allies focus fire on ${weakest.name}!`
                  });
              }
          }
      }

      return { ok: true, order, events };
  }

  /**
   * Executes an action.
   * @param {BattleState} state
   * @param {Object} action
   * @returns {Array} List of events.
   */
  executeAction(state, action) {
      if (!action) return [];
      const events = [];
      const { subject } = action;
      let { target } = action;

      if (!subject || subject.hp <= 0) return [];

      // Check restricting states (e.g., Sleep / Dead with restriction >= 4)
      if (Array.isArray(subject.states)) {
          const restricting = subject.states.find(s => {
              const def = this._getState(s.id);
              return def && (def.restriction || 0) >= 4;
          });
          if (restricting) {
              const def = this._getState(restricting.id);
              const stateName = def?.name || restricting.id;
              events.push({
                  type: 'restricted',
                  battler: subject,
                  state: stateName,
                  msg: `${subject.name} cannot act (${stateName})!`
              });
              return events;
          }
      }

      // Re-targeting logic
      const scope = action.item?.target || 'enemy';
      const needsRetarget = scope.includes('dead')
          ? (!target || target.hp > 0)
          : (!target || target.hp <= 0);
      if (needsRetarget) {
           const targets = this._getValidTargets(state, subject, scope);

           if (targets.length > 0) {
               target = targets[randInt(0, targets.length - 1, this.rng)];
               action.target = target;
           } else {
               return []; // Fizzle
           }
      }

      if (action.skillId) {
           this._executeSkill(state, action, events);
      } else if (action.itemId) {
           this._executeItem(state, action, events);
      }

      this._checkBattleEnd(state, events);
      return events;
  }

  _executeSkill(state, action, events) {
      const battler = action.subject;
      const skill = action.item || this._getSkill(action.skillId);

      if (!skill) return;

      const skillName = skill.element ? `${elementToAscii(skill.element)}${skill.name}` : skill.name;
      events.push({ type: 'use_skill', battler, skillName, msg: `${battler.name} uses ${skillName}!` });

      let boost = 1;
      // Element Boost (Self)
      if (skill.element && battler.elements.includes(skill.element)) {
          boost += 0.25;
      }

      const targets = skill.target?.includes('all-')
          ? this._getValidTargets(state, battler, skill.target)
          : [action.target];
      for (const target of targets) {
          this._applySkillEffects(state, skill, battler, target, boost, events);
          if (target.actorData?.phases && target.hp > 0) {
              const phase = this._advancePhase(target);
              if (phase?.line) events.push({ type: 'phase', battler: target, msg: phase.line });
          }
      }
  }

  _getRowRole(state, battler) {
      if (!battler || battler.isEnemy || battler.role === 'Summoner') return 'neutral';
      const slots = state?.participants?.party?.slots;
      if (!Array.isArray(slots)) return 'neutral';
      const slotIdx = slots.indexOf(battler);
      if (slotIdx === 0 || slotIdx === 1) return 'front';
      if (slotIdx === 2 || slotIdx === 3) return 'back';
      return 'neutral';
  }

  _removeWakeOnDamageStates(target, events) {
      if (!Array.isArray(target.states) || target.hp <= 0) return;
      const toRemove = target.states
          .map(s => s.id)
          .filter(id => this._getState(id)?.removeAtDamage);
      for (const id of toRemove) {
          target.removeState(id);
          const def = this._getState(id);
          events.push({
              type: 'state_remove',
              target,
              status: id,
              msg: `  ${target.name}'s ${def?.name || id} broke!`
          });
      }
  }

  _applySkillEffects(state, skill, battler, target, boost, events) {
      const hasOffensive = skill.effects.some(e => e.type === 'hp_damage' || e.type === 'hp_drain');

      // Evasion (EVA) check for offensive skills targeting another battler
      if (hasOffensive && target !== battler) {
          const eva = target.getPassiveValue?.('EVA') || 0;
          if (eva > 0 && random(this.rng) < eva) {
              events.push({
                  type: 'miss',
                  battler,
                  target,
                  msg: `  ${target.name} evades the attack!`
              });
              return;
          }
      }

      // Element Multiplier (Target)
      let elementMult = 1.0;
      if (skill.element) {
          elementMult = this._elementMultiplier([skill.element], target.elements);
      }

      // Row modifiers (Front: +15% deal / +15% taken, Back: -15% deal / -15% taken)
      const atkRow = this._getRowRole(state, battler);
      const defRow = this._getRowRole(state, target);
      const atkRowMult = atkRow === 'front' ? 1.15 : (atkRow === 'back' ? 0.85 : 1.0);
      const defRowMult = defRow === 'front' ? 1.15 : (defRow === 'back' ? 0.85 : 1.0);

      // DEF mitigation (default DEF is 10 -> 1.0x)
      const defVal = typeof target.def === 'number' ? target.def : 10;
      const defMult = 10 / Math.max(1, defVal);

      // Critical Hit (CRI) check once per offensive skill execution against this target
      let isCritical = false;
      if (hasOffensive && target !== battler) {
          const cri = battler.getPassiveValue?.('CRI') || 0;
          if (cri > 0 && random(this.rng) < cri) {
              isCritical = true;
          }
      }
      const critMult = isCritical ? 1.5 : 1.0;

      skill.effects.forEach((effect) => {
          const context = { boost };
          if (effect.type === 'hp_damage' || effect.type === 'hp_drain') {
               context.boost = (context.boost || 1) * elementMult * atkRowMult * defRowMult * defMult * critMult;
          }

          let effectKey = effect.type;
          let effectValue = effect.formula || effect.value;

          if (effect.type === 'add_status') {
               effectValue = { id: effect.status, chance: effect.chance };
          }

          const result = EffectSystem.apply(effectKey, effectValue, battler, target, {
              ...context,
              rng: this.rng,
              progressionSystem: ProgressionSystem
          });

          if (result) {
               if (result.type === 'damage') {
                   if (isCritical) {
                       result.isCritical = true;
                       result.msg = `  CRITICAL! ${target.name} takes ${result.value} damage!`;
                   } else {
                       result.msg = `  ${target.name} takes ${result.value} damage.`;
                   }
               } else if (result.type === 'heal') {
                   result.msg = `  ${target.name} heals ${result.value} HP.`;
               } else if (result.type === 'hp_drain') {
                   if (isCritical) result.isCritical = true;
                   result.msg = `  ${battler.name} drains ${result.value} HP from ${target.name}.`;
               } else if (result.type === 'status') {
                    result.msg = `  ${target.name} is afflicted with ${result.status}.`;
               }
               events.push(result);

               if ((result.type === 'damage' || result.type === 'hp_drain') && result.value > 0) {
                   this._removeWakeOnDamageStates(target, events);
               }
          }
      });
  }

  _executeItem(state, action, events) {
      const item = action.item || this._getItem(action.itemId);
      if (!item) return;

      const results = useConsumableItem({
          party: state.participants.party,
          subject: action.subject,
          item,
          target: action.target,
          rng: this.rng,
          progressionSystem: ProgressionSystem
      });
      events.push(...results);
  }

  _elementMultiplier(attackerElements, defenderElements) {
      return calculateElementMultiplier(attackerElements, defenderElements, this._getElements());
  }

  /**
   * Computes party flee chance including passive bonuses.
   * @param {Object} party
   * @returns {number} Clamped probability [0, 1].
   */
  static getFleeChance(party) {
      let baseChance = 0.5;
      if (party?.members) {
          party.members.forEach((member) => {
              baseChance += member.getPassiveValue?.("FLEE_CHANCE_BONUS") || 0;
          });
      }
      return Math.max(0, Math.min(1, baseChance));
  }

  /**
   * Applies battle-start passives (e.g., BATTLE_START_DAMAGE) through EffectSystem.
   * @param {BattleState} state
   * @returns {Array} Events generated.
   */
  applyBattleStartPassives(state) {
      const events = [];
      const party = state?.participants?.party;
      const enemies = state?.participants?.enemies || [];
      if (!party?.members) return events;

      party.members.forEach((member) => {
          if (member.hp > 0) {
              const damage = member.getPassiveValue?.("BATTLE_START_DAMAGE") || 0;
              if (damage > 0) {
                  const target = enemies.find((e) => e.hp > 0);
                  if (target) {
                      const result = EffectSystem.apply('hp_damage', damage, member, target, { rng: this.rng });
                      if (result) {
                          result.battler = member;
                          result.msg = `[Passive] ${member.name} hits ${target.name} for ${result.value}.`;
                          events.push(result);
                      }
                  }
              }
          }
      });

      this._checkBattleEnd(state, events);
      return events;
  }

  /**
   * Resolves a flee attempt inside the engine.
   * @param {BattleState} state
   * @returns {{ escaped: boolean, msg: string }}
   */
  attemptFlee(state) {
      const escaped = random(this.rng) < BattleSystem.getFleeChance(state?.participants?.party);
      if (escaped && state) {
          state.result = { outcome: 'fled' };
          return { escaped: true, msg: "[Battle] You successfully fled!" };
      }
      return { escaped: false, msg: "You failed to flee!" };
  }

  /**
   * Calculates victory gold, XP, and item drops.
   * @param {BattleState} state
   * @param {Array} [itemsData]
   * @returns {{ totalGold: number, totalXp: number, droppedItems: Array }}
   */
  calculateRewards(state, itemsData = null) {
      const enemies = state?.participants?.enemies || [];
      const party = state?.participants?.party;
      const items = itemsData || this._getItems();

      let totalGold = enemies.reduce((sum, e) => sum + (e.gold || 0), 0);
      const totalXp = enemies.reduce((sum, e) => sum + probabilisticRound(e.level * (e.expGrowth * 0.5) + 8, this.rng), 0);

      if (party?.activeMembers) {
          party.activeMembers.forEach((m) => {
              if (m.hp > 0) {
                  const goldBonus = m.getPassiveValue?.("GOLD_DIGGER") || 0;
                  if (goldBonus > 0) totalGold += goldBonus;
              }
          });
      }

      const droppedItems = [];
      enemies.forEach((e) => {
          if (e.actorData?.drops) {
              e.actorData.drops.forEach((drop) => {
                  if (random(this.rng) < drop.chance) {
                      const item = items.find(i => i.id === drop.itemId);
                      if (item) droppedItems.push({ ...item });
                  }
              });
          }
      });

      return { totalGold, totalXp, droppedItems };
  }

  /**
   * Applies victory rewards and post-battle passives to the party.
   * @param {BattleState} state
   * @param {{ totalGold: number, totalXp: number, droppedItems: Array }} rewards
   * @returns {{ levelUps: Array, passiveMessages: string[] }}
   */
  claimVictoryRewards(state, rewards) {
      const party = state?.participants?.party;
      const { totalGold, totalXp, droppedItems } = rewards;
      const levelUps = [];
      const passiveMessages = [];

      if (!party) return { levelUps, passiveMessages };

      const living = (party.activeMembers || []).filter((p) => p.hp > 0);
      const share = living.length > 0 ? Math.max(1, totalXp / living.length) : 0;
      living.forEach((m) => {
          const result = ProgressionSystem.gainXp(m, share, this.rng);
          if (result.leveledUp) levelUps.push({ member: m, ...result });
      });

      const reserveShare = Math.max(1, totalXp / 20);
      (party.reserveMembers || []).forEach((m) => {
          if (m.hp > 0) ProgressionSystem.gainXp(m, reserveShare, this.rng);
      });

      party.gold += totalGold;
      if (Array.isArray(droppedItems)) {
          droppedItems.forEach((item) => party.inventory.push({ ...item }));
      }

      (party.members || []).forEach((member) => {
          if (member.hp > 0) {
              const heal = member.getPassiveValue?.("POST_BATTLE_HEAL") || 0;
              if (heal > 0) {
                  party.members.forEach((m) => {
                      if (m.hp > 0) {
                          EffectSystem.apply('hp_heal', heal, member, m, { rng: this.rng });
                      }
                  });
                  passiveMessages.push(`[Passive] ${member.name} heals the party for ${heal} HP.`);
              }
          }
      });

      return { levelUps, passiveMessages };
  }

  _checkBattleEnd(state, events) {
    const enemies = state.participants.enemies || [];
    // activeMembers includes Summoner now
    const summoner = state.participants.party.summoner; // Still exists as getter
    const summonerAlive = summoner ? summoner.hp > 0 : true;

    const anyEnemyAlive = enemies.some((e) => e.hp > 0);

    if (!summonerAlive) {
        state.result = { outcome: 'defeat' };
        events.push({ type: "end", result: "defeat", msg: "The Commander has fallen!" });
    } else if (!anyEnemyAlive) {
        state.result = { outcome: 'victory' };
        events.push({ type: "end", result: "victory", msg: "Victory!" });
    }
  }
}
