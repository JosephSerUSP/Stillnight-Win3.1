// src/engine/rules/effects.js
import { evaluateFormula, probabilisticRound, random, rng } from "../../core/utils.js";

/**
 * Registry and executor for immediate action effects.
 * Pure logic version of EffectManager.
 */
export class EffectSystem {
    static handlers = {};
    static previewHandlers = {};

    /**
     * Registers an effect handler.
     * @param {string} key - The effect key (e.g., 'damage').
     * @param {Function} applyFn - Function(value, source, target, context) => result.
     * @param {Function} [previewFn] - Function(value, target, source) => string.
     */
    static register(key, applyFn, previewFn) {
        this.handlers[key] = applyFn;
        if (previewFn) {
            this.previewHandlers[key] = previewFn;
        }
    }

    /**
     * Applies an effect.
     * @param {string} key
     * @param {*} value
     * @param {*} source
     * @param {*} target
     * @param {*} context
     */
    static apply(key, value, source, target, context = {}) {
        const handler = this.handlers[key];
        if (!handler) {
            console.warn(`Unknown effect key: ${key}`);
            return null;
        }
        return handler(value, source, target, context);
    }

    /**
     * Gets a preview string.
     * @param {string} key
     * @param {*} value
     * @param {*} target
     * @param {*} source
     */
    static getPreview(key, value, target, source) {
        const handler = this.previewHandlers[key];
        if (handler) {
            return handler(value, target, source);
        }
        const evaluated = this._evaluate(value, target, source);
        return `${key}: ${evaluated}`;
    }

    static _evaluate(val, target, source) {
        if (typeof val === 'string') {
            return Math.round(evaluateFormula(val, source || {}, target));
        }
        return val;
    }
}

// ----------------------------------------------------------------------
// Effect Logic Implementation (Pure)
// ----------------------------------------------------------------------

EffectSystem.register('hp_heal',
    (val, source, target, context) => {
        let base = EffectSystem._evaluate(val, target, source);
        if (context.boost) base *= context.boost;
        let value = probabilisticRound(base, context.rng || rng);
        if (value < 1) value = 1;

        const oldHp = target.hp;
        // Mutation allowed for now as target is usually a Game_Battler object
        // In the future, this should return a state update object
        target.hp = Math.min(target.maxHp, target.hp + value);
        return {
            type: 'heal',
            value: target.hp - oldHp,
            hpBefore: oldHp,
            hpAfter: target.hp,
            animation: 'healing_sparkle',
            target
        };
    },
    (val, target, source) => {
        const value = EffectSystem._evaluate(val, target, source);
        const newHp = Math.min(target.maxHp, target.hp + value);
        if (newHp !== target.hp) {
            return `HP: ${target.hp}/${target.maxHp} -> ${newHp}/${target.maxHp}`;
        }
        return null;
    }
);

EffectSystem.handlers['hp'] = EffectSystem.handlers['hp_heal'];
EffectSystem.previewHandlers['hp'] = EffectSystem.previewHandlers['hp_heal'];

EffectSystem.register('mp_heal',
    (val, source, target, context) => {
        let base = EffectSystem._evaluate(val, target, source);
        if (context.boost) base *= context.boost;
        let value = probabilisticRound(base, context.rng || rng);
        if (value < 1) value = 1;

        const maxMp = target.maxMp || 0;
        const oldMp = target.mp || 0;
        target.mp = Math.min(maxMp, oldMp + value);
        return { type: 'mp_heal', value: target.mp - oldMp, target };
    },
    (val, target, source) => {
        const maxMp = target.maxMp || 0;
        if (maxMp <= 0) return null;
        const value = EffectSystem._evaluate(val, target, source);
        const oldMp = target.mp || 0;
        const newMp = Math.min(maxMp, oldMp + value);
        if (newMp !== oldMp) {
            return `MP: ${oldMp}/${maxMp} -> ${newMp}/${maxMp}`;
        }
        return null;
    }
);

