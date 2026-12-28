import { randInt, pickWeighted, random, rng } from "../core/utils.js";
import { createEventRecord } from "../engine/rules/exploration.js";
import { EncounterRules } from "../engine/rules/encounter_rules.js";

/**
 * @class DungeonGenerator
 * @description Base class for dungeon generation algorithms.
 */
export class DungeonGenerator {
    constructor({ rng: rngInstance = rng } = {}) {
        this.MAX_W = 19;
        this.MAX_H = 19;
        this.rng = rngInstance;
    }

    /**
     * Generates a floor.
     * @param {Object} _meta
     * @param {number} _index
     * @param {Array} _eventDefs
     * @param {Array} _npcData
     * @param {import("../objects/party.js").Game_Party} _party
     * @param {Array} _actors
     * @param {{ rng?: import("../core/rng.js").RNG }} [_options]
     * @returns {Object} Floor object.
     */
    generate(_meta, _index, _eventDefs, _npcData, _party, _actors, _options = {}) {
        throw new Error("generate() must be implemented by subclass");
    }

    _initTiles() {
        return Array.from({ length: this.MAX_H }, () =>
            Array.from({ length: this.MAX_W }, () => "#")
        );
    }

    _initVisited() {
        return Array.from({ length: this.MAX_H }, () =>
            Array.from({ length: this.MAX_W }, () => false)
        );
    }

    /**
     * Populates events based on meta configuration and available empty tiles.
     * @param {Object} meta
     * @param {Array} eventDefs
     * @param {Array} floorCells - List of [x, y] coordinates that are valid floors.
     * @param {Array} npcData
     * @param {import("../objects/party.js").Game_Party} party
     * @param {Array} actors
     * @param {import("../core/rng.js").RNG} [rngInstance=this.rng]
     * @param {Array<Array<string>>|null} [tiles=null]
     * @returns {Array<Object>} List of plain serializable event records.
     */
    _populateEvents(meta, eventDefs, floorCells, npcData, party, actors, rngInstance = this.rng, tiles = null) {
        const events = [];
        const usedSet = new Set();

        // Helper to check usage
        const isUsed = (x, y) => usedSet.has(`${x},${y}`);
        const markUsed = (x, y) => usedSet.add(`${x},${y}`);

        // Helper to pick a random unused cell
        const pickCell = () => {
             // Filter floorCells that are not used
             const candidates = floorCells.filter(([x, y]) => !isUsed(x, y));
             if (candidates.length === 0) return null;
             return candidates[randInt(0, candidates.length - 1, rngInstance)];
        };

        // Helper to pick an unused interior wall cell adjacent to at least one floor tile
        const pickWallCell = () => {
            if (!tiles) return null;
            const candidates = [];
            for (let y = 1; y < this.MAX_H - 1; y++) {
                for (let x = 1; x < this.MAX_W - 1; x++) {
                    if (tiles[y][x] !== '#' || isUsed(x, y)) continue;
                    const adjFloor =
                        tiles[y - 1][x] === '.' ||
                        tiles[y + 1][x] === '.' ||
                        tiles[y][x - 1] === '.' ||
                        tiles[y][x + 1] === '.';
                    if (adjFloor) candidates.push([x, y]);
                }
            }
            if (candidates.length === 0) return null;
            return candidates[randInt(0, candidates.length - 1, rngInstance)];
        };

        if (meta.events) {
            // 1. Process Fixed Events first
            meta.events.filter(c => c.x !== undefined && c.y !== undefined).forEach(config => {
                 const def = eventDefs.find(e => e.id === config.id);
                 if (!def) return;

                 const eventData = this._createEventData(def, config, npcData, party, actors, meta.encounters, rngInstance);
                 events.push(createEventRecord(config.x, config.y, eventData));
                 markUsed(config.x, config.y);
            });

            // 2. Process Random Events
            meta.events.filter(c => c.x === undefined || c.y === undefined).forEach(config => {
                const def = eventDefs.find((e) => e.id === config.id);
                if (!def) return;

                let count = 0;
                if (config.count !== undefined) count = config.count;
                else if (config.min !== undefined && config.max !== undefined)
                    count = randInt(config.min, config.max, rngInstance);
                else if (config.chance !== undefined && random(rngInstance) < config.chance)
                    count = 1;

                for (let i = 0; i < count; i++) {
                    const pos = def.placement === 'wall' ? pickWallCell() : pickCell();
                    if (pos) {
                        const eventData = this._createEventData(def, config, npcData, party, actors, meta.encounters, rngInstance);
                        events.push(createEventRecord(pos[0], pos[1], eventData));
                        markUsed(pos[0], pos[1]);
                    }
                }
            });
        }
        return events;
    }

