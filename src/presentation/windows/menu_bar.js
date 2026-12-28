import { UI } from "./builder.js";

const DEFAULT_MENUS = [
    {
        id: 'game',
        label: 'Game',
        items: [
            { id: 'menu-item-new-game', label: 'New Game', testId: 'menu-new-game' },
            { id: 'menu-item-save-game', label: 'Save Game', testId: 'menu-save-game' },
            { id: 'menu-item-load-game', label: 'Load Game', testId: 'menu-load-game' },
            { id: 'menu-item-save-slots', label: 'Save Slots...', testId: 'menu-save-slots' },
            { id: 'menu-item-save-file', label: 'Save Game File', testId: 'menu-save-file' },
            { id: 'menu-item-load-file', label: 'Load Game File', testId: 'menu-load-file' },
            { id: 'menu-item-game-info', label: 'Info', testId: 'menu-game-info' },
            { id: 'menu-item-about', label: 'About', testId: 'menu-about' }
        ]
    },
    {
        id: 'run',
        label: 'Run',
        items: [
            { id: 'menu-item-new-run', label: 'New Run', testId: 'menu-new-run' },
            { id: 'menu-item-reveal-all', label: 'Reveal All', testId: 'menu-reveal-all' },
            { id: 'menu-item-teleport', label: 'Teleport', testId: 'menu-teleport' },
            { id: 'menu-item-run-info', label: 'Info', testId: 'menu-run-info' },
            { id: 'menu-item-chronicle', label: 'Chronicle', testId: 'menu-chronicle' },
            { id: 'menu-item-bestiary', label: 'Bestiary', testId: 'menu-bestiary' }
        ]
    },
    {
        id: 'party',
        label: 'Party',
        items: [
            { id: 'menu-item-inventory', label: 'Inventory (I)', testId: 'menu-inventory' },
            { id: 'menu-item-formation', label: 'Formation (F)', testId: 'menu-formation' },
            { id: 'menu-item-quests', label: 'Quests (Q)', testId: 'menu-quests' }
        ]
    },
    {
        id: 'settings',
        label: 'Settings',
        items: [
            { id: 'menu-item-settings-general', label: 'General', testId: 'menu-settings-general' },
            { id: 'menu-item-settings-audio', label: 'Audio', testId: 'menu-settings-audio' }
        ]
    },
    {
        id: 'help',
        label: 'Help',
        items: [
            { id: 'menu-item-help-general', label: 'General', testId: 'menu-help-general' }
        ]
    }
];

/**
 * Builds the Win3.1 desktop menubar with full ARIA roles and keyboard navigation.
 */
export class DesktopMenuBar {
    constructor(parent, menus = DEFAULT_MENUS) {
        this.entries = {};
        this.groups = [];
        this.element = UI.build(parent, { type: 'panel', props: { className: 'menu-bar' } });
        this.element.setAttribute('role', 'menubar');

        menus.forEach((menu, groupIdx) => {
            const group = UI.build(this.element, {
                type: 'panel',
                props: { className: 'menu-group', dataset: { menu: menu.id } }
            });
            const toggle = UI.build(group, {
                type: 'button',
                props: { className: 'menu-toggle', label: menu.label }
            });
            toggle.setAttribute('aria-haspopup', 'true');
            toggle.setAttribute('aria-expanded', 'false');

            const dropdown = UI.build(group, {
                type: 'panel',
                props: { className: 'menu-dropdown' }
            });
            dropdown.setAttribute('role', 'menu');

            const itemEls = [];
            menu.items.forEach(item => {
                const itemEl = UI.build(dropdown, {
                    type: 'button',
                    props: { id: item.id, className: 'menu-item', label: item.label, testId: item.testId }
                });
                itemEl.setAttribute('role', 'menuitem');
                itemEl.addEventListener('click', () => this.closeMenus());
                this.entries[item.id] = itemEl;
                itemEls.push(itemEl);
            });

            toggle.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleMenu(group);
            });

            group.addEventListener('keydown', (e) => {
                const isOpen = group.classList.contains('open');
                if (e.key === 'Escape' && isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.closeMenus();
                    toggle.focus();
                } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                    const delta = e.key === 'ArrowRight' ? 1 : -1;
                    const nextIdx = (groupIdx + delta + this.groups.length) % this.groups.length;
                    const nextGroup = this.groups[nextIdx];
                    const nextToggle = nextGroup?.querySelector('.menu-toggle');
                    if (nextToggle) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (isOpen) this.toggleMenu(nextGroup);
                        nextToggle.focus();
                    }
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isOpen) {
                        this.toggleMenu(group);
                        itemEls[0]?.focus();
                    } else {
                        const curr = itemEls.indexOf(document.activeElement);
                        itemEls[(curr + 1) % itemEls.length]?.focus();
                    }
                } else if (e.key === 'ArrowUp' && isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    const curr = itemEls.indexOf(document.activeElement);
                    itemEls[(curr - 1 + itemEls.length) % itemEls.length]?.focus();
                }
            });

            group.addEventListener('mouseleave', () => this.closeMenus());
            this.groups.push(group);
        });

        document.addEventListener('click', (e) => {
            if (!this.element.contains(e.target)) {
                this.closeMenus();
            }
        });
    }

    toggleMenu(group) {
        if (!group) return;
        const isOpen = group.classList.contains('open');
        this.closeMenus();
        if (!isOpen) {
            group.classList.add('open');
            const toggle = group.querySelector('.menu-toggle');
            if (toggle) toggle.setAttribute('aria-expanded', 'true');
        }
    }

    closeMenus() {
        this.groups.forEach(g => {
            g.classList.remove('open');
            const toggle = g.querySelector('.menu-toggle');
            if (toggle) toggle.setAttribute('aria-expanded', 'false');
        });
    }
}
