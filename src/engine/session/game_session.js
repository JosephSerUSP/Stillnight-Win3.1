import { QuestLogState } from "./quest_state.js";
import { RunRecord } from "./run_record.js";
import { InterpreterState } from "./interpreter_state.js";
import { RNG } from "../../core/rng.js";
import { createContentCatalog } from "../data/registry.js";

/**
 * Single runtime source of truth for an active run.
 * Holds party, exploration, quests, run record, optional suspended battle,
 * interpreter/dialogue cursor, an owned PRNG instance, and an immutable content catalog.
 */
export class GameSession {
    constructor({
        party = null,
        exploration = null,
        quests = null,
        record = null,
        battle = null,
        interpreter = null,
        rng = null,
        content = null
    } = {}) {
        this.party = party;
        this.exploration = exploration;
        this.quests = quests || new QuestLogState();
        this.record = record || new RunRecord();
        this.battle = battle || null;
        this.interpreter = interpreter || new InterpreterState();
        if (rng instanceof RNG) {
            this.rng = rng;
        } else {
            this.rng = new RNG();
            if (rng && typeof rng === 'object') {
                this.rng.setState(rng);
            }
        }
        this.content = createContentCatalog(content);
    }

    isActive() {
        return this.exploration?.runActive !== false;
    }

    setBattle(battleState) {
        this.battle = battleState || null;
    }

    clearBattle() {
        this.battle = null;
    }

    setDialogueCursor(cursor) {
        if (!this.interpreter) this.interpreter = new InterpreterState();
        this.interpreter.dialogue = cursor || null;
    }

    clearDialogueCursor() {
        if (this.interpreter) this.interpreter.dialogue = null;
    }
}
