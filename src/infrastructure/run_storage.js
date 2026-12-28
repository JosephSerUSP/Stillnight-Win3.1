const slot = 'stillnight_save_data';
const SLOT_COUNT = 3;

export const runStorage = {
    SLOT_COUNT,

    slotKey(slotIndex = 1) {
        if (!Number.isInteger(slotIndex) || slotIndex < 1 || slotIndex > SLOT_COUNT) {
            throw new RangeError(`Save slot index must be an integer between 1 and ${SLOT_COUNT}.`);
        }
        return slotIndex === 1 ? slot : `${slot}_${slotIndex}`;
    },

    readSlot(slotIndex = 1) {
        try {
            return localStorage.getItem(this.slotKey(slotIndex));
        } catch (error) {
            console.error(`Failed to read save slot ${slotIndex}:`, error);
            return null;
        }
    },

    writeSlot(slotIndex, text) {
        localStorage.setItem(this.slotKey(slotIndex), text);
    },

    clearSlot(slotIndex) {
        try {
            localStorage.removeItem(this.slotKey(slotIndex));
        } catch (error) {
            console.error(`Failed to clear save slot ${slotIndex}:`, error);
        }
    },

    summarize(raw) {
        if (!raw) return null;
        try {
            const data = JSON.parse(raw);
            if (!data || data.version !== 1 || !Array.isArray(data.party?.slots) || !Array.isArray(data.exploration?.floors)) {
                return { corrupt: true };
            }
            const floorIdx = data.exploration.floorIndex ?? 0;
            const floor = data.exploration.floors[floorIdx];
            const memberCount = data.party.slots.filter(Boolean).length;
            const runActive = data.exploration.runActive !== undefined
                ? Boolean(data.exploration.runActive)
                : (data.party.slots[4]?.hp ?? 1) > 0;
            return {
                corrupt: false,
                floorTitle: floor?.title || `Floor ${floorIdx + 1}`,
                floorDepth: floor?.depth ?? floorIdx,
                gold: Number(data.party.gold) || 0,
                memberCount,
                runActive,
                inBattle: Boolean(data.battle && !data.battle.result),
                inDialogue: Boolean(data.interpreter?.dialogue),
                timestamp: Number.isFinite(data.timestamp) ? data.timestamp : null
            };
        } catch (_err) {
            return { corrupt: true };
        }
    },

    listSlots() {
        const result = [];
        for (let i = 1; i <= SLOT_COUNT; i++) {
            const raw = this.readSlot(i);
            result.push({
                slot: i,
                label: i === 1 ? 'Slot 1 (Quick / Auto-Resume)' : `Slot ${i}`,
                raw,
                summary: this.summarize(raw)
            });
        }
        return result;
    },

    read() {
        return this.readSlot(1);
    },
    write(text) {
        this.writeSlot(1, text);
    },

    download(text) {
        const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `stillnight_save_${Date.now()}.json`;
        document.body.appendChild(link);
        try {
            link.click();
        } finally {
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    },

    chooseFile() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        return new Promise(resolve => {
            let settled = false;
            const finish = (file) => {
                if (settled) return;
                settled = true;
                window.removeEventListener('focus', onFocus);
                resolve(file);
            };
            const onFocus = () => {
                setTimeout(() => finish(input.files?.[0] || null), 300);
            };
            input.onchange = () => finish(input.files?.[0] || null);
            input.oncancel = () => finish(null);
            window.addEventListener('focus', onFocus, { once: true });
            input.click();
        });
    }
};
