import { Window_Base } from "./base.js";

/**
 * @class Window_SaveSlots
 * @description Win3.1 dialog for saving, loading, and deleting multi-slot local checkpoints.
 * Pure presentation: receives slot summaries and delegates actions via callbacks.
 */
export class Window_SaveSlots extends Window_Base {
    constructor() {
        super('center', 'center', 460, 330, { title: "Save Slots – Stillnight", id: "save-slots-window" });

        this.listEl = document.createElement("div");
        this.listEl.className = "save-slots-list";
        this.listEl.setAttribute("role", "list");
        this.content.appendChild(this.listEl);

        this.btnClose = this.addButton("Close", () => {
            if (this.onUserClose) this.onUserClose();
        });
    }

    /**
     * @param {{ slots: Array<{ slot: number, label: string, summary: Object|null }>, canSave: boolean }} view
     * @param {{ onSave?: Function, onLoad?: Function, onDelete?: Function }} handlers
     */
    setup({ slots = [], canSave = true } = {}, handlers = {}) {
        this.listEl.innerHTML = "";
        const { onSave, onLoad, onDelete } = handlers;

        slots.forEach(({ slot, label, summary }) => {
            const row = document.createElement("div");
            row.className = "save-slot-row";
            row.setAttribute("role", "listitem");
            row.dataset.slot = String(slot);

            const info = document.createElement("div");
            info.className = "save-slot-info";

            const title = document.createElement("div");
            title.className = "save-slot-title";
            title.textContent = label;

            const tags = [];
            if (summary?.corrupt) {
                tags.push("[Corrupt]");
            } else if (summary) {
                if (summary.inBattle) tags.push("[In Battle]");
                if (summary.inDialogue) tags.push("[In Dialogue]");
                if (!summary.runActive) tags.push("[Run Over]");
            }
            if (tags.length > 0) {
                const tagSpan = document.createElement("span");
                tagSpan.className = "save-slot-tag";
                tagSpan.textContent = ` ${tags.join(" ")}`;
                title.appendChild(tagSpan);
            }
            info.appendChild(title);

            const meta = document.createElement("div");
            meta.className = "save-slot-meta";
            if (!summary) {
                meta.textContent = "Empty";
            } else if (summary.corrupt) {
                meta.textContent = "Unreadable save data";
            } else {
                const parts = [
                    summary.floorTitle,
                    `${summary.memberCount} units`,
                    `${summary.gold}G`
                ];
                if (summary.timestamp) {
                    const dt = new Date(summary.timestamp);
                    if (!Number.isNaN(dt.getTime())) {
                        parts.push(dt.toLocaleString());
                    }
                }
                meta.textContent = parts.join(" · ");
            }
            info.appendChild(meta);
            row.appendChild(info);

            const actions = document.createElement("div");
            actions.className = "save-slot-actions";

            const btnSave = document.createElement("button");
            btnSave.className = "win-btn";
            btnSave.textContent = "Save";
            btnSave.setAttribute("aria-label", `Save to Slot ${slot}`);
            btnSave.disabled = !canSave;
            btnSave.addEventListener("click", () => { if (onSave) onSave(slot); });
            actions.appendChild(btnSave);

            const btnLoad = document.createElement("button");
            btnLoad.className = "win-btn";
            btnLoad.textContent = "Load";
            btnLoad.setAttribute("aria-label", `Load Slot ${slot}`);
            btnLoad.disabled = !summary || Boolean(summary.corrupt);
            btnLoad.addEventListener("click", () => { if (onLoad) onLoad(slot); });
            actions.appendChild(btnLoad);

            const btnDelete = document.createElement("button");
            btnDelete.className = "win-btn";
            btnDelete.textContent = "Delete";
            btnDelete.setAttribute("aria-label", `Delete Slot ${slot}`);
            btnDelete.disabled = !summary;
            btnDelete.addEventListener("click", () => { if (onDelete) onDelete(slot); });
            actions.appendChild(btnDelete);

            row.appendChild(actions);
            this.listEl.appendChild(row);
        });
    }

    onKeyDown(e) {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
        const rows = Array.from(this.listEl.querySelectorAll('.save-slot-row'));
        if (rows.length === 0) return false;
        const active = document.activeElement;
        let rowIdx = rows.findIndex(r => r.contains(active));
        if (rowIdx === -1) rowIdx = 0;
        const nextRowIdx = e.key === 'ArrowDown'
            ? Math.min(rows.length - 1, rowIdx + 1)
            : Math.max(0, rowIdx - 1);
        const currentButtons = Array.from(rows[rowIdx].querySelectorAll('button'));
        const colIdx = Math.max(0, currentButtons.indexOf(active));
        const nextButtons = Array.from(rows[nextRowIdx].querySelectorAll('button'));
        const target = (nextButtons[colIdx] && !nextButtons[colIdx].disabled)
            ? nextButtons[colIdx]
            : nextButtons.find(b => !b.disabled);
        if (target) {
            target.focus();
            target.scrollIntoView?.({ block: 'nearest' });
            return true;
        }
        return false;
    }
}
