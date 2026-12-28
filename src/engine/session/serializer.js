import { Game_Party } from "../../objects/party.js";
import { Game_Battler } from "../../objects/battler.js";
import { Registry, createContentCatalog } from "../data/registry.js";
import { ExplorationState } from "./exploration_state.js";
import { BattleState } from "./battle_state.js";
import { InterpreterState } from "./interpreter_state.js";
import { QuestLogState } from "./quest_state.js";
import { GameSession } from "./game_session.js";
import { RunRecord } from "./run_record.js";
import { WARDEN_EVENT } from "../rules/chronicle.js";
import { RNG, rng } from "../../core/rng.js";

function cloneData(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

// Before the Warden had its own event, any battle on the last floor became the boss fight.
function restoreWarden(floors) {
    const events = floors[floors.length - 1].events;
    if (floors.some(floor => floor.events.some(event => event.id === WARDEN_EVENT))) return;
    const guard = events.find(event => event.type === 'enemy');
    if (guard) guard.encounterData = { id: 'eternalWarden' };
}

// Older saves could include the equipment picker's display label and previous owner.
function restoreItem(item) {
    if (!item || !('equippedMember' in item || 'equippedBy' in item)) return item;
    const { equippedMember: _owner, equippedBy: _label, ...gear } = item;
    return gear;
}

export class SessionSerializer {
    /**
     * Serializes the session state to a JSON-compatible object.
     * @param {Object} session - The session object { party, exploration, battle, interpreter }.
     * @returns {Object}
     */
    static toJSON(session) {
        return {
            version: 1,
            timestamp: Date.now(),
            party: this.serializeParty(session.party),
            exploration: session.exploration ? this.serializeExploration(session.exploration) : null,
            battle: session.battle ? this.serializeBattle(session.battle) : null,
            interpreter: session.interpreter ? this.serializeInterpreter(session.interpreter) : null,
            quests: session.quests ? this.serializeQuestLog(session.quests) : null,
            record: session.record ? JSON.parse(JSON.stringify(session.record)) : null,
            rng: typeof session.rng?.getState === 'function'
                ? session.rng.getState()
                : (session.rng ? cloneData(session.rng) : rng.getState())
        };
    }

    /**
     * Restores the session state from a JSON object.
     * @param {Object} json - The serialized data.
     * @param {Object|null} [content=null] - Optional content catalog/loader source.
     * @returns {GameSession|null} The session object.
     */
    static fromJSON(json, content = null) {
        if (!json) return null;

        const catalog = createContentCatalog(content);
        const session = {};
        session.party = this.deserializeParty(json.party, catalog);

        if (json.exploration) {
            session.exploration = this.deserializeExploration(json.exploration);
        }

        if (json.battle) {
            session.battle = this.deserializeBattle(json.battle, session.party, catalog);
        }

        if (json.interpreter) {
            session.interpreter = this.deserializeInterpreter(json.interpreter);
        }

        if (json.quests) {
            session.quests = this.deserializeQuestLog(json.quests);
        }

        if (!session.quests) {
            session.quests = new QuestLogState();
        }

        session.record = Object.assign(new RunRecord(), json.record);
        const sessionRng = new RNG();
        if (json.rng) {
            sessionRng.setState(json.rng);
        }
        session.rng = json.rng ? sessionRng : null;
        session.content = catalog;

        return new GameSession(session);
    }

    // A player checkpoint must contain a playable map. The lower-level codec
    // also handles partial sessions used by engine tools.
    static readCheckpoint(text, content = null) {
        const data = JSON.parse(text);
        if (data?.version !== 1 || !Array.isArray(data.party?.slots) || !Array.isArray(data.exploration?.floors)) {
            throw new Error("Expected a version 1 Stillnight map save.");
        }
        const session = this.fromJSON(data, content);
        const map = session.exploration;
        if (!map?.config || typeof map.config !== 'object') {
            throw new Error("The saved map is incomplete.");
        }
        const { MAX_W, MAX_H } = map.config;
        const inBounds = (value, limit) => Number.isInteger(value) && value >= 0 && value < limit;
        const isGrid = grid => Array.isArray(grid) && grid.length === MAX_H &&
            grid.every(row => Array.isArray(row) && row.length === MAX_W);
        if (!inBounds(map.floorIndex, map.floors.length) || !inBounds(map.playerX, MAX_W) ||
            !inBounds(map.playerY, MAX_H) || !map.floors.every(floor =>
                isGrid(floor.tiles) && isGrid(floor.visited) && Array.isArray(floor.events))) {
            throw new Error("The saved map is incomplete.");
        }
        restoreWarden(map.floors);
        if (data.exploration.runActive === undefined && session.party.summoner?.hp <= 0) {
            map.runActive = false;
        }
        return session;
    }

    // --- Party ---

    static serializeParty(party) {
        if (!party) return null;
        return {
            gold: party.gold,
            inventory: cloneData(party.inventory || []),
            slots: party.slots.map(s => s ? this.serializeBattler(s) : null),
            knownWords: cloneData(party.knownWords || []),
            variables: cloneData(party.variables || {}),
            storyFlags: cloneData(party.storyFlags || {})
        };
    }

    static deserializeParty(data, content = null) {
        if (!data) return new Game_Party();
        const party = new Game_Party();
        party.gold = data.gold;
        party.inventory = (data.inventory || []).map(restoreItem);
        party.knownWords = data.knownWords || [];
        party.storyFlags = data.storyFlags || {};
        party.variables = data.variables || {};

        if (Array.isArray(data.slots)) {
            party.slots = data.slots.map(s => s ? this.deserializeBattler(s, content) : null);
        }
        return party;
    }

    // --- Battler ---

    static serializeBattler(battler) {
        // Battler has a link to actorData (static). We only save the ID.
        return {
            actorId: battler.actorData ? battler.actorData.id : battler.id,
            name: battler.name,
            level: battler.level,
            xp: battler.xp,
            hp: battler.hp,
            mp: battler.mp,
            _baseMaxHp: battler._baseMaxHp,
            _baseMaxMp: battler._baseMaxMp,
            _baseElements: cloneData(battler._baseElements),
            equipmentItem: cloneData(battler.equipmentItem),
            skills: cloneData(battler.skills),
            passives: cloneData(battler.passives),
            states: cloneData(battler.states),
            spriteKey: battler.spriteKey,
            flavor: battler.flavor,
            isEnemy: battler.isEnemy,
            ...(battler.phase !== undefined ? { phase: battler.phase } : {}),
            ...(battler.patternStep !== undefined ? { patternStep: battler.patternStep } : {})
        };
    }

    static deserializeBattler(data, content = null) {
        const actors = content?.get?.('actors') || Registry.get('actors') || [];
        const actorData = actors.find(a => a.id === data.actorId) || { id: data.actorId };

        // Use create but we want to manually restore state
        const battler = new Game_Battler(actorData, 1, data.isEnemy);

        // Restore properties
        battler.name = data.name;
        battler.level = data.level;
        battler.xp = data.xp;
        battler.hp = data.hp;
        battler.mp = data.mp;
        battler._baseMaxHp = data._baseMaxHp;
        battler._baseMaxMp = data._baseMaxMp;
        battler._baseElements = data._baseElements;
        battler.equipmentItem = restoreItem(data.equipmentItem);
        battler.skills = data.skills || [];
        battler.passives = data.passives || [];
        battler.states = data.states || [];
        battler.spriteKey = data.spriteKey;
        battler.flavor = data.flavor;
        if (data.phase !== undefined) battler.phase = data.phase;
        if (data.patternStep !== undefined) battler.patternStep = data.patternStep;
        // isEnemy is handled in constructor but safe to set again if needed (it's used for scaling)

        return battler;
    }

    // --- Exploration ---

    static serializeExploration(exploration) {
        // Pure data
        return JSON.parse(JSON.stringify(exploration));
    }

    static deserializeExploration(data) {
        const state = new ExplorationState();
        Object.assign(state, data);
        return state;
    }

    // --- Battle ---

    static serializeBattle(battle) {
        const partySlots = battle.participants?.party?.slots || [];
        const enemies = battle.participants?.enemies || [];
        const encodeRef = (battler) => {
            if (!battler) return null;
            const enemyIdx = enemies.indexOf(battler);
            if (enemyIdx !== -1) return { side: 'enemy', index: enemyIdx };
            const partyIdx = partySlots.indexOf(battler);
            if (partyIdx !== -1) return { side: 'party', index: partyIdx };
            return null;
        };

        const encodedQueue = Array.isArray(battle.turnQueue)
            ? battle.turnQueue.map(entry => ({
                index: entry.index,
                isEnemy: !!entry.isEnemy,
                totalSpeed: entry.totalSpeed,
                battlerRef: encodeRef(entry.battler),
                action: entry.action ? {
                    subjectRef: encodeRef(entry.action.subject),
                    targetRef: encodeRef(entry.action.target),
                    skillId: entry.action.skillId ?? null,
                    itemId: entry.action.itemId ?? null,
                    speed: entry.action.speed ?? 0
                } : null
            }))
            : [];

        return {
            round: battle.round || 0,
            tileX: battle.tileX || 0,
            tileY: battle.tileY || 0,
            isSneakAttack: !!battle.isSneakAttack,
            isPlayerFirstStrike: !!battle.isPlayerFirstStrike,
            actionTakenThisTurn: !!battle.actionTakenThisTurn,
            isBossBattle: !!battle.isBossBattle,
            result: battle.result ? cloneData(battle.result) : null,
            turnQueue: encodedQueue,
            participants: {
                party: 'REF_PARTY',
                enemies: enemies.map(e => this.serializeBattler(e))
            }
        };
    }

    static deserializeBattle(data, party, content = null) {
        const enemies = (data.participants?.enemies || []).map(e => this.deserializeBattler(e, content));
        const battle = new BattleState({ party, enemies });
        battle.round = data.round || 0;
        battle.tileX = data.tileX || 0;
        battle.tileY = data.tileY || 0;
        battle.isSneakAttack = !!data.isSneakAttack;
        battle.isPlayerFirstStrike = !!data.isPlayerFirstStrike;
        battle.actionTakenThisTurn = !!data.actionTakenThisTurn;
        battle.isBossBattle = !!data.isBossBattle;
        battle.result = data.result ? cloneData(data.result) : null;

        const resolveRef = (ref) => {
            if (!ref) return null;
            if (ref.side === 'enemy') return enemies[ref.index] || null;
            if (ref.side === 'party') return party?.slots?.[ref.index] || null;
            return null;
        };

        battle.turnQueue = Array.isArray(data.turnQueue)
            ? data.turnQueue.map(entry => {
                const battler = entry.battlerRef ? resolveRef(entry.battlerRef) : null;
                if (!battler) return null;
                let action = null;
                if (entry.action) {
                    const item = entry.action.skillId
                        ? (content?.getSkill?.(entry.action.skillId) ?? Registry.getSkill(entry.action.skillId))
                        : (entry.action.itemId ? (content?.getItem?.(entry.action.itemId) ?? Registry.getItem(entry.action.itemId)) : null);
                    action = {
                        subject: resolveRef(entry.action.subjectRef) || battler,
                        target: resolveRef(entry.action.targetRef),
                        skillId: entry.action.skillId ?? undefined,
                        itemId: entry.action.itemId ?? undefined,
                        speed: entry.action.speed ?? 0,
                        item
                    };
                }
                return {
                    battler,
                    index: entry.index,
                    isEnemy: !!entry.isEnemy,
                    totalSpeed: entry.totalSpeed ?? 0,
                    action
                };
            }).filter(Boolean)
            : [];

        return battle;
    }

    // --- Interpreter ---

    static serializeInterpreter(interpreter) {
        return {
            stack: cloneData(interpreter.stack || []),
            locals: cloneData(interpreter.locals || {}),
            waitMode: interpreter.waitMode || null,
            waitValue: interpreter.waitValue || 0,
            dialogue: interpreter.dialogue ? cloneData(interpreter.dialogue) : null
        };
    }

    static deserializeInterpreter(data) {
        const state = new InterpreterState();
        state.stack = Array.isArray(data?.stack) ? cloneData(data.stack) : [];
        state.locals = data?.locals ? cloneData(data.locals) : {};
        state.waitMode = data?.waitMode || null;
        state.waitValue = data?.waitValue || 0;
        state.dialogue = data?.dialogue ? cloneData(data.dialogue) : null;
        return state;
    }

    // --- Quest Log ---

    static serializeQuestLog(log) {
        return JSON.parse(JSON.stringify(log));
    }

    static deserializeQuestLog(data) {
        const state = new QuestLogState();
        Object.assign(state, data);
        return state;
    }
}
