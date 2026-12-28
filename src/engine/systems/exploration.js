import { advanceChaser, canSeeEvent, trapPerception } from "../rules/exploration.js";
import { ExplorationState } from "../session/exploration_state.js";
import { RandomWalkGenerator, FixedLayoutGenerator } from "../../generators/dungeon_generator.js";
import { rng } from "../../core/rng.js";

/**
 * System for Exploration logic (Movement, Interaction, Visibility).
 */
export class ExplorationSystem {
    constructor({ rng: rngInstance = rng } = {}) {
        this.rng = rngInstance;
        this.randomGenerator = new RandomWalkGenerator({ rng: rngInstance });
        this.fixedGenerator = new FixedLayoutGenerator({ rng: rngInstance });
    }

    /**
     * Initializes a new session state with generated floors.
     * @param {Object} mapData - Definitions for maps.
     * @param {Object} context - { eventDefs, npcData, party, actors }
     * @returns {ExplorationState}
     */
    createSession(mapData, context) {
        const state = new ExplorationState();
        state.floors = mapData.map((meta, index) => this.generateFloor(meta, index, context));

        if (state.floors.length > 0) {
            const f = state.floors[0];
            state.playerX = f.startX;
            state.playerY = f.startY;
            f.discovered = true;
            this.revealAroundPlayer(state, 1); // Initial reveal
        }

        return state;
    }

    generateFloor(meta, index, { eventDefs, npcData, party, actors, rng: runRng }) {
        const generator = meta.layout ? this.fixedGenerator : this.randomGenerator;
        return generator.generate(meta, index, eventDefs, npcData, party, actors, { rng: runRng || this.rng });
    }

    /**
     * Attempts to move the player.
     * @param {ExplorationState} state
     * @param {number} dx
     * @param {number} dy
     * @param {import("../../objects/party.js").Game_Party} party
     * @returns {Object} A step, a stationary interaction, or a blocked intent.
     */
    move(state, dx, dy, party) {
        return this.interact(state, state.playerX + dx, state.playerY + dy, party);
    }

    interact(state, x, y, party) {
        if (!state.runActive) return { type: 'BLOCKED', reason: 'ended' };
        const { MAX_W, MAX_H } = state.config;
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= MAX_W || y >= MAX_H) {
            return { type: 'BLOCKED', reason: 'bounds' };
        }
        const distance = Math.abs(x - state.playerX) + Math.abs(y - state.playerY);
        if (distance > 1) return { type: 'BLOCKED', reason: 'distance' };

        const floor = state.floors[state.floorIndex];
        const event = floor.events.find(e => e.x === x && e.y === y);
        const wall = floor.tiles[y][x] === '#';
        if (event && (wall || event.isObstacle) && canSeeEvent(event, trapPerception(party))) {
            return { type: 'INTERACT', event };
        }
        if (wall) return { type: 'BLOCKED', reason: 'wall' };
        if (distance === 0) {
            // Let the player reopen stairs or a shop after dismissing it.
            return event ? { type: 'EVENT', event } : { type: 'BLOCKED', reason: 'self' };
        }

        state.playerX = x;
        state.playerY = y;
        this.revealAroundPlayer(state);
        const messages = party.onStep(floor.safe === true);
        const deaths = party.checkDeaths();
        state.runActive = !deaths.some(death => death.type === 'GAME_OVER');
        const result = { type: 'STEP', messages, deaths, event: null, reveal: null };
        if (!state.runActive) return result;

        for (const member of party.members) {
            const heal = Math.min(member.maxHp - member.hp, member.getPassiveValue('MOVE_HEAL'));
            if (member.hp > 0 && heal > 0) {
                member.hp += heal;
                messages.push({ msg: `[Passive] ${member.name} regenerates ${heal} HP.` });
            }
        }
        if (this.checkFloorExploration(state)) {
            result.reveal = floor.visited.map(row => row.slice());
            this.revealCurrentFloor(state);
        }
        if (event) {
            event.hidden = false;
            result.event = event;
        }
        for (const entity of floor.events) advanceChaser(entity, floor, x, y);
        return result;
    }

    removeEvent(state, floorIndex, x, y) {
        if (floorIndex < 0 || floorIndex >= state.floors.length) return;
        const floor = state.floors[floorIndex];
        const idx = floor.events.findIndex(e => e.x === x && e.y === y);
        if (idx !== -1) {
            floor.events.splice(idx, 1);
        }
    }

    /**
     * Reveals tiles around the player.
     * @param {ExplorationState} state
     * @param {number} radius
     */
    revealAroundPlayer(state, radius = 1) {
        const floor = state.floors[state.floorIndex];
        const px = state.playerX;
        const py = state.playerY;
        const { MAX_W, MAX_H } = state.config;

        const startX = Math.max(0, px - radius);
        const endX = Math.min(MAX_W - 1, px + radius);
        const startY = Math.max(0, py - radius);
        const endY = Math.min(MAX_H - 1, py + radius);

        for (let y = startY; y <= endY; y++) {
            for (let x = startX; x <= endX; x++) {
                floor.visited[y][x] = true;
            }
        }
    }

    checkFloorExploration(state) {
        const floor = state.floors[state.floorIndex];
        const { MAX_W, MAX_H } = state.config;
        if (floor.fullyRevealed) return false;

        for (let y = 0; y < MAX_H; y++) {
            for (let x = 0; x < MAX_W; x++) {
                if (floor.tiles[y][x] !== '#' && !floor.visited[y][x]) {
                    return false;
                }
            }
        }
        return true;
    }

    revealCurrentFloor(state, updateVisited = true) {
        const floor = state.floors[state.floorIndex];
        const { MAX_W, MAX_H } = state.config;
        floor.fullyRevealed = true;
        if (updateVisited) {
            for (let y = 0; y < MAX_H; y++) {
                for (let x = 0; x < MAX_W; x++) {
                    floor.visited[y][x] = true;
                }
            }
        }
    }

}
