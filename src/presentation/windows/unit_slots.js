import { sanitizeAssetKey } from "../../core/utils.js";
import { Component_Icon, Component_ElementIcon, Component_Gauge, Component_InteractiveLabel } from "./components.js";

const STATE_ABBREV = {
    poison: 'PSN',
    sleep: 'SLP',
    regen: 'RGN',
    berserk: 'BRK',
    weakened: 'WKN',
    ward: 'WRD',
    focus: 'FCS'
};

/**
 * Creates a standardized label for a battler's name, including elemental icons and status indicators.
 * @param {Object} battlerView - The battler view model.
 * @param {Object} [options] - Configuration options.
 * @param {string} [options.evolutionStatus] - 'AVAILABLE', 'LOCKED', or 'NONE'.
 * @param {string} [options.nameElementId] - ID for the name span.
 * @returns {HTMLElement} The container element.
 */
export function createBattlerNameLabel(battlerView, options = {}) {
    const container = document.createElement("div");
    container.className = "battler-name-label";
    container.style.display = "flex";
    container.style.alignItems = "center";
    container.style.whiteSpace = "nowrap";

    if (battlerView.elements) {
        Component_ElementIcon(container, { elements: battlerView.elements });
    }

    const levelSpan = document.createElement("span");
    levelSpan.textContent = `Lv.${battlerView.level}`;
    levelSpan.style.margin = "0 4px";
    levelSpan.style.fontSize = "10px";
    container.appendChild(levelSpan);

    const nameSpan = document.createElement("span");
    nameSpan.textContent = battlerView.name;
    if (options.nameElementId) {
        nameSpan.id = options.nameElementId;
    }
    container.appendChild(nameSpan);

    const evoStatus = options.evolutionStatus || battlerView.evolutionStatus;

    if (evoStatus && evoStatus !== 'NONE') {
        const iconId = evoStatus === 'AVAILABLE' ? 102 : 101;
        const tooltip = evoStatus === 'AVAILABLE' ? "Evolution Available" : "Evolution Locked";
        const evoIcon = Component_Icon(null, { iconId, tooltip });
        evoIcon.style.marginLeft = "4px";
        container.appendChild(evoIcon);
    }

    return container;
}

/**
 * Generates an ASCII-style gauge string.
 * @param {number} current
 * @param {number} max
 * @param {number} [length=15]
 * @param {string} [fillChar='#']
 * @returns {string} e.g. "[#####     ]"
 */
export function createAsciiGauge(current, max, length = 15, fillChar = '#') {
    const totalLength = length;
    let filledCount = Math.round((current / max) * totalLength);
    if (current > 0 && filledCount === 0) filledCount = 1;
    if (filledCount < 0) filledCount = 0;
    const emptyCount = totalLength - filledCount;
    if (emptyCount < 0) return `[${fillChar.repeat(totalLength)}]`;
    return `[${fillChar.repeat(filledCount)}${" ".repeat(emptyCount)}]`;
}

/**
 * Formats an ASCII HP gauge with the current HP value displayed beside it.
 * @param {number} current
 * @param {number} max
 * @param {number} length
 * @returns {string}
 */
export function formatHpGaugeText(current, max, length) {
    const gauge = createAsciiGauge(current, max, length);
    return `${gauge}・${current}`;
}

/**
 * Creates a standard battle unit display (Name + ASCII gauges + tactical badges).
 * @param {Object} battlerView
 * @param {Object} options
 * @returns {HTMLElement}
 */
