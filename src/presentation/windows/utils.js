import { elementToIconId } from "../../core/utils.js";
import { Component_Icon, Component_ElementIcon, Component_Gauge, Component_InteractiveLabel } from "./components.js";

export * from "./unit_slots.js";
export * from "./creature_info.js";

/**
 * Creates a DOM element representing a standard icon.
 * @param {number} iconId - The icon ID.
 * @param {Object} [options] - Configuration options.
 * @returns {HTMLElement} The icon element.
 */
export function createIcon(iconId, options = {}) {
    return Component_Icon(null, { iconId, ...options });
}

/**
 * Creates a DOM element representing an icon for a set of elements.
 * @param {string[]} elements - The elements.
 * @returns {HTMLElement} The icon container element.
 */
export function createElementIcon(elements) {
    return Component_ElementIcon(null, { elements });
}

/**
 * Renders a row of element icons.
 * @param {string[]} elements - The elements.
 * @returns {HTMLElement} The container element.
 */
export function renderElements(elements) {
    const container = document.createElement('div');
    container.className = 'element-container';
    elements.forEach(element => {
        const iconId = elementToIconId(element);
        if (iconId > 0) {
            Component_Icon(container, { iconId });
        }
    });
    return container;
}

/**
 * Creates a generic gauge element.
 * @param {Object} options - Configuration options.
 */
export function createGauge(options = {}) {
    return Component_Gauge(null, options);
}

/**
 * Creates an interactive label for a game object (Skill, Passive, Item).
 */
export function createInteractiveLabel(data, type, options = {}) {
    return Component_InteractiveLabel(null, { data, type, ...options });
}

/**
 * Creates a toggle switch element.
 * @param {string} labelText - Text label for the toggle.
 * @param {boolean} initialValue - Initial state.
 * @param {Function} onChange - Callback when changed (receives new boolean value).
 * @returns {HTMLElement} The container element with label and switch.
 */
export function createToggleSwitch(labelText, initialValue, onChange) {
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.alignItems = "center";
    container.style.gap = "6px";

    const label = document.createElement("span");
    label.textContent = labelText;
    container.appendChild(label);

    const toggleLabel = document.createElement("label");
    toggleLabel.className = "toggle-switch";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !!initialValue;
    checkbox.addEventListener("change", (e) => {
        if (onChange) onChange(e.target.checked);
    });
    toggleLabel.appendChild(checkbox);

    const slider = document.createElement("span");
    slider.className = "toggle-slider";
    toggleLabel.appendChild(slider);

    container.appendChild(toggleLabel);
    container.checkbox = checkbox;

    return container;
}
