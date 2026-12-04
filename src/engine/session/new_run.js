import { Game_Party } from "../../objects/party.js";
import { ExplorationSystem } from "../systems/exploration.js";
import { QuestLogState } from "./quest_state.js";

export function createRun(content) {
    const party = new Game_Party();
    party.createInitialMembers(content);
    const exploration = new ExplorationSystem().createSession(content.maps, {
        eventDefs: content.events,
        npcData: content.graphs,
        actors: content.actors,
        party
    });
    return { party, exploration, quests: new QuestLogState(), battle: null, interpreter: null };
}