export function createBattleUnitSlot(battlerView, options = {}) {
    const container = document.createElement("div");
    container.className = "battler-container";
    if (options.id) container.id = options.id;

    container.style.position = "absolute";
    if (options.top !== undefined) container.style.top = `${options.top}px`;
    if (options.left !== undefined) container.style.left = `${options.left}px`;
    if (options.width) container.style.width = options.width;
    if (options.textAlign) container.style.textAlign = options.textAlign;

    container.style.whiteSpace = "pre";
    container.style.display = "flex";
    container.style.flexDirection = "column";
    if (options.textAlign === 'center') {
        container.style.alignItems = 'center';
    }

    const gaugeLength = options.gaugeLength || 15;

    // Name row (stacked strictly above HP gauge)
    const nameLabel = createBattlerNameLabel(battlerView, {
        nameElementId: options.nameElementId,
        evolutionStatus: options.evolutionStatus
    });

    const nameWrapper = document.createElement("div");
    nameWrapper.className = "battler-name";
    nameWrapper.style.display = "flex";
    nameWrapper.style.alignItems = "center";
    nameWrapper.style.gap = "4px";
    nameWrapper.appendChild(nameLabel);

    if (battlerView.row) {
        const isFront = battlerView.row === 'Front';
        const rowBadge = document.createElement("span");
        rowBadge.className = `battle-row-badge ${isFront ? 'battle-row-front' : 'battle-row-back'}`;
        rowBadge.textContent = isFront ? "[F]" : "[B]";
        rowBadge.title = isFront
            ? "Front row: +15% damage dealt & taken"
            : "Back row: -15% damage dealt & taken";
        nameWrapper.appendChild(rowBadge);
    }

    if (options.actionPreview?.turnOrder) {
        const turnBadge = document.createElement("span");
        turnBadge.className = "battle-turn-badge";
        turnBadge.textContent = `#${options.actionPreview.turnOrder}`;
        turnBadge.title = `Acts #${options.actionPreview.turnOrder} this round`;
        nameWrapper.appendChild(turnBadge);
    }

    if (Array.isArray(battlerView.states) && battlerView.states.length > 0) {
        battlerView.states.forEach((st) => {
            const abbrev = STATE_ABBREV[st.id] || String(st.id).slice(0, 3).toUpperCase();
            const badge = document.createElement("span");
            badge.className = `battle-state-badge battle-state-${sanitizeAssetKey(st.id) || 'status'}`;
            badge.textContent = `[${abbrev}${st.turns > 0 ? ' ' + st.turns : ''}]`;
            badge.title = `${st.name}${st.turns > 0 ? ` (${st.turns} turns)` : ''}`;
            nameWrapper.appendChild(badge);
        });
    }

    container.appendChild(nameWrapper);

    // HP Gauge
    const hpDiv = document.createElement("div");
    hpDiv.className = "battler-hp";
    hpDiv.textContent = formatHpGaugeText(battlerView.hp, battlerView.maxHp, gaugeLength);
    container.appendChild(hpDiv);

    // MP Gauge (Optional)
    if (options.showMp) {
        const mpDiv = document.createElement("div");
        mpDiv.className = "battler-mp";
        mpDiv.textContent = createAsciiGauge(battlerView.mp, battlerView.maxMp, gaugeLength, '*');
        container.appendChild(mpDiv);
    }

    // Action Preview
    if (options.actionPreview) {
        const previewDiv = document.createElement("div");
        previewDiv.className = "action-preview-container";
        previewDiv.style.color = "#ffaa00";
        previewDiv.style.fontSize = "10px";
        previewDiv.style.whiteSpace = "nowrap";
        previewDiv.style.marginTop = "2px";

        const actionSpan = document.createElement("span");
        actionSpan.className = "action-name-arrow";
        actionSpan.dataset.actionName = options.actionPreview.actionName;
        actionSpan.textContent = `${options.actionPreview.actionName} --> `;
        previewDiv.appendChild(actionSpan);

        if (options.actionPreview.hitsAll) {
            const everyone = document.createElement("span");
            everyone.className = "action-preview-target action-preview-all";
            everyone.textContent = "EVERYONE";
            previewDiv.appendChild(everyone);
        } else if (options.actionPreview.target) {
            const targetLabel = createBattlerNameLabel(options.actionPreview.target, { evolutionStatus: 'NONE' });
            targetLabel.style.display = "inline-flex";
            targetLabel.classList.add("action-preview-target");
            previewDiv.appendChild(targetLabel);

            const mult = options.actionPreview.elementMultiplier ?? 1.0;
            if (mult > 1) {
                const weak = document.createElement("span");
                weak.className = "preview-weak";
                weak.textContent = " WEAK!";
                previewDiv.appendChild(weak);
            } else if (mult < 1) {
                const resist = document.createElement("span");
                resist.className = "preview-resist";
                resist.textContent = " RES";
                previewDiv.appendChild(resist);
            }
        } else {
            const unknownSpan = document.createElement("span");
            unknownSpan.textContent = "Unknown";
            previewDiv.appendChild(unknownSpan);
        }

        container.appendChild(previewDiv);
    }

    return container;
}

