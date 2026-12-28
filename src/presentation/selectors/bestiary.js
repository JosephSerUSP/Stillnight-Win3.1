import { summarizeBestiary } from "../../engine/rules/bestiary.js";

/**
 * Projects the persistent Bestiary codex against authored actor definitions.
 */
export function selectBestiary(codex, dataManager) {
    const actors = (dataManager?.actors || []).filter(a => a && a.role !== 'Summoner');
    const skillsMap = dataManager?.skills || {};
    const passivesMap = dataManager?.passives || {};
    const itemsList = dataManager?.items || [];
    const { discoveredCount, totalCount } = summarizeBestiary(codex, actors);

    const entries = actors.map(actor => {
        const rec = codex?.[actor.id];
        const seen = Number(rec?.seen) || 0;
        const defeated = Number(rec?.defeated) || 0;
        const recruited = Number(rec?.recruited) || 0;
        const discovered = seen > 0 || defeated > 0 || recruited > 0;

        if (!discovered) {
            return {
                id: actor.id,
                name: '???',
                discovered: false,
                seen: 0,
                defeated: 0,
                recruited: 0
            };
        }

        const skills = (actor.skills || []).map(id => skillsMap[id]?.name || id);
        const passives = (actor.passives || []).map(p => {
            if (typeof p === 'string') return passivesMap[p]?.name || p;
            return p?.name || p?.id || '';
        }).filter(Boolean);
        const drops = (actor.drops || []).map(d => {
            const item = itemsList.find(i => i.id === d.itemId);
            return `${item?.name || d.itemId} (${Math.round((d.chance || 0) * 100)}%)`;
        });

        return {
            id: actor.id,
            name: actor.name,
            discovered: true,
            role: actor.role || 'Creature',
            spriteKey: actor.spriteKey || 'egg',
            elements: Array.isArray(actor.elements) ? actor.elements.slice() : [],
            maxHp: actor.maxHp || 0,
            flavor: actor.flavor || '',
            skills,
            passives,
            drops,
            seen,
            defeated,
            recruited
        };
    });

    return {
        summary: `${discoveredCount} / ${totalCount} creatures catalogued`,
        discoveredCount,
        totalCount,
        entries
    };
}