EffectSystem.register('remove_status',
    (val, _source, target) => {
        const statusId = typeof val === 'object' ? val.id : val;
        if (!statusId || !target?.isStateAffected?.(statusId)) return null;
        target.removeState(statusId);
        return { type: 'state_remove', status: statusId, target };
    },
    (val) => {
        const statusId = typeof val === 'object' ? val.id : val;
        return statusId ? `Cures ${statusId}` : null;
    }
);

EffectSystem.register('maxHp',
    (val, source, target) => {
        const value = EffectSystem._evaluate(val, target, source);
        target.maxHp += value;
        target.hp += value;
        return { type: 'maxHp', value, target };
    },
    (val, target, source) => {
        const value = EffectSystem._evaluate(val, target, source);
        const newMax = target.maxHp + value;
        return `Max HP: ${target.maxHp} -> ${newMax}`;
    }
);

EffectSystem.register('hp_damage',
    (val, source, target, context) => {
        let base = EffectSystem._evaluate(val, target, source);
        if (context.boost) base *= context.boost;
        let value = probabilisticRound(base, context.rng || rng);
        if (value < 1) value = 1;

        const oldHp = target.hp;
        target.hp = Math.max(0, target.hp - value);
        return {
            type: 'damage',
            value: oldHp - target.hp,
            hpBefore: oldHp,
            hpAfter: target.hp,
            target
        };
    },
    (val, target, source) => {
        const value = EffectSystem._evaluate(val, target, source);
        return `Damage: ${value}`;
    }
);

EffectSystem.register('add_status',
    (val, source, target, context) => {
        const statusId = (typeof val === 'object') ? val.id : val;
        const baseChance = (typeof val === 'object' ? val.chance : 1) ?? 1;
        const chance = baseChance * (context.boost || 1);

        if (random(context.rng || rng) < chance) {
            target.addState(statusId);
            return { type: 'status', status: statusId, target };
        }
        return null;
    },
    (val) => {
        const id = (typeof val === 'object') ? val.id : val;
        return `Adds State: ${id}`;
    }
);

EffectSystem.register('hp_drain',
    (val, source, target, context) => {
        let base = EffectSystem._evaluate(val, target, source);
        if (context.boost) base *= context.boost;
        let value = probabilisticRound(base, context.rng || rng);
        if (value < 1) value = 1;

        const hpBeforeTarget = target.hp;
        target.hp = Math.max(0, target.hp - value);
        const damageDealt = hpBeforeTarget - target.hp;

        let hpBeforeSource = 0;
        let hpAfterSource = 0;
        if (source && typeof source.hp === 'number') {
            hpBeforeSource = source.hp;
            source.hp = Math.min(source.maxHp, source.hp + damageDealt);
            hpAfterSource = source.hp;
        }

        return {
            type: 'hp_drain',
            value: damageDealt,
            target,
            source,
            hpBeforeTarget,
            hpAfterTarget: target.hp,
            hpBeforeSource,
            hpAfterSource
        };
    },
    (val, target, source) => {
         const value = EffectSystem._evaluate(val, target, source);
         return `Drains: ${value}`;
    }
);

// XP is manager-dependent, so we might need to inject the progression system or return an event
// For now, let's just return the event and let the Manager handle it, OR inject it.
// The pure way is to return { type: 'gain_xp', value } and let the system handle it.
EffectSystem.register('xp',
    (val, source, target, context = {}) => {
        const value = EffectSystem._evaluate(val, target, source);

        const progression = context.progressionSystem;
        if (progression && typeof progression.gainXp === 'function') {
            const result = progression.gainXp(target, value, context.rng);
            return { type: 'xp', value, result, target };
        }

        const applyXp = context.applyXp;
        if (applyXp && typeof applyXp === 'function') {
            const result = applyXp(target, value);
            return { type: 'xp', value, result, target };
        }

        // Fallback: emit intent for a higher layer to process
        return { type: 'xp', value, target, pending: true };
    },
    (val) => `XP: +${val}`
);

EffectSystem.register('recruit_egg',
    (val, source, target) => {
        return { type: 'recruit_egg', value: val, target };
    },
    () => "Hatches an egg"
);
