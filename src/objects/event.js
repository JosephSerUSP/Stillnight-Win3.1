import { advanceChaser, createEventRecord } from "../engine/rules/exploration.js";

/**
 * @deprecated Compatibility wrapper for `?test=true` tests.
 * Production floor generation emits plain records via `createEventRecord`.
 * @class Game_Event
 */
export class Game_Event {
  /**
   * Creates a new Game_Event.
   * @param {number} x - The x-coordinate.
   * @param {number} y - The y-coordinate.
   * @param {Object} data - The event data.
   */
  constructor(x, y, data) {
    Object.assign(this, createEventRecord(x, y, data));
  }

  /**
   * Updates the event logic (e.g. movement).
   * @param {import("./map.js").Game_Map} map - The map instance.
   * @param {import("./party.js").Game_Party} _party - The party instance.
   * @returns {Object|null} Result of update.
   */
  update(map, _party) {
      advanceChaser(this, map.floors[map.floorIndex], map.playerX, map.playerY);
      return null;
  }
}
