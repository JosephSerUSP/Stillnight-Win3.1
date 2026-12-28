import { QuestLogState } from "./quest_state.js";
import { RunRecord } from "./run_record.js";
import { InterpreterState } from "./interpreter_state.js";

/**
 * Single runtime source of truth for an active run.
 * Holds party, exploration, quests, run record, optional suspended battle,
 * interpreter/dialogue cursor, and captured PRNG state.
 */
export class GameSession {
    constructor({
        party = null,
        exploration = null,
        quests = null,
        record = null,
        battle = null,
        interpreter = null,
        rng = null
    } = {}) {
        this.party = party;
        this.exploration = exploration;
        this.quests = quests || new QuestLogState();
        this.record = record || new RunRecord();
        this.battle = battle || null;
        this.interpreter = interpreter || new InterpreterState();
        this.rng = rng || null;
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
