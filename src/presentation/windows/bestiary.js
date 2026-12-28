import { Window_Base } from "./base.js";
import { sanitizeAssetKey } from "../../core/utils.js";

const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

/**
 * @class Window_Bestiary
 * @description Persistent Win3.1 split-pane Bestiary / Creature Codex.
 */
export class Window_Bestiary extends Window_Base {
    constructor() {
        super('center', 'center', 580, 400, { title: "Bestiary", id: "bestiary-window" });

        this.summaryEl = el('div', 'bestiary-summary', '');
        this.content.appendChild(this.summaryEl);

        const body = el('div', 'bestiary-body');
        this.listEl = el('div', 'window-panel bestiary-list');
        this.listEl.setAttribute('role', 'listbox');
        this.listEl.setAttribute('aria-label', 'Bestiary creatures');
        this.detailEl = el('div', 'window-panel bestiary-detail');
        body.append(this.listEl, this.detailEl);
        this.content.appendChild(body);

        this.selectedId = null;
        this.entries = [];
        this.addButton("Close", () => this.onUserClose());
    }

    setup(view) {
        this.summaryEl.textContent = view?.summary || '';
        this.entries = view?.entries || [];
        if (!this.entries.some(e => e.id === this.selectedId)) {
            const firstDiscovered = this.entries.find(e => e.discovered);
            this.selectedId = (firstDiscovered || this.entries[0])?.id || null;
        }
        this.renderList();
        this.renderDetail();
    }

    renderList() {
        this.listEl.replaceChildren();
        if (this.entries.length === 0) {
            this.listEl.appendChild(el('div', 'bestiary-empty', 'No creatures recorded.'));
            return;
        }
        for (const entry of this.entries) {
            const row = document.createElement('button');
            row.type = 'button';
            row.setAttribute('role', 'option');
            row.setAttribute('aria-selected', entry.id === this.selectedId ? 'true' : 'false');
            row.className = `bestiary-row${entry.id === this.selectedId ? ' selected' : ''}${entry.discovered ? '' : ' is-unknown'}`;
            row.dataset.actorId = entry.id;
            row.textContent = entry.name;
            row.addEventListener('click', () => {
                this.selectedId = entry.id;
                this.renderList();
                this.renderDetail();
            });
            this.listEl.appendChild(row);
        }
    }

    onKeyDown(e) {
        if (!this.entries.length) return false;
        let idx = this.entries.findIndex(en => en.id === this.selectedId);
        if (idx === -1) idx = 0;
        let nextIdx = idx;
        if (e.key === 'ArrowDown') nextIdx = Math.min(this.entries.length - 1, idx + 1);
        else if (e.key === 'ArrowUp') nextIdx = Math.max(0, idx - 1);
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = this.entries.length - 1;
        else return false;

        const nextEntry = this.entries[nextIdx];
        this.selectedId = nextEntry.id;
        this.renderList();
        this.renderDetail();
        const btn = this.listEl.querySelector(`.bestiary-row[data-actor-id="${nextEntry.id}"]`);
        if (btn) {
            btn.focus();
            btn.scrollIntoView?.({ block: 'nearest' });
        }
        return true;
    }

    renderDetail() {
        this.detailEl.replaceChildren();
        const entry = this.entries.find(e => e.id === this.selectedId);
        if (!entry) {
            this.detailEl.appendChild(el('div', 'bestiary-empty', 'Select an entry.'));
            return;
        }
        if (!entry.discovered) {
            this.detailEl.append(
                el('div', 'bestiary-detail-name', '???'),
                el('p', 'bestiary-flavor', 'Not yet encountered.')
            );
            return;
        }

        const header = el('div', 'bestiary-detail-header');
        const portrait = el('div', 'bestiary-portrait');
        const safeKey = sanitizeAssetKey(entry.spriteKey) || 'egg';
        portrait.style.backgroundImage = `url('assets/portraits/${safeKey}.png')`;

        const meta = el('div', 'bestiary-meta');
        meta.append(
            el('div', 'bestiary-detail-name', entry.name),
            el('div', 'bestiary-meta-line', `Role: ${entry.role} · Base HP: ${entry.maxHp}`),
            el('div', 'bestiary-meta-line', `Elements: ${entry.elements.length ? entry.elements.join(', ') : 'None'}`)
        );
        if (entry.weaknesses?.length) {
            meta.appendChild(el('div', 'bestiary-meta-line', `Weak to: ${entry.weaknesses.join(', ')}`));
        }
        if (entry.strengths?.length) {
            meta.appendChild(el('div', 'bestiary-meta-line', `Strong vs: ${entry.strengths.join(', ')}`));
        }
        meta.appendChild(el('div', 'bestiary-meta-line', `Seen: ${entry.seen} · Defeated: ${entry.defeated} · Recruited: ${entry.recruited}`));
        header.append(portrait, meta);
        this.detailEl.appendChild(header);

        if (entry.flavor) {
            this.detailEl.appendChild(el('p', 'bestiary-flavor', entry.flavor));
        }

        const addSection = (title, items) => {
            const sec = el('div', 'bestiary-section');
            sec.appendChild(el('div', 'bestiary-section-title', title));
            sec.appendChild(el('div', 'bestiary-section-body', items.length ? items.join(', ') : 'None'));
            this.detailEl.appendChild(sec);
        };

        addSection('Skills', entry.skills || []);
        addSection('Passives', entry.passives || []);
        addSection('Known Drops', entry.drops || []);

        if (entry.evolvesFrom?.length || entry.evolvesTo?.length) {
            const evoParts = [];
            if (entry.evolvesFrom?.length) evoParts.push(`From: ${entry.evolvesFrom.join(', ')}`);
            if (entry.evolvesTo?.length) evoParts.push(`Into: ${entry.evolvesTo.join(', ')}`);
            const sec = el('div', 'bestiary-section');
            sec.appendChild(el('div', 'bestiary-section-title', 'Evolution'));
            sec.appendChild(el('div', 'bestiary-section-body', evoParts.join(' · ')));
            this.detailEl.appendChild(sec);
        }
    }
}
