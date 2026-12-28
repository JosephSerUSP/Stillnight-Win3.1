import { Scene_Base } from "./base.js";
import { Scene_Map } from "./map.js";
import { ThemeManager } from "../managers/theme.js";
import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { Registry } from "../../engine/data/registry.js";
import { SessionSerializer } from "../../engine/session/serializer.js";
import { runStorage } from "../../infrastructure/run_storage.js";

/**
 * Initial composition scene: acquires content, initializes content-dependent
 * presentation services, restores session state, then enters the map.
 */
export class Scene_Boot extends Scene_Base {
    constructor(contentLoader, sceneManager, windowManager) {
        super(contentLoader, windowManager);
        this.sceneManager = sceneManager;
    }

    async start() {
        await this.contentLoader.loadData();

        Registry.set('items', this.contentLoader.items);
        Registry.set('skills', this.contentLoader.skills);
        Registry.set('actors', this.contentLoader.actors);
        if (this.contentLoader.elements) Registry.set('elements', this.contentLoader.elements);
        if (this.contentLoader.passives) Registry.set('passives', this.contentLoader.passives);
        if (this.contentLoader.states) Registry.set('states', this.contentLoader.states);
        if (this.contentLoader.enemies) Registry.set('enemies', this.contentLoader.enemies);
        if (this.contentLoader.quests) Registry.set('quests', this.contentLoader.quests);

        ThemeManager.init(this.contentLoader.themes);
        if (this.contentLoader.sounds) {
            await AudioAdapter.initialize(this.contentLoader.sounds);
        }

        let session;
        try {
            const text = runStorage.read();
            if (text) session = SessionSerializer.readCheckpoint(text, this.contentLoader);
        } catch (error) {
            console.error("Failed to load save:", error);
        }
        this.sceneManager.replace(new Scene_Map(this.contentLoader, this.sceneManager, this.windowManager, session));
    }
}
