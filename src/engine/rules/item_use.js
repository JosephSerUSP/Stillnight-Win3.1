import { EffectSystem } from "./effects.js";
import { ProgressionSystem } from "../systems/progression.js";
import { rng } from "../../core/utils.js";

/**
 * Pure engine helper for executing a consumable item effect (both in battle and on the map).
 * Deducts one copy from the owning inventory, runs EffectSystem, and returns formatted events.
 * @param {Object} params
 * @param {Object|null} [params.party=null]
 * @param {Object|null} [params.subject=null]
 * @param {Object} params.item
 * @param {Object} params.target
 * @param {import("../../core/rng.js").RNG} [params.rng=rng]
 * @param {Object} [params.progressionSystem=ProgressionSystem]
 * @returns {Array<Object>}
 */
export function useConsumableItem({
    party = null,
    subject = null,
    item,
    target,
    rng: rngInstance = rng,
    progressionSystem = ProgressionSystem
}) {
    if (!item || item.type === 'equipment') return [];

    const isAllAlly = item.scope === 'all-ally';
    const targets = isAllAlly && Array.isArray(party?.members)
        ? party.members.filter(m => m && m.hp > 0)
        : (target && target.hp > 0 ? [target] : []);
    if (targets.length === 0) return [];

    const inv = party?.inventory ?? (Array.isArray(subject?.inventory) ? subject.inventory : null);
    if (inv) {
        let idx = inv.indexOf(item);
        if (idx === -1) idx = inv.findIndex(i => i.id === item.id);
        if (idx !== -1) inv.splice(idx, 1);
    }

    const subjectName = subject?.name || "Player";
    const events = [{
        type: 'use_item',
        battler: subject,
        itemName: item.name,
        item,
        msg: isAllAlly
            ? `${subjectName} uses ${item.name} on the party.`
            : `${subjectName} uses ${item.name} on ${targets[0].name}.`
    }];

    if (Array.isArray(item.effects)) {
        for (const currentTarget of targets) {
            for (const effect of item.effects) {
                const effectValue = effect.type === 'add_status'
                    ? { id: effect.status, chance: effect.chance }
                    : (effect.formula || effect.value);
                const result = EffectSystem.apply(effect.type, effectValue, subject || item, currentTarget, {
                    progressionSystem,
                    rng: rngInstance
                });

                if (!result) continue;
                if (!result.battler) result.battler = subject;

                if (!result.msg) {
                    if (result.type === 'heal') {
                        result.msg = `  ${currentTarget.name} heals ${result.value} HP.`;
                        result.animation = 'healing_sparkle';
                    } else if (result.type === 'mp_heal') {
                        result.msg = `  ${currentTarget.name} recovers ${result.value} MP.`;
                    } else if (result.type === 'state_remove') {
                        result.msg = `  ${currentTarget.name} is cured of ${result.status}.`;
                    } else if (result.type === 'damage') {
                        result.msg = `  ${currentTarget.name} takes ${result.value} damage.`;
                    } else if (result.type === 'status') {
                        result.msg = `  ${currentTarget.name} is afflicted with ${result.status}.`;
                    } else if (result.type === 'recruit_egg') {
                        result.msg = `  The egg hatches!`;
                    } else if (result.type === 'maxHp') {
                        result.msg = `  ${currentTarget.name}'s Max HP increased by ${result.value}.`;
                    } else if (result.type === 'xp') {
                        result.msg = `  ${currentTarget.name} gains ${result.value} XP.`;
                    }
                } else if (result.type === 'heal' && !result.animation) {
                    result.animation = 'healing_sparkle';
                }

                events.push(result);
            }
        }
    }

    return events;
}
