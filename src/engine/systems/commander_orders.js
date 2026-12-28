import { EffectSystem } from "../rules/effects.js";
import { ProgressionSystem } from "./progression.js";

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
 * Resolves a Commander tactical order spending Commander MP.
 * Pure engine helper invoked by BattleSystem.executeCommanderOrder().
 */
export function resolveCommanderOrder(battleSystem, state, orderId, options = {}) {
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

    const livingAllies = battleSystem._getPartyActive(state);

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
                rng: battleSystem.rng,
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
                const skill = (entry.action.skillId ? battleSystem._getSkill(entry.action.skillId) : null) || entry.action.item || null;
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
