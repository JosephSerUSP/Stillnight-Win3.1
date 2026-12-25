import { Game_Party } from "../../objects/party.js";
import { ExplorationSystem } from "../systems/exploration.js";
import { QuestLogState } from "./quest_state.js";
import { RunRecord } from "./run_record.js";
import { placeKeeper } from "../rules/chronicle.js";

/**
 * @param {Object} content - Authored game content.
 * @param {Object|null} [keeper] - The creature left below by the last victorious run.
 */
export function createRun(content, keeper = null) {
    const party = new Game_Party();
    party.createInitialMembers(content);
    const exploration = new ExplorationSystem().createSession(content.maps, {
        eventDefs: content.events,
        npcData: content.graphs,
        actors: content.actors,
        party
    });
    placeKeeper(exploration, keeper);
    return { party, exploration, quests: new QuestLogState(), record: new RunRecord(), battle: null, interpreter: null };
}
