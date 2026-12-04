import { ExplorationState } from "../engine/session/exploration_state.js";
import { ExplorationSystem } from "../engine/systems/exploration.js";
import { advanceChaser } from "../engine/rules/exploration.js";

/** Standalone map exposed to debug tools. Use the same rules as a live run. */
export class Game_Map extends ExplorationState {
    constructor() {
        super();
        this.system = new ExplorationSystem();
    }

    get MAX_W() { return this.config.MAX_W; }
    get MAX_H() { return this.config.MAX_H; }

    initFloors(maps, eventDefs, npcData = [], party = null, actors = []) {
        Object.assign(this, this.system.createSession(maps, { eventDefs, npcData, party, actors }));
    }

    generateFloor(meta, index, eventDefs, npcData = [], party = null, actors = []) {
        return this.system.generateFloor(meta, index, { eventDefs, npcData, party, actors });
    }

    updateEvents() {
        const floor = this.floors[this.floorIndex];
        for (const event of floor.events) advanceChaser(event, floor, this.playerX, this.playerY);
        return [];
    }

    removeEvent(floorIndex, x, y) { this.system.removeEvent(this, floorIndex, x, y); }
    revealAroundPlayer() { this.system.revealAroundPlayer(this); }
    revealRadius(radius) { this.system.revealAroundPlayer(this, radius); }
    checkFloorExploration() { return this.system.checkFloorExploration(this); }
    revealCurrentFloor(updateVisited) { this.system.revealCurrentFloor(this, updateVisited); }
}
