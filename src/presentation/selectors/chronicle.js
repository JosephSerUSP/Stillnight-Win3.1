const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * @param {Object} entry - Chronicle entry for the run that just ended.
 * @param {Array<Object>} past - Entries for earlier runs.
 * @param {Object} endings - Authored epilogues.
 */
export function selectEpilogue(entry, past, endings) {
    const ending = endings[entry.outcome];
    return {
        title: ending.title,
        image: ending.image,
        music: ending.music,
        paragraphs: ending.beats.filter(beat => !beat.when || beat.when(entry, past)).map(beat => beat.text(entry)),
        members: [
            ...entry.survivors.map(member => ({
                ...member,
                fate: member.actorId === entry.keeper?.actorId && member.name === entry.keeper.name && member.level === entry.keeper.level
                    ? 'Stayed below' : 'Survived'
            })),
            ...entry.fallen.map(member => ({ ...member, fate: 'Fallen' }))
        ],
        stats: [
            plural(entry.steps, 'step'),
            `${plural(entry.battlesWon, 'battle')} won`,
            `${entry.gold} gold`
        ]
    };
}

export function selectChronicle(entries) {
    const wins = entries.filter(entry => entry.outcome === 'victory').length;
    return {
        summary: entries.length
            ? `${plural(entries.length, 'run')} finished. The lantern has changed hands ${wins === 1 ? 'once' : `${wins} times`}.`
            : "No run has ended yet.",
        rows: entries.map(entry => ({
            date: new Date(entry.endedAt).toLocaleDateString(),
            victory: entry.outcome === 'victory',
            result: entry.outcome === 'victory' ? 'Took the lantern' : `Fell to ${entry.cause ?? 'the dark'}`,
            floor: entry.floorTitle,
            detail: entry.keeper ? `${entry.keeper.name} Lv${entry.keeper.level} stayed` : `${entry.fallen.length} lost`
        }))
    };
}
