import { recordEncounter, recordDefeat, recordRecruit } from "../engine/rules/bestiary.js";

const STORAGE_KEY = 'stillnight_bestiary';

/** Cross-run Bestiary persistence in localStorage. */
export const bestiaryStorage = {
    read() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return {};
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (error) {
            console.error("Failed to read bestiary:", error);
            return {};
        }
    },

    write(codex) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(codex || {}));
        } catch (error) {
            console.error("Failed to write bestiary:", error);
        }
    },

    recordEncounter(actorIds) {
        const next = recordEncounter(this.read(), actorIds);
        this.write(next);
        return next;
    },

    recordDefeat(actorIds) {
        const next = recordDefeat(this.read(), actorIds);
        this.write(next);
        return next;
    },

    recordRecruit(actorId) {
        const next = recordRecruit(this.read(), actorId);
        this.write(next);
        return next;
    }
};
