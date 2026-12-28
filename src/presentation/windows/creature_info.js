import { sanitizeAssetKey } from "../../core/utils.js";
import { Component_ElementIcon, Component_InteractiveLabel } from "./components.js";
import { createBattlerNameLabel } from "./unit_slots.js";

/**
 * Sets the portrait on a target element, handling spritesheets vs single images.
 * @param {HTMLElement} element - The portrait container/element.
 * @param {string} spriteKey - The sprite key (e.g., 'NPC_Alicia', 'pixie').
 * @param {string} [emotion='neutral'] - Emotion for NPCs (neutral, approval, disapproval, laughter, shock).
 */
export function setPortrait(element, spriteKey, emotion = 'neutral') {
    if (!element) return;
    const safeKey = sanitizeAssetKey(spriteKey);
    if (!safeKey) {
        element.style.backgroundImage = '';
        return;
    }

    element.style.backgroundImage = `url('assets/portraits/${safeKey}.png')`;
    element.style.backgroundRepeat = 'no-repeat';

    if (safeKey.startsWith('NPC_')) {
        const emotionMap = {
            'neutral': 0,
            'approval': 1,
            'disapproval': 2,
            'laughter': 3,
            'shock': 4
        };
        const colIndex = emotionMap[emotion] || 0;
        element.style.backgroundSize = 'auto';
        element.style.backgroundPosition = `-${colIndex * 128}px 0px`;
    } else {
        element.style.backgroundSize = 'contain';
        element.style.backgroundPosition = 'center';
    }
}

/**
 * Helper to render creature info inside recruit/inspect panels.
 * @param {HTMLElement} container - Target container.
 * @param {Object} battler - The creature view or game object.
 * @param {Object} [options] - Options for what to display.
 */
export function renderCreatureInfo(container, battler, options = {}) {
    container.innerHTML = "";
    const layout = document.createElement('div');
    layout.className = 'inspect-layout';
    container.appendChild(layout);

    const sprite = document.createElement('div');
    sprite.className = 'inspect-sprite';
    setPortrait(sprite, battler.spriteKey || "pixie");
    layout.appendChild(sprite);

    const fields = document.createElement('div');
    fields.className = 'inspect-fields';
    layout.appendChild(fields);

    const createRow = (label, valueEl) => {
        const row = document.createElement('div');
        row.className = 'inspect-row';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        lbl.className = 'inspect-label';
        row.appendChild(lbl);
        valueEl.classList.add('inspect-value');
        row.appendChild(valueEl);
        fields.appendChild(row);
    };

    const nameVal = document.createElement('span');
    nameVal.appendChild(createBattlerNameLabel(battler));
    createRow('Name', nameVal);

    const levelVal = document.createElement('span');
    levelVal.textContent = battler.level;
    createRow('Level', levelVal);

    if (battler.role) {
        const roleVal = document.createElement('span');
        roleVal.textContent = battler.role;
        createRow('Role', roleVal);
    }

    const hpVal = document.createElement('span');
    hpVal.textContent = battler.hp !== undefined ? `${battler.hp} / ${battler.maxHp}` : `${battler.maxHp}`;
    createRow('HP', hpVal);

    if (options.showElement) {
        const elementVal = document.createElement('span');
        if (battler.elements && battler.elements.length > 0) {
            Component_ElementIcon(elementVal, { elements: battler.elements });
        } else {
            elementVal.textContent = "—";
        }
        createRow('Element', elementVal);
    }

    if (options.showEquipment) {
        const equipVal = document.createElement('span');
        if (battler.equipmentItem) {
            const label = Component_InteractiveLabel(null, { data: battler.equipmentItem, type: 'item' });
            equipVal.appendChild(label);
        } else {
            equipVal.textContent = battler.equipment || "—";
        }
        createRow('Equipment', equipVal);
    }

    if (options.showPassives) {
        const passiveVal = document.createElement('span');
        if (battler.passives && battler.passives.length > 0) {
            battler.passives.forEach((pData, i) => {
                let def = pData;
                if (options.dataManager && options.dataManager.passives) {
                    let code = pData.code || pData.id;
                    if (typeof pData === 'string') code = pData;
                    const found = Object.values(options.dataManager.passives).find(p => p.id === code || p.code === code);
                    if (found) def = found;
                }
                const el = Component_InteractiveLabel(null, { data: def, type: 'passive' });
                passiveVal.appendChild(el);
                if (i < battler.passives.length - 1) passiveVal.appendChild(document.createTextNode(", "));
            });
        } else {
            passiveVal.textContent = "—";
        }
        createRow('Passive', passiveVal);
    }

    if (options.showSkills) {
        const skillVal = document.createElement('span');
        if (battler.skills && battler.skills.length > 0) {
            battler.skills.forEach((sId, i) => {
                let skill = null;
                if (options.dataManager) {
                    skill = options.dataManager.skills[sId];
                }
                if (skill) {
                    const el = Component_InteractiveLabel(null, { data: skill, type: 'skill' });
                    skillVal.appendChild(el);
                } else {
                    skillVal.appendChild(document.createTextNode(sId));
                }
                if (i < battler.skills.length - 1) {
                    skillVal.appendChild(document.createTextNode(", "));
                }
            });
        } else {
            skillVal.textContent = "—";
        }
        createRow('Skills', skillVal);
    }

    if (options.showFlavor) {
        const flavorVal = document.createElement('span');
        flavorVal.textContent = battler.flavor || "—";
        createRow('Flavor', flavorVal);
    }
}
