import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { runStorage } from "../../infrastructure/run_storage.js";
import { SessionSerializer } from "../../engine/session/serializer.js";
import { Scene_Battle } from "../scenes/battle.js";

/**
 * Owns local/multi-slot/file checkpoint save, load, and error reporting for Scene_Map.
 */
export class CheckpointController {
    constructor(scene) {
        this.scene = scene;
    }

    canSaveHere() {
        const activeScene = this.scene.sceneManager.currentScene();
        return !this.scene.inputLocked &&
            (activeScene === this.scene || (activeScene instanceof Scene_Battle && !activeScene.battleBusy));
    }

    saveGameLocal() {
        return this.saveCheckpoint(false, 1);
    }

    saveGameFile() {
        return this.saveCheckpoint(true);
    }

    saveCheckpoint(asFile, slotIndex = 1) {
        if (!this.canSaveHere()) {
            this.scene.setStatus("Finish the current event before saving.");
            return false;
        }
        try {
            const text = JSON.stringify(SessionSerializer.toJSON(this.scene.session), null, asFile ? 2 : undefined);
            if (asFile) runStorage.download(text);
            else runStorage.writeSlot(slotIndex, text);
            this.scene.logMessage(
                asFile
                    ? "[System] Save file generated."
                    : (slotIndex === 1 ? "[System] Game saved successfully." : `[System] Game saved to Slot ${slotIndex}.`)
            );
            AudioAdapter.play('UI_SELECT');
            return true;
        } catch (error) {
            this.reportSaveError(error, "Failed to save game.");
            return false;
        }
    }

    openSaveSlots() {
        this.scene.hud.closeMenus();
        const canSave = this.canSaveHere();
        const refresh = () => {
            this.scene.hudManager.saveSlotsWindow.setup(
                { slots: runStorage.listSlots(), canSave },
                {
                    onSave: (slot) => {
                        if (this.saveCheckpoint(false, slot)) refresh();
                    },
                    onLoad: (slot) => {
                        const raw = runStorage.readSlot(slot);
                        if (!raw) return;
                        this.scene.windowManager.close(this.scene.hudManager.saveSlotsWindow);
                        this.confirmLoad(`Load Slot ${slot}`, () => raw);
                    },
                    onDelete: (slot) => {
                        this.scene.showConfirm(`Delete saved game in Slot ${slot}?`, `Delete Slot ${slot}`, () => {
                            runStorage.clearSlot(slot);
                            this.scene.logMessage(`[System] Cleared Save Slot ${slot}.`);
                            AudioAdapter.play('UI_CANCEL');
                            refresh();
                        });
                    }
                }
            );
        };
        refresh();
        this.scene.windowManager.push(this.scene.hudManager.saveSlotsWindow);
    }

    loadGameLocal() {
        try {
            const text = runStorage.read();
            if (!text) {
                this.scene.logMessage("[System] No saved game found.", 'low');
                AudioAdapter.play('UI_ERROR');
                return;
            }
            this.confirmLoad("Load Game", () => text);
        } catch (error) {
            this.reportSaveError(error, "Failed to load game.");
        }
    }

    loadGameFile() {
        this.confirmLoad("Load Game File", async () => {
            const file = await runStorage.chooseFile();
            return file ? file.text() : null;
        });
    }

    confirmLoad(title, readText) {
        if (this.scene.inputLocked || this.scene.windowManager.stack.length) return;
        this.scene.hud.closeMenus();
        const original = this.scene.session;
        this.scene.showConfirm("Overwrite current game? Unsaved progress will be lost.", title, async () => {
            try {
                const text = await readText();
                if (text === null || this.scene.session !== original || this.scene.sceneManager.currentScene() !== this.scene) return;
                if (this.scene.inputLocked || this.scene.windowManager.stack.length) return;
                this.restoreCheckpoint(text);
                AudioAdapter.play('UI_SELECT');
            } catch (error) {
                this.reportSaveError(error, "Failed to load game.");
            }
        });
    }

    restoreCheckpoint(text) {
        const session = SessionSerializer.readCheckpoint(text, this.scene.dataManager);
        const previous = this.scene.session;
        this.scene.bindSession(session);
        try {
            this.scene.updateAll();
        } catch (error) {
            this.scene.bindSession(previous);
            this.scene.updateAll();
            throw error;
        }
        this.scene.currentInteractionEvent = null;
        this.scene.revealView = null;
        this.scene.hud.clearLog();
        this.scene.logMessage("Resumed game.");
        this.scene.setStatus(this.scene.runActive ? "Exploration" : "Run over.");
        this.scene.checkMusic();
        this.scene._resumeSuspendedState();
    }

    reportSaveError(error, message) {
        console.error(error);
        this.scene.logMessage(`[System] ${message}`, 'low');
        AudioAdapter.play('UI_ERROR');
    }
}