/**
 * Draws standard battler gauges (HP, XP) for slot displays.
 * @param {Object} battlerView - The battler view model. Must contain hp, maxHp, xpPercent.
 */
export function drawBattlerStats(battlerView) {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.flexGrow = "1";
    container.style.minWidth = "0";

    const hpText = document.createElement("div");
    hpText.textContent = `HP ${battlerView.hp}/${battlerView.maxHp}`;
    hpText.style.fontSize = "10px";
    hpText.style.marginBottom = "1px";
    container.appendChild(hpText);

    const { fill: hpFill } = Component_Gauge(container, { height: "6px", color: "var(--gauge-hp)", className: "gauge" });
    hpFill.parentElement.style.marginBottom = "2px";
    hpFill.style.width = `${Math.max(0, (battlerView.hp / battlerView.maxHp) * 100)}%`;
    hpFill.classList.add('hp-fill');

    const xpPercent = battlerView.xpPercent !== undefined ? battlerView.xpPercent : 0;

    const { fill: xpFill } = Component_Gauge(container, {
        height: "4px",
        color: "#60a0ff",
        bgColor: "#333"
    });
    xpFill.style.width = `${xpPercent}%`;

    return container;
}

/**
 * Creates a Commander (Summoner) slot.
 * @param {Object} summonerView - View model for Summoner.
 * @param {Object} options
 */
