import { summarizeBestiary } from "../../engine/rules/bestiary.js";

function isDiscovered(codex, actorId) {
    const rec = codex?.[actorId];
    return !!rec && ((Number(rec.seen) || 0) > 0 || (Number(rec.defeated) || 0) > 0 || (Number(rec.recruited) || 0) > 0);
}

function formatEvo(actor, evo, codex, itemsList) {
    const name = actor && isDiscovered(codex, actor.id) ? actor.name : '???';
    const reqs = [];
    if (evo.level) reqs.push(`Lv.${evo.level}`);
    if (evo.item) {
        const item = itemsList.find(i => i.id === evo.item);
        reqs.push(item?.name || evo.item);
    }
    return reqs.length ? `${name} (${reqs.join(', ')})` : name;
}

/**
 * Projects the persistent Bestiary codex against authored actor definitions.
 */
export function selectBestiary(codex, dataManager) {
    const actors = (dataManager?.actors || []).filter(a => a && a.role !== 'Summoner');
    const actorById = new Map(actors.map(a => [a.id, a]));
    const skillsMap = dataManager?.skills || {};
    const passivesMap = dataManager?.passives || {};
    const elementsMap = dataManager?.elements || {};
    const itemsList = dataManager?.items || [];
    const { discoveredCount, totalCount } = summarizeBestiary(codex, actors);

    // Build reverse evolution lookup (targetId -> [{ baseActor, evo }])
    const reverseEvos = new Map();
    for (const actor of actors) {
        for (const evo of actor.evolutions || []) {
            if (!evo?.evolvesTo) continue;
            if (!reverseEvos.has(evo.evolvesTo)) reverseEvos.set(evo.evolvesTo, []);
            reverseEvos.get(evo.evolvesTo).push({ baseActor: actor, evo });
        }
    }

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

        const elements = Array.isArray(actor.elements) ? actor.elements.slice() : [];
        const strengthSet = new Set();
        const weaknessSet = new Set();
        for (const el of elements) {
            const def = elementsMap[el];
            if (!def) continue;
            for (const s of def.strong || []) strengthSet.add(s);
            for (const w of def.weak || []) weaknessSet.add(w);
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
        const evolvesTo = (actor.evolutions || [])
            .filter(evo => evo?.evolvesTo)
            .map(evo => formatEvo(actorById.get(evo.evolvesTo), evo, codex, itemsList));
        const evolvesFrom = (reverseEvos.get(actor.id) || [])
            .map(({ baseActor, evo }) => formatEvo(baseActor, evo, codex, itemsList));

        return {
            id: actor.id,
            name: actor.name,
            discovered: true,
            role: actor.role || 'Creature',
            spriteKey: actor.spriteKey || 'egg',
            elements,
            strengths: [...strengthSet].sort(),
            weaknesses: [...weaknessSet].sort(),
            evolvesFrom,
            evolvesTo,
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
