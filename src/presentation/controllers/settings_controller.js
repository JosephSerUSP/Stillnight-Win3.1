import { ThemeManager } from "../managers/theme.js";
import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { SettingsAdapter } from "../../adapters/settings_adapter.js";
import { selectRunInfo } from "../selectors/exploration.js";
import { selectQuestLog } from "../selectors/quest.js";
import { selectBestiary } from "../selectors/bestiary.js";
import { bestiaryStorage } from "../../infrastructure/bestiary_storage.js";

/**
 * Owns auxiliary desktop dialogs for Scene_Map: Teleport, Quests, Help, Info,
 * General Settings, and Audio Settings.
 */
export class SettingsController {
    constructor(scene) {
        this.scene = scene;
    }

    get windowManager() { return this.scene.windowManager; }
    get hudManager() { return this.scene.hudManager; }

    openTeleportPopup() {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        this.scene.hud.closeMenus();
        this.scene.updateCardHeader();
        this.scene.updateCardList();
        if (this.hudManager.cardListWindow) {
            this.windowManager.push(this.hudManager.cardListWindow);
        }
    }

    openQuests() {
        this.scene.hud.closeMenus();
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        const questView = selectQuestLog(this.scene.session.quests, this.scene.dataManager);
        this.hudManager.questLogWindow.setup(questView);
        this.windowManager.push(this.hudManager.questLogWindow);
    }

    openHelp() {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        this.windowManager.push(this.hudManager.helpWindow);
    }

    openBestiary() {
        this.scene.hud.closeMenus();
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        const view = selectBestiary(bestiaryStorage.read(), this.scene.dataManager);
        this.hudManager.bestiaryWindow.setup(view);
        this.windowManager.push(this.hudManager.bestiaryWindow);
    }

    openInfo(mode = "game") {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        this.hudManager.infoWindow.setInfo(mode, mode === "run" ? selectRunInfo(this.scene.session) : undefined);
        this.windowManager.push(this.hudManager.infoWindow);
    }

    openSettings() {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;

        const themes = ThemeManager.getThemes().map(t => ({
            label: t.name,
            value: t.id
        }));

        const options = [
            {
                label: "Theme",
                type: "select",
                value: ThemeManager.getCurrentThemeId(),
                options: themes,
                onChange: (val) => {
                    ThemeManager.applyTheme(val);
                    AudioAdapter.play('UI_SELECT');
                }
            },
            {
                label: "Audio Settings",
                type: "action",
                action: () => this.openAudioSettings()
            },
            {
                label: "Audio Player",
                type: "action",
                action: () => {
                    this.windowManager.push(this.hudManager.audioPlayerWindow);
                    AudioAdapter.play('UI_SELECT');
                }
            },
            {
                label: "Auto Battle",
                type: "toggle",
                value: SettingsAdapter.autoBattle,
                onChange: (_val) => {
                    SettingsAdapter.toggleAutoBattle();
                    AudioAdapter.play('UI_SELECT');
                }
            },
            {
                label: "Battle Speed",
                type: "select",
                value: SettingsAdapter.battleSpeed,
                options: [
                    { label: "Normal", value: "normal" },
                    { label: "Fast", value: "fast" },
                    { label: "Instant", value: "instant" }
                ],
                onChange: (val) => {
                    SettingsAdapter.setBattleSpeed(val);
                    AudioAdapter.play('UI_SELECT');
                }
            },
            {
                label: "Window Animations",
                type: "toggle",
                value: SettingsAdapter.windowAnimations,
                onChange: (val) => {
                    SettingsAdapter.setWindowAnimations(val);
                    AudioAdapter.play('UI_SELECT');
                }
            }
        ];

        this.hudManager.optionsWindow.setup(options);
        this.windowManager.push(this.hudManager.optionsWindow);
    }

    openAudioSettings() {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        const options = [
            {
                label: "Master",
                type: "slider",
                value: SettingsAdapter.masterVolume,
                onChange: (val) => {
                    if (typeof SettingsAdapter.setMasterVolume === 'function') {
                        SettingsAdapter.setMasterVolume(val);
                    }
                    AudioAdapter.updateVolumes();
                }
            },
            {
                label: "Music",
                type: "slider",
                value: SettingsAdapter.musicVolume,
                onChange: (val) => {
                    if (typeof SettingsAdapter.setMusicVolume === 'function') {
                        SettingsAdapter.setMusicVolume(val);
                    }
                    AudioAdapter.updateVolumes();
                }
            },
            {
                label: "SFX",
                type: "slider",
                value: SettingsAdapter.sfxVolume,
                onChange: (val) => {
                    if (typeof SettingsAdapter.setSfxVolume === 'function') {
                        SettingsAdapter.setSfxVolume(val);
                    }
                    AudioAdapter.updateVolumes();
                }
            }
        ];
        this.hudManager.audioWindow.setup(options);
        this.windowManager.push(this.hudManager.audioWindow);
    }
}
