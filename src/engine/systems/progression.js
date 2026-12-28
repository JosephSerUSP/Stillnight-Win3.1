import { randInt, probabilisticRound, rng } from "../../core/utils.js";

/**
 * @class ProgressionSystem
 * @description Handles experience, leveling, and evolution logic.
 */
export class ProgressionSystem {

    /**
     * Calculates the XP needed for the next level.
     * @param {number} level - Current level.
     * @param {number} [growthRate=5] - XP growth rate.
     * @returns {number} XP needed.
     */
    static xpNeeded(level, growthRate = 5) {
        const lvl = level || 1;
        return Math.floor(lvl * (growthRate * 0.5) + 10);
    }

    /**
     * Adds XP to a battler and handles leveling.
     * @param {import("../../objects/battler.js").Game_Battler} battler - The battler.
     * @param {number} amount - XP amount.
     * @returns {Object} { leveledUp, hpGain, newLevel }
     */
    static gainXp(battler, amount, rngInstance = rng) {
        if (amount <= 0) return { leveledUp: false, hpGain: 0, newLevel: battler.level };

        if (battler.level === undefined) battler.level = 1;

        // Rate trait check requires accessing battler.traits
        const rate = battler.traits.filter(t => t.code === 'XP_RATE')
                                .reduce((acc, t) => acc * t.value, 1.0);

        const actualAmount = probabilisticRound(amount * rate, rngInstance);
        battler.xp = (battler.xp || 0) + actualAmount;
        let leveledUp = false;
        let totalHpGain = 0;

        while (battler.xp >= this.xpNeeded(battler.level, battler.expGrowth)) {
          battler.xp -= this.xpNeeded(battler.level, battler.expGrowth);
          battler.level++;
          const hpGain = randInt(2, 4, rngInstance);
          battler._baseMaxHp += hpGain;
          battler.hp = battler.maxHp;
          totalHpGain += hpGain;
          leveledUp = true;
        }

        if (battler.hp > battler.maxHp) battler.hp = battler.maxHp;

        return {
          leveledUp,
          hpGain: totalHpGain,
          newLevel: battler.level
        };
    }

    /**
     * Checks if a battler meets evolution criteria.
     * @param {import("../../objects/battler.js").Game_Battler} battler
     * @param {Array} inventory
     * @param {number} floorDepth
     * @param {number} gold
     * @returns {Object|null} Evolution definition or null.
     */
    static checkEvolution(battler, inventory = [], floorDepth = 0, gold = 0) {
        if (!battler.evolutions || battler.evolutions.length === 0) return null;

        for (const evo of battler.evolutions) {
            let eligible = true;
            if (evo.level && battler.level < evo.level) eligible = false;
            if (evo.item) {
                const hasItem = inventory.some(i => i.id === evo.item);
                if (!hasItem) eligible = false;
            }
            if (evo.floorDepth && floorDepth < evo.floorDepth) eligible = false;
            if (evo.gold && gold < evo.gold) eligible = false;

            if (eligible) return evo;
        }
        return null;
    }

    /**
     * Gets the evolution status.
     * @param {import("../../objects/battler.js").Game_Battler} battler
     * @param {Array} inventory
     * @param {number} floorDepth
     * @param {number} gold
     * @returns {Object} { status, evolution }
     */
    static getEvolutionStatus(battler, inventory = [], floorDepth = 0, gold = 0) {
          if (!battler.evolutions || battler.evolutions.length === 0) {
              return { status: 'NONE', evolution: null };
          }

          const eligible = this.checkEvolution(battler, inventory, floorDepth, gold);
          if (eligible) {
              return { status: 'AVAILABLE', evolution: eligible };
          }

          return { status: 'LOCKED', evolution: null };
    }

    /**
     * Grows a battler to a specific level (simulating leveling).
     * @param {import("../../objects/battler.js").Game_Battler} battler
     * @param {number} targetLevel
     */
    static growToLevel(battler, targetLevel, rngInstance = rng) {
        if (targetLevel <= battler.level) return;
        while (battler.level < targetLevel) {
            battler.xp = 0;
            battler.level++;
            const hpGain = randInt(2, 4, rngInstance);
            battler._baseMaxHp += hpGain;
        }
        battler.hp = battler.maxHp;
    }

    /**
     * Executes a party member evolution inside the engine.
     * @param {Object} party
     * @param {Object} member
     * @param {Object} nextBattler - Pre-constructed evolved battler instance.
     * @param {Object} evolutionData
     * @returns {{ ok: boolean, previousName?: string, evolved?: Object }}
     */
    static evolve(party, member, nextBattler, evolutionData = {}) {
        if (!party || !member || !nextBattler) return { ok: false };
        const slotIndex = party.slots.indexOf(member);
        if (slotIndex === -1) return { ok: false };

        if (evolutionData.item) {
            const idx = party.inventory.findIndex(i => i.id === evolutionData.item);
            if (idx === -1) return { ok: false };
            party.inventory.splice(idx, 1);
        }
        if (evolutionData.gold) {
            if (party.gold < evolutionData.gold) return { ok: false };
            party.gold -= evolutionData.gold;
        }

        const previousName = member.name;
        const currentSpeciesBase = member.actorData?.maxHp ?? member._baseMaxHp;
        const nextSpeciesBase = nextBattler.actorData?.maxHp ?? nextBattler._baseMaxHp;
        const newBaseMaxHp = member._baseMaxHp - currentSpeciesBase + nextSpeciesBase;

        nextBattler._baseMaxHp = Math.max(1, newBaseMaxHp);
        nextBattler.xp = member.xp;
        nextBattler.equipmentItem = member.equipmentItem;
        nextBattler.hp = nextBattler.maxHp;

        party.replaceMember(slotIndex, nextBattler);
        return { ok: true, previousName, evolved: nextBattler };
    }

    /**
     * Sacrifices a non-Summoner party member for gold.
     * @param {Object} party
     * @param {Object} member
     * @param {number} value
     * @returns {{ ok: boolean, name?: string, value?: number }}
     */
    static sacrifice(party, member, value) {
        if (!party || !member || member === party.summoner || member.role === 'Summoner') {
            return { ok: false };
        }
        if (!party.removeMember(member)) return { ok: false };
        const gold = Math.max(0, Number(value) || 0);
        party.gold += gold;
        return { ok: true, name: member.name, value: gold };
    }
}