export function createCommanderSlot(summonerView, options = {}) {
    const slot = document.createElement("div");
    slot.className = "party-slot commander-slot";
    slot.style.width = "100%";
    slot.style.height = "64px";
    slot.style.display = "flex";
    slot.style.flexDirection = "row";
    slot.style.boxSizing = "border-box";
    slot.style.padding = "4px";
    slot.style.gap = "6px";

    if (options.onClick) {
        const source = summonerView && summonerView.source ? summonerView.source : summonerView;
        slot.style.cursor = "pointer";
        slot.addEventListener("click", (e) => options.onClick(source, 'summoner', e));
    }

    const portrait = document.createElement("div");
    portrait.className = "party-slot-portrait";
    const commanderKey = sanitizeAssetKey(summonerView.spriteKey) || "egg";
    portrait.style.backgroundImage = `url('assets/portraits/${commanderKey}.png')`;
    portrait.style.width = "48px";
    portrait.style.height = "48px";
    portrait.style.flexShrink = "0";
    slot.appendChild(portrait);

    const infoCol = document.createElement("div");
    infoCol.style.flexGrow = "1";
    infoCol.style.display = "flex";
    infoCol.style.flexDirection = "column";
    infoCol.style.justifyContent = "space-between";
    slot.appendChild(infoCol);

    const row1 = document.createElement("div");
    row1.style.display = "flex";
    row1.style.justifyContent = "space-between";
    row1.style.alignItems = "center";

    const nameLabel = createBattlerNameLabel(summonerView, { evolutionStatus: 'NONE' });
    row1.appendChild(nameLabel);

    const equipContainer = document.createElement("div");
    equipContainer.style.fontSize = "10px";
    equipContainer.style.color = "var(--text-muted)";

    if (summonerView.equipmentItem) {
        const itemLabel = Component_InteractiveLabel(null, { data: summonerView.equipmentItem, type: 'item' });
        itemLabel.style.marginRight = "0";
        equipContainer.appendChild(itemLabel);
    } else {
        equipContainer.textContent = "-";
    }
    row1.appendChild(equipContainer);
    infoCol.appendChild(row1);

    const row2 = document.createElement("div");
    row2.style.display = "flex";
    row2.style.gap = "4px";
    row2.style.alignItems = "center";
    row2.style.fontSize = "9px";

    const createMiniGauge = (label, current, max, color) => {
        const wrapper = document.createElement("div");
        wrapper.style.display = "flex";
        wrapper.style.alignItems = "center";
        wrapper.style.flex = "1";

        const text = document.createElement("span");
        text.textContent = `${label} ${current}/${max}`;
        text.style.marginRight = "4px";
        text.style.whiteSpace = "nowrap";
        wrapper.appendChild(text);

        const gaugeBg = document.createElement("div");
        gaugeBg.style.flexGrow = "1";
        gaugeBg.style.height = "5px";
        gaugeBg.style.backgroundColor = "#333";
        gaugeBg.style.border = "1px solid #555";
        gaugeBg.style.position = "relative";

        const fill = document.createElement("div");
        fill.style.height = "100%";
        fill.style.backgroundColor = color;
        fill.style.width = `${Math.max(0, (current / max) * 100)}%`;
        fill.className = label === 'HP' ? 'hp-fill' : 'mp-fill';

        gaugeBg.appendChild(fill);
        wrapper.appendChild(gaugeBg);
        return wrapper;
    };

    row2.appendChild(createMiniGauge("HP", summonerView.hp, summonerView.maxHp, "var(--gauge-hp)"));
    row2.appendChild(createMiniGauge("MP", summonerView.mp, summonerView.maxMp, "#60a0ff"));
    infoCol.appendChild(row2);

    const row3 = document.createElement("div");
    row3.style.display = "flex";
    row3.style.alignItems = "center";
    row3.style.height = "4px";

    const xpPercent = summonerView.xpPercent !== undefined ? summonerView.xpPercent : 0;

    const xpGaugeBg = document.createElement("div");
    xpGaugeBg.style.width = "100%";
    xpGaugeBg.style.height = "100%";
    xpGaugeBg.style.backgroundColor = "#333";

    const xpFill = document.createElement("div");
    xpFill.style.height = "100%";
    xpFill.style.backgroundColor = "#ffd700";
    xpFill.style.width = `${xpPercent}%`;

    xpGaugeBg.appendChild(xpFill);
    row3.appendChild(xpGaugeBg);
    infoCol.appendChild(row3);

    return slot;
}

/**
 * Creates a standard party member slot.
 * @param {Object} battlerView - View model.
 * @param {number} index
 * @param {Object} options
 */
