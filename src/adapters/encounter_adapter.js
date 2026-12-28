import { Game_Battler } from "../objects/battler.js";
import { randInt, pickWeighted, rng } from "../core/utils.js";
import { Registry } from "../engine/data/registry.js";

const MAX_ECHO_LEVEL = 8;

/**
 * Adapter to generate Game_Battler instances from encounter data.
 * Bridges the gap between pure Engine data and Legacy Game Objects.
 */
export class EncounterAdapter {
    /**
     * Generates a list of enemy battlers for a given floor/encounter.
     * @param {Object} mapFloor - The floor data object.
     * @param {Object|string} encounterData - Specific encounter ID or config.
     * @param {number} depth - Dungeon depth.
     * @param {Object} _dataManager - Optional content loader fallback.
     * @param {{ rng?: import("../core/rng.js").RNG, content?: Object }} [options={}]
     * @returns {Array<Game_Battler>} List of enemy instances.
     */
    static generateEnemies(mapFloor, encounterData, depth, _dataManager, options = {}) {
        const enemies = [];
        const r = options.rng || rng;
        // Prefer session content catalog, then global Registry, then dataManager fallback
        const actors = options.content?.get?.('actors') || Registry.get('actors') || (_dataManager ? _dataManager.actors : []);

        if (!actors || actors.length === 0) return [];

        if (encounterData) {
            // Specific Encounter (Boss or Fixed)
            let encId = typeof encounterData === 'string' ? encounterData : encounterData.id;

            if (encId) {
                 const maxEnemies = 3;
                 const enemyCount = (encounterData.count) ? encounterData.count : randInt(1, maxEnemies, r);
                 const tpl = actors.find(a => a.id === encId);
                 if (tpl) {
                     // If it's a boss (role='Boss'), just 1.
                     const count = (tpl.role === 'Boss') ? 1 : enemyCount;
                     for (let i = 0; i < count; i++) {
                         enemies.push(new Game_Battler(tpl, depth, true));
                     }
                 }
                 // A creature kept below by an earlier run. Capped so a long run cannot make the next one hopeless.
                 const echo = encounterData.echo && actors.find(a => a.id === encounterData.echo.id);
                 if (echo) {
                     const level = Math.min(encounterData.echo.level, MAX_ECHO_LEVEL);
                     enemies.push(new Game_Battler({ ...echo, name: encounterData.echo.name, level, drops: [] }, level, true));
                 }
            } else if (Array.isArray(encounterData)) {
                encounterData.forEach(eConfig => {
                     const tpl = actors.find(a => a.id === eConfig.id);
                     if (tpl) enemies.push(new Game_Battler(tpl, depth, true));
                });
            }
        } else {
            // Random Encounter from Floor Table
            if (mapFloor.encounters && mapFloor.encounters.length > 0) {
                const maxEnemies = 3;
                // Scene_Battle used logic: if floorIndex === 0 ? 2 : 3.
                // We'll approximate or let caller handle count.
                const enemyCount = randInt(1, maxEnemies, r);
                for (let i = 0; i < enemyCount; i++) {
                    const encounter = pickWeighted(mapFloor.encounters, r);
                    if (encounter) {
                        const tpl = actors.find(a => a.id === encounter.id);
                        if (tpl) {
                            enemies.push(new Game_Battler(tpl, depth, true));
                        } else {
                            // Fallback
                            const ordinary = actors.filter(a => a.role !== 'Boss' && a.role !== 'Summoner' && a.role !== 'None');
                            const pool = ordinary.length > 0 ? ordinary : actors;
                            const randomTpl = pool[randInt(0, pool.length - 1, r)];
                            enemies.push(new Game_Battler(randomTpl, depth, true));
                        }
                    }
                }
            } else {
                // Fallback: Random from all ordinary actors
                const ordinary = actors.filter(a => a.role !== 'Boss' && a.role !== 'Summoner' && a.role !== 'None');
                const pool = ordinary.length > 0 ? ordinary : actors;
                const maxEnemies = 2;
                const enemyCount = randInt(1, maxEnemies, r);
                for (let i = 0; i < enemyCount; i++) {
                  const tpl = pool[randInt(0, pool.length - 1, r)];
                  enemies.push(new Game_Battler(tpl, depth, true));
                }
            }
        }

        return enemies;
    }
}
