const slot = 'stillnight_chronicle';

/** Finished runs outlive any single save, so they have their own slot. */
export const chronicleStorage = {
    read() {
        try {
            const entries = JSON.parse(localStorage.getItem(slot));
            if (!Array.isArray(entries)) return [];
            return entries
                .filter(entry => entry?.id && (entry.outcome === 'victory' || entry.outcome === 'defeat'))
                .map(entry => ({
                    ...entry,
                    fallen: Array.isArray(entry.fallen) ? entry.fallen : []
                }));
        } catch (error) {
            console.error("Failed to read the chronicle:", error);
            return [];
        }
    },
    write(entries) {
        localStorage.setItem(slot, JSON.stringify(entries));
    }
};
