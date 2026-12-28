/**
 * Single source of truth for elemental affinity multipliers.
 * @param {string[]} attackerElements
 * @param {string[]} defenderElements
 * @param {Object|null} elementsTable
 * @returns {number} 1.5 on advantage, 0.75 on disadvantage, else 1.0
 */
export function calculateElementMultiplier(attackerElements, defenderElements, elementsTable) {
    if (!elementsTable || !Array.isArray(attackerElements) || !Array.isArray(defenderElements)) {
        return 1.0;
    }

    let advantageFound = false;
    let disadvantageFound = false;

    for (const attackerEl of attackerElements) {
        if (advantageFound || disadvantageFound) break;
        const row = elementsTable[attackerEl];
        if (!row) continue;
        for (const defenderEl of defenderElements) {
            if (row.strong && row.strong.includes(defenderEl)) {
                advantageFound = true;
                break;
            }
            if (row.weak && row.weak.includes(defenderEl)) {
                disadvantageFound = true;
                break;
            }
        }
    }

    if (advantageFound) return 1.5;
    if (disadvantageFound) return 0.75;
    return 1.0;
}
