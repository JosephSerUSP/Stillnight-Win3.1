/**
 * What happened during one run. The epilogue and the chronicle are written from this.
 */
export class RunRecord {
    constructor() {
        // Identifies the run across saves, so reloading and finishing again replaces its chronicle entry.
        // Math.random keeps the seeded gameplay RNG untouched.
        this.id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        this.steps = 0;
        this.battlesWon = 0;
        this.sacrificed = 0;
        /** @type {Array<{actorId: string, name: string, level: number, spriteKey: string}>} */
        this.fallen = [];
        /** @type {null|'victory'|'defeat'} */
        this.outcome = null;
    }
}
