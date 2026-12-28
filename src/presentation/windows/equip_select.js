import { Window_Selectable } from "./selectable.js";
import { createInteractiveLabel } from "./utils.js";
import { selectInventoryItem } from "../selectors/inventory.js";
import { TRAIT_DEFINITIONS } from "../../engine/rules/trait_definitions.js";

/**
 * Formats an item's traits into a compact inline summary (e.g. "ATK +3, Crit Rate +15%").
 * @param {Array<Object>} traits
 * @returns {string}
 */
export function formatTraitSummary(traits) {
    if (!Array.isArray(traits) || traits.length === 0) return "";
    return traits
        .map(t => {
            const def = TRAIT_DEFINITIONS[t.code];
            if (!def) return null;
            const label = def.label ? def.label(t.dataId) : t.code;
            const val = def.format ? def.format(t.value, t.dataId) : String(t.value);
            return `${label} ${val}`;
        })
        .filter(Boolean)
        .join(", ");
}

/**
 * @class Window_EquipItemSelect
 */
export class Window_EquipItemSelect extends Window_Selectable {
    constructor() {
        super('center', 'center', 420, 320, { title: "Select Equipment", id: "equip-select-window" });
        const body = this.createPanel();
        body.style.flexGrow = "1";
        this.listContainer = document.createElement('div');
        this.listContainer.style.overflowY = "auto";
        this.listContainer.style.flex = "1";
        body.appendChild(this.listContainer);
        this.btnCancel = this.addButton("Cancel", () => this.onUserClose());
    }

    setup(items, currentItem, slotName, onSelect) {
        this.currentItem = currentItem;
        this.slotName = slotName;
        this.setHandler('equip', (item) => {
            if (onSelect) onSelect(item);
        });
        this.setData(items);
    }

    refresh() {
        this.listContainer.innerHTML = "";

        // Unequip Row
        const unequipRow = document.createElement("div");
        unequipRow.className = "window-row";
        unequipRow.style.borderBottom = "1px solid var(--bezel-shadow)";
        unequipRow.dataset.index = -1;

        const unequipLabel = document.createElement("span");
        unequipLabel.textContent = "Unequip";
        unequipLabel.style.flexGrow = "1";
        unequipLabel.style.paddingLeft = "20px"; // Align roughly with items that have icons
        unequipRow.appendChild(unequipLabel);

        const unequipBtns = document.createElement("div");
        const unequipBtn = document.createElement("button");
        unequipBtn.className = "win-btn";
        unequipBtn.textContent = "Unequip";
        unequipBtn.onclick = (e) => {
             e.stopPropagation();
             this.callHandler('equip', null);
        };
        unequipBtns.appendChild(unequipBtn);
        unequipRow.appendChild(unequipBtns);
        this.listContainer.appendChild(unequipRow);

        if (this._data.length === 0) {
            const p = document.createElement("p");
            p.textContent = "No equipable items found.";
            p.style.textAlign = "center";
            p.style.padding = "10px";
            this.listContainer.appendChild(p);
            return;
        }

        this._data.forEach((item, index) => {
            const row = document.createElement("div");
            row.className = "window-row";
            row.dataset.index = index;
            row.style.borderBottom = "1px solid var(--bezel-shadow)";
            row.style.paddingBottom = "2px";

            if (this.currentItem && item.id === this.currentItem.id) {
                row.style.backgroundColor = "var(--bezel-light)";
            }

            const { tooltip: tooltipText } = selectInventoryItem(item);
            const label = createInteractiveLabel(item, 'item', { tooltipText });
            label.style.flexGrow = "1";
            row.appendChild(label);

            const summary = formatTraitSummary(item.traits);
            if (summary) {
                const statSpan = document.createElement("span");
                statSpan.className = "item-stat-summary";
                statSpan.textContent = summary;
                row.appendChild(statSpan);
            }

            if (item.equippedBy) {
                const extra = document.createElement("span");
                extra.textContent = `(on ${item.equippedBy})`;
                extra.style.fontSize = "10px";
                extra.style.marginRight = "4px";
                row.appendChild(extra);
            }

            const btns = document.createElement("div");
            const equipBtn = document.createElement("button");
            equipBtn.className = "win-btn";
            equipBtn.textContent = "Equip";
            equipBtn.dataset.action = "equip";

            btns.appendChild(equipBtn);
            row.appendChild(btns);

            this.listContainer.appendChild(row);
        });
    }
}