export function createPartySlot(battlerView, index, options = {}) {
    const slot = document.createElement("div");
    slot.className = "party-slot";
    slot.style.width = "100%";
    slot.style.height = "116px";
    slot.style.display = "flex";
    slot.style.flexDirection = "column";
    slot.style.boxSizing = "border-box";

    if (options.className) slot.classList.add(options.className);
    slot.dataset.index = index;
    if (options.testId) slot.dataset.testid = options.testId;

    if (options.draggable) {
        slot.draggable = true;
        if (options.onDragStart) slot.addEventListener("dragstart", (e) => options.onDragStart(e, index));
        if (options.onDragOver) slot.addEventListener("dragover", options.onDragOver);
        if (options.onDrop) slot.addEventListener("drop", (e) => options.onDrop(e, index));
        if (options.onDragEnd) slot.addEventListener("dragend", options.onDragEnd);
    }

    if (options.onClick) {
        const source = battlerView && battlerView.source ? battlerView.source : battlerView;
        slot.addEventListener("click", (e) => options.onClick(source, index, e));
    }

    if (!battlerView) {
        const emptyLabel = document.createElement("div");
        emptyLabel.textContent = "(Empty)";
        emptyLabel.style.textAlign = "center";
        emptyLabel.style.marginTop = "auto";
        emptyLabel.style.marginBottom = "auto";
        slot.appendChild(emptyLabel);
        return slot;
    }

    const header = document.createElement("div");
    header.className = "party-slot-header";
    header.style.display = "flex";
    header.style.justifyContent = "space-between";
    header.style.alignItems = "center";
    header.style.marginBottom = "2px";

    const nameEl = document.createElement("div");
    nameEl.className = "party-slot-name";
    nameEl.style.display = "flex";
    nameEl.style.alignItems = "center";
    nameEl.style.justifyContent = "flex-start";
    nameEl.style.flexGrow = "1";
    nameEl.style.overflow = "hidden";

    const label = createBattlerNameLabel(battlerView, { evolutionStatus: options.evolutionStatus });
    label.style.overflow = "hidden";
    nameEl.appendChild(label);

    const rowIndicator = document.createElement("div");
    let rowText = "";
    if (index <= 1) rowText = "Fr";
    else if (index <= 3) rowText = "Bk";
    rowIndicator.textContent = rowText;

    header.appendChild(nameEl);
    if (rowText) header.appendChild(rowIndicator);
    slot.appendChild(header);

    const body = document.createElement("div");
    body.className = "party-slot-body";
    body.style.display = "flex";
    body.style.flexGrow = "1";
    body.style.marginBottom = "2px";

    const portrait = document.createElement("div");
    portrait.className = "party-slot-portrait";
    const partyKey = sanitizeAssetKey(battlerView.spriteKey) || "pixie";
    portrait.style.backgroundImage = `url('assets/portraits/${partyKey}.png')`;
    portrait.style.width = "48px";
    portrait.style.height = "48px";
    portrait.style.flexShrink = "0";
    body.appendChild(portrait);

    const stats = drawBattlerStats(battlerView);
    stats.style.marginLeft = "4px";
    body.appendChild(stats);
    slot.appendChild(body);

    const footer = document.createElement("div");
    footer.className = "party-slot-footer";
    footer.style.fontSize = "10px";
    footer.style.display = "flex";
    footer.style.alignItems = "center";

    if (battlerView.equipmentItem) {
        const itemLabel = Component_InteractiveLabel(null, { data: battlerView.equipmentItem, type: 'item' });
        footer.appendChild(itemLabel);
    } else {
        const none = document.createElement("span");
        none.textContent = "-";
        footer.appendChild(none);
    }
    slot.appendChild(footer);

    return slot;
}

/**
 * Creates a compact slot for reserve members.
 */
export function createReserveSlot(battlerView, index, options = {}) {
    const slot = document.createElement("div");
    slot.className = "party-slot";
    slot.style.width = "100%";
    slot.style.height = "54px";
    slot.style.display = "flex";
    slot.style.boxSizing = "border-box";
    slot.style.padding = "2px";
    slot.style.alignItems = "center";

    if (options.className) slot.classList.add(options.className);
    slot.dataset.index = index;
    if (options.testId) slot.dataset.testid = options.testId;

    if (options.onClick) {
        const source = battlerView && battlerView.source ? battlerView.source : battlerView;
        slot.addEventListener("click", (e) => options.onClick(source, index, e));
    }

    if (!battlerView) {
        const empty = document.createElement("div");
        empty.textContent = "(Empty)";
        empty.style.margin = "auto";
        slot.appendChild(empty);
        return slot;
    }

    const portrait = document.createElement("div");
    portrait.className = "party-slot-portrait";
    const reserveKey = sanitizeAssetKey(battlerView.spriteKey) || "pixie";
    portrait.style.backgroundImage = `url('assets/portraits/${reserveKey}.png')`;
    portrait.style.width = "48px";
    portrait.style.height = "48px";
    portrait.style.flexShrink = "0";
    slot.appendChild(portrait);

    const info = document.createElement("div");
    info.style.display = "flex";
    info.style.flexDirection = "column";
    info.style.marginLeft = "6px";
    info.style.justifyContent = "center";
    info.style.overflow = "hidden";
    info.style.flexGrow = "1";
    info.style.whiteSpace = "nowrap";

    const label = createBattlerNameLabel(battlerView, { evolutionStatus: options.evolutionStatus });
    label.style.overflow = "hidden";
    label.style.textOverflow = "ellipsis";
    label.style.marginBottom = "2px";
    info.appendChild(label);

    const gauges = drawBattlerStats(battlerView);
    info.appendChild(gauges);
    slot.appendChild(info);

    return slot;
}
