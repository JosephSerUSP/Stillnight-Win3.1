const slot = 'stillnight_chronicle';

/** Finished runs outlive any single save, so they have their own slot. */
export const chronicleStorage = {
    read() {
        try {
            const entries = JSON.parse(localStorage.getItem(slot));
            return Array.isArray(entries) ? entries.filter(entry => entry?.id && entry.outcome) : [];
        } catch (error) {
            console.error("Failed to read the chronicle:", error);
            return [];
        }
    },
    write(entries) { localStorage.setItem(slot, JSON.stringify(entries)); }
};