    _createEventData(def, config, npcData, party, actors, floorEncounters, rngInstance = this.rng) {
        const eventData = { ...def, ...config };

        // Special handling for NPC dynamic data
        const npcList = Array.isArray(npcData) ? npcData : Object.values(npcData || {});
        if (def.type === "npc" && npcList.length > 0 && !config.id.startsWith('npc_')) {
             // Only random NPCs if it's a generic 'npc' type, not specific 'npc_alicia'
            const npcDef = npcList[randInt(0, npcList.length - 1, rngInstance)];
            eventData.symbol = npcDef.char || "N";
            eventData.scripts = {
                onInteract: [{ type: "NPC_DIALOGUE", id: npcDef.id }]
            };
            // Retain original ID if needed, or update?
            // Usually generic NPCs get the specific ID for lookup, but let's be careful.
             eventData.id = npcDef.id;
        }

        // Determine Encounter and Sneak Attack for Battle events or Enemies
        if (def.type === 'enemy' || config.id === 'enemy' || def.id === 'enemy') {
            const encounters = config.encounters ?? floorEncounters;
            if (config.encounters || (!eventData.encounterData && encounters)) {
                eventData.encounterData = pickWeighted(encounters, rngInstance);
            }

            // 2. Initiative Check (Sneak Attack)
            if (party && !eventData.isSneakAttack) {
                const initResult = EncounterRules.determineInitiative(party, eventData, actors, rngInstance);
                Object.assign(eventData, initResult);
            }
        }

        return eventData;
    }

    _addStairsUp(floor, eventDefs, rngInstance = this.rng) {
        // Find valid neighbor
        const dirs = [
            [0, 1], [0, -1], [1, 0], [-1, 0]
        ];

        // Shuffle dirs to avoid bias
        for (let i = dirs.length - 1; i > 0; i--) {
            const j = randInt(0, i, rngInstance);
            [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
        }

        let placed = false;
        for (const [dx, dy] of dirs) {
            const tx = floor.startX + dx;
            const ty = floor.startY + dy;

            // Check bounds
            if (ty < 0 || ty >= this.MAX_H || tx < 0 || tx >= this.MAX_W) continue;

            // Check tile type (must be floor)
            if (floor.tiles[ty][tx] !== '.') continue;

            // Check if occupied by another event
            if (floor.events.some(e => e.x === tx && e.y === ty)) continue;

            // Place stairs up
            // We need definition from eventDefs?
            // Usually we have access to eventDefs in generate.
            // But here we are passing it.

            const def = eventDefs.find(e => e.id === 'stairs_up');
            if (!def) {
                console.warn("stairs_up definition not found");
                break;
            }

            const eventData = { ...def, x: tx, y: ty };
            floor.events.push(createEventRecord(tx, ty, eventData));
            placed = true;
            break;
        }

        if (!placed) {
             console.warn("Could not place stairs_up next to player.");
             // Fallback: Place under player if absolutely necessary?
             // Or just skip. Request was "next to player".
             // If impossible, we skip.
        }
    }
}

/**
 * @class RandomWalkGenerator
 * @description Generates maps using a random walk algorithm.
 */
export class RandomWalkGenerator extends DungeonGenerator {
    generate(meta, index, eventDefs, npcData, party, actors, options = {}) {
        const r = options.rng || this.rng;
        const tiles = this._initTiles();
        const visited = this._initVisited();

        const innerW = randInt(7, 11, r);
        const innerH = randInt(7, 11, r);
        const offsetX = Math.floor((this.MAX_W - innerW) / 2);
        const offsetY = Math.floor((this.MAX_H - innerH) / 2);

        let x = offsetX + Math.floor(innerW / 2);
        let y = offsetY + Math.floor(innerH / 2);

        tiles[y][x] = ".";
        const floorCells = [[x, y]];

        const steps = innerW * innerH * 3;
        const dirs = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ];

