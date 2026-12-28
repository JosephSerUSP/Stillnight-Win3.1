/**
 * @class RNG
 * @description A deterministic Pseudo-Random Number Generator (PRNG) using Mulberry32.
 */
export class RNG {
    /**
     * Creates a new RNG instance.
     * @param {number} seed - The initial seed.
     */
    constructor(seed = Date.now()) {
        this._seed = 0;
        this.state = 0;
        this.seed(seed);
    }

    /**
     * Resets the RNG with a new seed.
     * @param {number} seed
     */
    seed(seed) {
        const numeric = Number(seed);
        const normalized = Number.isFinite(numeric) ? (numeric | 0) : (Date.now() | 0);
        this._seed = normalized;
        this.state = normalized;
    }

    /**
     * Returns a serializable snapshot of the PRNG state.
     * @returns {{ seed: number, state: number }}
     */
    getState() {
        return { seed: this._seed, state: this.state };
    }

    /**
     * Restores a previously captured PRNG snapshot (or copies state from another RNG instance).
     * @param {{ seed?: number, state?: number }|RNG} saved
     */
    setState(saved) {
        const snap = typeof saved?.getState === 'function' ? saved.getState() : saved;
        if (!snap || typeof snap !== 'object') return false;
        const nextState = Number(snap.state);
        if (!Number.isFinite(nextState)) return false;
        const nextSeed = Number(snap.seed);
        this._seed = Number.isFinite(nextSeed) ? (nextSeed | 0) : (nextState | 0);
        this.state = nextState | 0;
        return true;
    }

    /**
     * Generates the next random floating-point number between 0 (inclusive) and 1 (exclusive).
     * @returns {number}
     */
    next() {
        let t = this.state += 0x6D2B79F5;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /**
     * Generates a random integer between min and max (inclusive).
     * @param {number} min
     * @param {number} max
     * @returns {number}
     */
    nextInt(min, max) {
        return Math.floor(this.next() * (max - min + 1)) + min;
    }

    /**
     * Alias for next() to match Math.random() signature.
     * @returns {number}
     */
    random() {
        return this.next();
    }
}

// Global instance for the application
export const rng = new RNG();
