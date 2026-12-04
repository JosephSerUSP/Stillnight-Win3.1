import { advanceChaser } from "../engine/rules/exploration.js";

/**
 * @class Game_Event
 * @description Represents an interactive entity on the map.
 */
export class Game_Event {
  /**
   * Creates a new Game_Event.
   * @param {number} x - The x-coordinate.
   * @param {number} y - The y-coordinate.
   * @param {Object} data - The event data.
   */
  constructor(x, y, data) {
    this.x = x;
    this.y = y;
    this.type = data.type;
    this.symbol = data.symbol || "?";
    this.cssClass = data.cssClass || "";
    // triggers: 'touch' (interact), 'step' (enter)
    this.trigger = data.trigger || "touch";

    // Scripts: { onInteract: [], onEnter: [], onSight: [] }
    this.scripts = data.scripts || {};

    if (data.id) this.id = data.id;
    this.hidden = data.hidden || false;
    this.trapValue = data.trapValue || 0;
    this.behavior = data.behavior || null;
    this.encounterData = data.encounterData || null;
    this.isSneakAttack = data.isSneakAttack || false;
    this.isPlayerFirstStrike = data.isPlayerFirstStrike || false;

    // By default, events are NOT obstacles unless explicitly set.
    // This allows the player to move onto the tile (triggering onEnter).
    this.isObstacle = data.isObstacle === true;
  }

  /**
   * Updates the event logic (e.g. movement).
   * @param {import("./map.js").Game_Map} map - The map instance.
   * @param {import("./party.js").Game_Party} party - The party instance.
   * @returns {Object|null} Result of update, e.g., { type: 'battle', event: this }.
   */
  update(map, _party) {
      advanceChaser(this, map.floors[map.floorIndex], map.playerX, map.playerY);
      return null;
  }
}
