import {
  Window_Inventory,
  Window_Event,
  Window_Recruit,
  Window_Formation,
  Window_Inspect,
  Window_Evolution,
  Window_Confirm,
  Window_ConfirmEffect,
  Window_PartySelect,
  Window_EquipItemSelect,
  Window_Options,
  Window_AudioPlayer,
  Window_Quest,
  Window_QuestLog,
  Window_Help,
  Window_Info,
  Window_StackNav,
  Window_Epilogue,
  Window_Chronicle,
  Window_SaveSlots,
  Window_Bestiary,
  WindowLayer
} from "../windows/index.js";

/**
 * @class HUDManager
 * @description Manages the lifecycle and instantiation of UI windows for the exploration scene.
 */
export class HUDManager {
    /**
     * @param {import("../windows/index.js").WindowManager} windowManager
     * @param {HTMLElement} gameContainer
     */
    constructor(windowManager, gameContainer) {
        this.windowManager = windowManager;
        this.windowLayer = new WindowLayer();
        this.windowLayer.appendTo(gameContainer);

        this.inventoryWindow = new Window_Inventory();
        this.windowLayer.addChild(this.inventoryWindow);

        this.eventWindow = new Window_Event();
        this.windowLayer.addChild(this.eventWindow);

        this.recruitWindow = new Window_Recruit();
        this.windowLayer.addChild(this.recruitWindow);

        this.questWindow = new Window_Quest();
        this.windowLayer.addChild(this.questWindow);

        this.questLogWindow = new Window_QuestLog();
        this.windowLayer.addChild(this.questLogWindow);

        this.formationWindow = new Window_Formation();
        this.windowLayer.addChild(this.formationWindow);

        this.inspectWindow = new Window_Inspect();
        this.windowLayer.addChild(this.inspectWindow);

        this.evolutionWindow = new Window_Evolution();
        this.windowLayer.addChild(this.evolutionWindow);

        this.confirmWindow = new Window_Confirm();
        this.windowLayer.addChild(this.confirmWindow);

        this.confirmEffectWindow = new Window_ConfirmEffect();
        this.windowLayer.addChild(this.confirmEffectWindow);

        this.partySelectWindow = new Window_PartySelect();
        this.windowLayer.addChild(this.partySelectWindow);

        this.equipItemSelectWindow = new Window_EquipItemSelect();
        this.windowLayer.addChild(this.equipItemSelectWindow);

        this.optionsWindow = new Window_Options();
        this.windowLayer.addChild(this.optionsWindow);

        this.audioWindow = new Window_Options("Audio Settings", "audio-settings-window");
        this.windowLayer.addChild(this.audioWindow);

        this.audioPlayerWindow = new Window_AudioPlayer();
        this.windowLayer.addChild(this.audioPlayerWindow);

        this.helpWindow = new Window_Help();
        this.windowLayer.addChild(this.helpWindow);

        this.infoWindow = new Window_Info();
        this.windowLayer.addChild(this.infoWindow);

        this.cardListWindow = new Window_StackNav({ embedded: false, title: "Cards (Floors)", width: 320, height: 460 });
        this.windowLayer.addChild(this.cardListWindow);

        this.epilogueWindow = new Window_Epilogue();
        this.windowLayer.addChild(this.epilogueWindow);

        this.chronicleWindow = new Window_Chronicle();
        this.windowLayer.addChild(this.chronicleWindow);

        this.saveSlotsWindow = new Window_SaveSlots();
        this.windowLayer.addChild(this.saveSlotsWindow);

        this.bestiaryWindow = new Window_Bestiary();
        this.windowLayer.addChild(this.bestiaryWindow);

        this.setupDefaultCloseHandlers();
    }

    setupDefaultCloseHandlers() {
        const close = (w) => this.windowManager.close(w);
        this.evolutionWindow.onUserClose = () => close(this.evolutionWindow);
        this.confirmWindow.onUserClose = () => close(this.confirmWindow);
        this.confirmEffectWindow.onUserClose = () => close(this.confirmEffectWindow);
        this.partySelectWindow.onUserClose = () => close(this.partySelectWindow);
        this.equipItemSelectWindow.onUserClose = () => close(this.equipItemSelectWindow);
        this.optionsWindow.onUserClose = () => close(this.optionsWindow);
        this.audioWindow.onUserClose = () => close(this.audioWindow);
        this.audioPlayerWindow.onUserClose = () => close(this.audioPlayerWindow);
        this.infoWindow.onUserClose = () => close(this.infoWindow);
        this.helpWindow.onUserClose = () => close(this.helpWindow);
        this.questWindow.onUserClose = () => close(this.questWindow);
        this.questLogWindow.onUserClose = () => close(this.questLogWindow);
        this.epilogueWindow.onUserClose = () => close(this.epilogueWindow);
        this.chronicleWindow.onUserClose = () => close(this.chronicleWindow);
        this.saveSlotsWindow.onUserClose = () => close(this.saveSlotsWindow);
        this.bestiaryWindow.onUserClose = () => close(this.bestiaryWindow);
        this.cardListWindow.onUserClose = () => close(this.cardListWindow);
    }

    getSharedWindows() {
        return {
            formation: this.formationWindow,
            inventory: this.inventoryWindow,
            partySelect: this.partySelectWindow,
            confirmEffect: this.confirmEffectWindow,
            confirm: this.confirmWindow,
            equipItemSelect: this.equipItemSelectWindow,
        };
    }
}
