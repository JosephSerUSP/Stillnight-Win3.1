import { Game_Party } from "../../objects/party.js";
import { ExplorationSystem } from "../systems/exploration.js";
import { QuestLogState } from "./quest_state.js";
import { RunRecord } from "./run_record.js";
import { InterpreterState } from "./interpreter_state.js";
import { GameSession } from "./game_session.js";
import { placeKeeper } from "../rules/chronicle.js";
import { RNG } from "../../core/rng.js";
import { createContentCatalog } from "../data/registry.js";

/**
 * @param {Object} content - Authored game content.
 * @param {Object|null} [keeper] - The creature left below by the last victorious run.
 * @param {{ rng?: RNG }} [options] - Optional session-scoped PRNG instance.
 * @returns {GameSession}
 */
export function createRun(content, keeper = null, { rng: runRng = null } = {}) {
    const catalog = createContentCatalog(content);
    const sessionRng = runRng instanceof RNG ? runRng : new RNG();
    const party = new Game_Party();
    party.createInitialMembers(content);
    const exploration = new ExplorationSystem({ rng: sessionRng }).createSession(content.maps, {
        eventDefs: content.events,
        npcData: content.graphs,
        actors: content.actors,
        party,
        rng: sessionRng
    });
    placeKeeper(exploration, keeper);
    return new GameSession({
        party,
        exploration,
        quests: new QuestLogState(),
        record: new RunRecord(),
        battle: null,
        interpreter: new InterpreterState(),
        rng: sessionRng,
        content: catalog
    });
}
