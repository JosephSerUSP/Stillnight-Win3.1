import { ProgressionSystem } from "../../engine/systems/progression.js";
import { BattleSystem } from "../../engine/systems/battle.js";
import { Registry } from "../../engine/data/registry.js";

// Helper: Calculate XP Percent
function calculateXpPercent(level, expGrowth, currentXp) {
    const xpNeeded = ProgressionSystem.xpNeeded(level, expGrowth);
    if (!xpNeeded) return 0; // Max level or invalid
    return Math.min(100, Math.max(0, ((currentXp || 0) / xpNeeded) * 100));
}

export function selectBattlerView(battler, index, type, partyInstance, battleManager, floorDepth = 1) {
    if (!battler || battler.hidden) return null;

    const isEnemy = type === 'enemy';
    const isSummoner = type === 'summoner';

    // Evolution Status
    let evoStatus = 'NONE';
    if (!isEnemy && partyInstance) {
         const status = ProgressionSystem.getEvolutionStatus(battler, partyInstance.inventory || [], floorDepth, partyInstance.gold || 0);
         evoStatus = status.status;
    }

    // Active status effects
    const states = (battler.states || []).map(s => {
        const def = Registry.getState(s.id);
        return {
            id: s.id,
            name: def?.name || s.id,
            turns: s.turns ?? 0,
            restricted: (def?.restriction || 0) >= 4
        };
    });

    // Action Preview
    let actionPreview = null;
    if (!isSummoner && battleManager) {
         const planned = battleManager.getPlannedAction(battler);
         if (planned && planned.target) {
            const isActorEnemy = isEnemy;
            const isTargetEnemy = battleManager.enemies.includes(planned.target);

            // Create a minimal view for the target (just what's needed for the label)
            const targetView = {
                name: planned.target.name,
                level: planned.target.level,
                elements: planned.target.elements,
            };

            const actionName = planned.actionName || 'Action';

            actionPreview = {
                actionName: actionName,
                target: targetView,
                hitsAll: planned.hitsAll === true,
                isOppositeTeam: (isActorEnemy !== isTargetEnemy),
                turnOrder: planned.turnOrder || null,
                skillElement: planned.skillElement || null,
                elementMultiplier: planned.elementMultiplier ?? 1.0
            };
         }
    }

    return {
        id: isEnemy ? `battler-enemy-${index}` : (isSummoner ? 'battler-summoner' : `battler-party-${index}`),
        // Basic Stats
        name: battler.name,
        level: battler.level,
        hp: battler.hp,
        maxHp: battler.maxHp,
        mp: battler.mp,
        maxMp: battler.maxMp,
        xp: battler.xp,
        expGrowth: battler.expGrowth,
        xpPercent: calculateXpPercent(battler.level, battler.expGrowth, battler.xp),

        // Visuals
        spriteKey: battler.spriteKey,
        elements: battler.elements,

        // Equipment (for tooltip/display)
        equipmentItem: battler.equipmentItem ? { name: battler.equipmentItem.name, description: battler.equipmentItem.description } : null,

        // Meta / Tactical
        role: battler.role,
        row: type === 'party' ? (index <= 1 ? 'Front' : 'Back') : null,
        states,
        evolutionStatus: evoStatus,
        actionPreview: actionPreview,

        // Source reference (Opaque to the View, used for linking back to Logic if needed)
        source: battler,

        // Layout context
        index,
        type,
        isEnemy,
        isSummoner
    };
}

export function selectBattleScreen(party, enemies, battleManager, floorDepth = 1) {
    const enemyViews = enemies.map((e, i) => selectBattlerView(e, i, 'enemy', null, battleManager, floorDepth));

    // Party members (0-3)
    const partyViewsFull = party.slots.slice(0, 4).map((p, i) => {
        if (!p) return null;
        return selectBattlerView(p, i, 'party', party, battleManager, floorDepth);
    });

    const summonerView = party.slots[4] ? selectBattlerView(party.slots[4], 4, 'summoner', party, battleManager, floorDepth) : null;

    return {
        enemies: enemyViews,
        party: partyViewsFull,
        summoner: summonerView,
        round: battleManager?.round || 1,
        fleeChance: BattleSystem.getFleeChance(party),
        isSneakAttack: !!battleManager?.isSneakAttack,
        isPlayerFirstStrike: !!battleManager?.state?.isPlayerFirstStrike,
        isBossBattle: !!battleManager?.state?.isBossBattle
    };
}
