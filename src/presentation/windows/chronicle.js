import { Window_Base } from "./base.js";
import { sanitizeAssetKey } from "../../core/utils.js";

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * @class Window_Epilogue
 * @description Closes a run: what happened, who made it, and where to go next.
 */
export class Window_Epilogue extends Window_Base {
    constructor() {
        super('center', 30, 520, 'auto', { title: "Epilogue", id: "epilogue-window" });
        this.bodyEl = this.createPanel();
        this.bodyEl.classList.add('epilogue-body');
        this.handlers = {};
        this.btnNewRun = this.addButton("New Run", () => this.handlers.onNewRun?.());
        this.btnChronicle = this.addButton("Chronicle", () => this.handlers.onChronicle?.());
        this.btnClose = this.addButton("Close", () => this.onUserClose());
    }

    setup(view, handlers) {
        this.handlers = handlers;
        this.setTitle(view.title);
        this.bodyEl.replaceChildren();
        if (view.image) {
            const image = el('img', 'epilogue-image');
            image.src = `assets/eventArt/${view.image}`;
            image.alt = "";
            this.bodyEl.appendChild(image);
        }
        const text = el('div', 'epilogue-text terminal-style');
        text.append(...view.paragraphs.map(paragraph => el('p', '', paragraph)));
        this.bodyEl.appendChild(text);

        if (view.members.length) {
            const roster = el('div', 'epilogue-roster');
            for (const member of view.members) {
                const card = el('div', `epilogue-member${member.fate === 'Fallen' ? ' is-fallen' : ''}`);
                const portrait = el('div', 'epilogue-portrait');
                const safeKey = sanitizeAssetKey(member.spriteKey) || "egg";
                portrait.style.backgroundImage = `url('assets/portraits/${safeKey}.png')`;
                card.append(portrait, el('div', 'epilogue-name', `${member.name} Lv${member.level}`), el('div', 'epilogue-fate', member.fate));
                roster.appendChild(card);
            }
            this.bodyEl.appendChild(roster);
        }
        this.bodyEl.appendChild(el('div', 'epilogue-stats', view.stats.join(' · ')));
    }
}

/**
 * @class Window_Chronicle
 * @description Lists finished runs, newest first.
 */
export class Window_Chronicle extends Window_Base {
    constructor() {
        super('center', 'center', 560, 340, { title: "Chronicle", id: "chronicle-window" });
        this.bodyEl = this.createPanel();
        this.bodyEl.classList.add('chronicle-body');
        this.addButton("Close", () => this.onUserClose());
    }

    setup(view) {
        this.bodyEl.replaceChildren(el('p', 'chronicle-summary', view.summary));
        if (!view.rows.length) return;
        const table = el('table', 'chronicle-table');
        const head = el('tr');
        head.append(...['Ended', 'Outcome', 'Floor', 'Party'].map(label => el('th', '', label)));
        table.appendChild(head);
        for (const row of view.rows) {
            const line = el('tr', row.victory ? 'is-victory' : '');
            line.append(el('td', '', row.date), el('td', '', row.result), el('td', '', row.floor), el('td', '', row.detail));
            table.appendChild(line);
        }
        this.bodyEl.appendChild(table);
    }
}
