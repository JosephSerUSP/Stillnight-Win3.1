export const WARDEN_EVENT = 'eternal_warden';
const MAX_ENTRIES = 50;

/** Adds a finished run, newest first. A run that was reloaded and finished again keeps one entry. */
export function addToChronicle(entries, entry) {
    return [entry, ...entries.filter(other => other.id !== entry.id)].slice(0, MAX_ENTRIES);
}

/** The creature that stayed below after the latest victory, or null. */
export function latestKeeper(entries) {
    return entries.find(entry => entry.outcome === 'victory')?.keeper ?? null;
}

/**
 * Places the previous run's keeper beside the Warden. The result lives on the floor's own event,
 * so a checkpoint carries it and the authored event definition stays untouched.
 */
export function placeKeeper(exploration, keeper) {
    if (!keeper) return;
    for (const floor of exploration.floors) {
        const warden = floor.events.find(event => event.id === WARDEN_EVENT);
        if (!warden) continue;
        warden.encounterData = {
            ...warden.encounterData,
            echo: { id: keeper.actorId, name: `Echo of ${keeper.name}`, level: keeper.level }
        };
        const [opening, ...rest] = warden.scripts.onEnter;
        warden.scripts = {
            ...warden.scripts,
            onEnter: [{
                ...opening,
                text: `${opening.text}\n\nSomething waits beside the lantern. It was your ${keeper.name}, once. It does not seem to know you.`
            }, ...rest]
        };
    }
}
