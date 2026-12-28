import { findPath } from "../../core/pathfinding.js";

/**
 * Creates a plain JSON-serializable floor event record so generated and restored
 * floor events share the exact same shape and prototype.
 * @param {number} x
 * @param {number} y
 * @param {Object} [data={}]
 * @returns {Object}
 */
export function createEventRecord(x, y, data = {}) {
    const record = {
        x,
        y,
        type: data.type,
        symbol: data.symbol || "?",
        cssClass: data.cssClass || "",
        // triggers: 'touch' (interact), 'step' (enter)
        trigger: data.trigger || "touch",
        // Scripts: { onInteract: [], onEnter: [], onSight: [] }
        scripts: data.scripts || {},
        hidden: data.hidden || false,
        trapValue: data.trapValue || 0,
        behavior: data.behavior || null,
        encounterData: data.encounterData || null,
        isSneakAttack: data.isSneakAttack || false,
        isPlayerFirstStrike: data.isPlayerFirstStrike || false,
        // By default, events are NOT obstacles unless explicitly set.
        isObstacle: data.isObstacle === true
    };
    if (data.id) record.id = data.id;
    return record;
}

export function trapPerception(party) {
    return party.members.reduce((best, member) => Math.max(best, member.getPassiveValue("SEE_TRAPS")), 0);
}

export function canSeeEvent(event, perception) {
    return !event.hidden || (!event.isSneakAttack && perception > (event.trapValue || 0));
}

// Work with floor records directly so a loaded enemy takes the same turn as a generated one.
export function advanceChaser(event, floor, playerX, playerY) {
    if (event.behavior !== 'chase' || event.hidden) return;
    const distance = Math.abs(playerX - event.x) + Math.abs(playerY - event.y);
    if (distance < 2 || distance >= 12) return;

    const walkable = (x, y) => floor.tiles[y][x] !== '#' &&
        !floor.events.some(other => other !== event && other.x === x && other.y === y && (other.isObstacle || other.type === 'enemy'));
    const path = findPath(floor.tiles[0].length, floor.tiles.length, walkable, event, { x: playerX, y: playerY });
    if (path.length > 2) {
        event.x = path[1].x;
        event.y = path[1].y;
    }
}