        for (let i = 0; i < steps; i++) {
            const [dx, dy] = dirs[randInt(0, dirs.length - 1, r)];
            const nx = x + dx;
            const ny = y + dy;
            if (
                nx >= offsetX &&
                nx < offsetX + innerW &&
                ny >= offsetY &&
                ny < offsetY + innerH
            ) {
                x = nx;
                y = ny;
                if (tiles[y][x] === "#") {
                    tiles[y][x] = ".";
                    floorCells.push([x, y]);
                }
            }
        }

        // Ensure minimum size
        if (floorCells.length < 10) {
            for (let iy = offsetY + 1; iy < offsetY + innerH - 1; iy++) {
                for (let ix = offsetX + 1; ix < offsetX + innerW - 1; ix++) {
                    if (tiles[iy][ix] === "#") {
                        tiles[iy][ix] = ".";
                        floorCells.push([ix, iy]);
                    }
                }
            }
        }

        const startPos = floorCells[floorCells.length - 1];
        const events = this._populateEvents(meta, eventDefs, floorCells.filter(c => c[0] !== startPos[0] || c[1] !== startPos[1]), npcData, party, actors, r, tiles);

        const floor = {
            id: "F" + (index + 1),
            title: meta.title,
            depth: meta.depth,
            intro: meta.intro,
            music: meta.music,
            image: meta.image,
            encounters: meta.encounters,
            treasures: meta.treasures,
            recruits: meta.recruits,
            safe: meta.safe,
            tiles,
            events,
            visited,
            startX: startPos[0],
            startY: startPos[1],
            discovered: false,
        };

        if (index > 0) {
            this._addStairsUp(floor, eventDefs, r);
        }

        return floor;
    }
}

export class FixedLayoutGenerator extends DungeonGenerator {
    generate(meta, index, eventDefs, npcData, party, actors, options = {}) {
        const r = options.rng || this.rng;
        const tiles = this._initTiles();
        const visited = this._initVisited();
        const floorCells = [];
        let startX = 0;
        let startY = 0;

        // Parse Layout
        // meta.layout is array of strings
        // We centre it? Or just assume it fits 19x19?
        // Let's assume it fits.

        meta.layout.forEach((row, y) => {
            [...row].forEach((char, x) => {
                if (y < this.MAX_H && x < this.MAX_W) {
                    if (char === 'S') {
                        startX = x;
                        startY = y;
                        tiles[y][x] = '.';
                        floorCells.push([x, y]);
                    } else if (char === '#') {
                        tiles[y][x] = '#';
                    } else {
                        // Treat any other character (including '.') as walkable floor
                        tiles[y][x] = '.';
                        floorCells.push([x, y]);
                    }
                }
            });
        });

        // Exclude start pos from random spawns
        const spawnCells = floorCells.filter(c => c[0] !== startX || c[1] !== startY);
        const events = this._populateEvents(meta, eventDefs, spawnCells, npcData, party, actors, r, tiles);

        const floor = {
            id: "F" + (index + 1),
            title: meta.title,
            depth: meta.depth,
            intro: meta.intro,
            music: meta.music,
            image: meta.image,
            encounters: meta.encounters,
            treasures: meta.treasures,
            recruits: meta.recruits,
            safe: meta.safe,
            tiles,
            events,
            visited,
            startX,
            startY,
            discovered: false
        };

        if (index > 0) {
            this._addStairsUp(floor, eventDefs, r);
        }

        return floor;
    }
}
