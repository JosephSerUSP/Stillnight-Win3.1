/**
 * Pure cross-run Bestiary / Creature Codex rules.
 * Operates on plain `{ [actorId]: { seen, defeated, recruited, firstSeenAt } }` maps
 * without mutating input objects.
 */

function cloneCodex(codex) {
    const next = {};
    if (codex && typeof codex === 'object') {
        for (const [id, entry] of Object.entries(codex)) {
            if (!entry || typeof entry !== 'object') continue;
            next[id] = {
                seen: Number(entry.seen) || 0,
                defeated: Number(entry.defeated) || 0,
                recruited: Number(entry.recruited) || 0,
                firstSeenAt: entry.firstSeenAt ?? null
            };
        }
    }
    return next;
}

function ensureEntry(next, actorId, now) {
    if (!next[actorId]) {
        next[actorId] = { seen: 0, defeated: 0, recruited: 0, firstSeenAt: now };
    } else if (!next[actorId].firstSeenAt) {
        next[actorId].firstSeenAt = now;
    }
    return next[actorId];
}

export function recordEncounter(codex, actorIds, now = Date.now()) {
    const next = cloneCodex(codex);
    for (const id of actorIds || []) {
        if (!id || typeof id !== 'string') continue;
        const entry = ensureEntry(next, id, now);
        entry.seen += 1;
    }
    return next;
}

export function recordDefeat(codex, actorIds, now = Date.now()) {
    const next = cloneCodex(codex);
    for (const id of actorIds || []) {
        if (!id || typeof id !== 'string') continue;
        const entry = ensureEntry(next, id, now);
        entry.defeated += 1;
        if (entry.seen < 1) entry.seen = 1;
    }
    return next;
}

export function recordRecruit(codex, actorId, now = Date.now()) {
    const next = cloneCodex(codex);
    if (!actorId || typeof actorId !== 'string') return next;
    const entry = ensureEntry(next, actorId, now);
    entry.recruited += 1;
    if (entry.seen < 1) entry.seen = 1;
    return next;
}

export function summarizeBestiary(codex, actors = []) {
    const list = (actors || []).filter(a => a && a.role !== 'Summoner');
    let discoveredCount = 0;
    for (const actor of list) {
        const entry = codex?.[actor.id];
        if (entry && (entry.seen > 0 || entry.defeated > 0 || entry.recruited > 0)) {
            discoveredCount += 1;
        }
    }
    return {
        discoveredCount,
        totalCount: list.length
    };
}
