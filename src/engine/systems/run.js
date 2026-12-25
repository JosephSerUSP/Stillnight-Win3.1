const portraitOf = member => ({
    actorId: member.actorData?.id ?? member.id,
    name: member.name,
    level: member.level,
    spriteKey: member.spriteKey
});

/**
 * Keeps the run record and closes the run. Every way a run can end goes through finish().
 */
export const RunSystem = {
    recordStep(session) {
        session.record.steps++;
    },

    recordBattleWon(session) {
        session.record.battlesWon++;
    },

    recordSacrifice(session) {
        session.record.sacrificed++;
    },

    recordDeaths(session, deaths) {
        for (const { type, member } of deaths) {
            if (type === 'DEATH') session.record.fallen.push(portraitOf(member));
        }
    },

    /**
     * Ends the run once.
     * @param {Object} session
     * @param {'victory'|'defeat'} outcome
     * @param {string|null} [cause] - What brought the Commander down.
     * @returns {Object|null} A plain chronicle entry, or null if the run was already closed.
     */
    finish(session, outcome, cause = null) {
        const { record, exploration, party } = session;
        if (record.outcome) return null;
        record.outcome = outcome;
        exploration.runActive = false;

        const floor = exploration.floors[exploration.floorIndex];
        const creatures = party.members.filter(m => m !== party.summoner && m.hp > 0);
        const strongest = [...creatures].sort((a, b) => b.level - a.level || b.maxHp - a.maxHp)[0];
        return {
            id: record.id,
            outcome,
            cause,
            endedAt: Date.now(),
            floorTitle: floor.title,
            depth: floor.depth,
            steps: record.steps,
            battlesWon: record.battlesWon,
            sacrificed: record.sacrificed,
            gold: party.gold,
            fallen: record.fallen.map(member => ({ ...member })),
            survivors: creatures.map(portraitOf),
            keeper: outcome === 'victory' && strongest ? portraitOf(strongest) : null
        };
    }
};
