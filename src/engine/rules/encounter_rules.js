import { Game_Battler } from "../../objects/battler.js";
import { random, rng } from "../../core/utils.js";

/**
 * @namespace EncounterRules
 * @description Pure functions for encounter logic like initiative.
 */
export const EncounterRules = {

    /**
     * Determines initiative and returns flags.
     * @param {import("../../objects/party.js").Game_Party} party
     * @param {Object} eventData - The event data containing encounter info.
     * @param {Array} actors - The list of actor data definitions.
     * @param {import("../../core/rng.js").RNG} [rngInstance=rng] - Optional session RNG instance.
     * @returns {Object} An object containing initiative flags (isSneakAttack, hidden, isPlayerFirstStrike).
     */
    determineInitiative(party, eventData, actors = [], rngInstance = rng) {
        const result = {};
        if (!party || !eventData) return result;

        // Player Initiative
        const partyInitChance = party.members.reduce((sum, m) => sum + m.getPassiveValue("INITIATIVE"), 0);

        // Enemy Initiative
        let enemyInitChance = 0;


        const enc = eventData.encounterData;
        const enemyIds = Array.isArray(enc?.enemies)
            ? enc.enemies
            : (enc?.id ? [enc.id] : []);
        enemyIds.forEach(enemyId => {
            const enemyActorData = actors.find(actor => actor.id === enemyId);
            if (enemyActorData) {
                const tempEnemyBattler = new Game_Battler(enemyActorData);
                enemyInitChance += tempEnemyBattler.getPassiveValue("INITIATIVE");
            }
        });

        // Rear Guard negates enemy initiative (fixed back-row slots 2 and 3)
        const backRow = party.slots ? [party.slots[2], party.slots[3]].filter(Boolean) : [];
        const hasRearGuard = backRow.some(m => m.hp > 0 && m.getPassiveValue("REAR_GUARD") > 0);
        if (hasRearGuard) {
            enemyInitChance = 0;
        }

        let partyWins = false;
        let enemyWins = false;

        if (partyInitChance > 0 && enemyInitChance > 0) {
            const totalInit = partyInitChance + enemyInitChance;
            if (random(rngInstance) < partyInitChance / totalInit) {
                partyWins = true;
            } else {
                enemyWins = true;
            }
        } else if (partyInitChance > 0) {
            if (random(rngInstance) < partyInitChance) {
                partyWins = true;
            }
        } else if (enemyInitChance > 0) {
            if (random(rngInstance) < enemyInitChance) {
                enemyWins = true;
            }
        }

        if (enemyWins) {
            result.isSneakAttack = true;
            result.hidden = true;
        } else if (partyWins) {
            result.isPlayerFirstStrike = true;
        }

        return result;
    }
};
