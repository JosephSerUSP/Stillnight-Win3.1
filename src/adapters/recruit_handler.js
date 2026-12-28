import { AudioAdapter } from "./audio_adapter.js";
import { bestiaryStorage } from "../infrastructure/bestiary_storage.js";
import { renderCreatureInfo } from "../presentation/windows/index.js";
import { Game_Battler } from "../objects/battler.js";
import { randInt } from "../core/utils.js";

/**
 * Handles recruitment encounter UI, purchasing, and party slot replacement.
 */
export class RecruitHandler {
    constructor(adapter) {
        this.adapter = adapter;
        this._onRecruitCallback = null;
    }

    get scene() { return this.adapter.scene; }
    get dataManager() { return this.adapter.dataManager; }
    get windowManager() { return this.adapter.windowManager; }
    get party() { return this.adapter.party; }
    get map() { return this.adapter.map; }
    get session() { return this.adapter.session; }

    openRecruitEvent(options = {}) {
        const { forcedId, cost: forcedCost, onRecruit } = options;
        this._onRecruitCallback = onRecruit;

        let recruit;
        if (forcedId) {
            recruit = this.dataManager.actors.find(a => a.id === forcedId);
        }

        if (!recruit) {
            const r = this.session?.rng;
            const floor = this.map.floors[this.map.floorIndex];
            if (floor && floor.recruits && floor.recruits.length > 0) {
                const recruitId = floor.recruits[randInt(0, floor.recruits.length - 1, r)];
                recruit = this.dataManager.actors.find(a => a.id === recruitId);
            }
            if (!recruit) {
                const availableCreatures = this.dataManager.actors.filter(creature => creature.isRecruitable);
                if (availableCreatures.length === 0) {
                    this.scene.logMessage(this.dataManager.terms.recruit.no_one_here);
                    return;
                }
                recruit = availableCreatures[randInt(0, availableCreatures.length - 1, r)];
            }
        }

        const cost = forcedCost !== undefined ? forcedCost : randInt(25, 75, this.session?.rng);

        renderCreatureInfo(this.scene.hudManager.recruitWindow.bodyEl, recruit, {
            showElement: true,
            showEquipment: true,
            showPassives: true,
            showSkills: true,
            showFlavor: true,
            dataManager: this.dataManager
        });

        this.scene.hudManager.recruitWindow.buttonsEl.innerHTML = "";
        const joinBtn = document.createElement("button");
        joinBtn.className = "win-btn";
        joinBtn.textContent = `Pay ${cost} Gold`;
        joinBtn.addEventListener("click", () => {
            if (this.party.gold >= cost) {
                this.attemptRecruit(recruit, cost);
            } else {
                this.scene.logMessage(`[Recruit] You don't have enough gold.`);
                this.closeRecruitEvent();
            }
        });
        const declineBtn = document.createElement("button");
        declineBtn.className = "win-btn";
        declineBtn.textContent = "Decline";
        declineBtn.addEventListener("click", () => {
            this.scene.logMessage(`[Recruit] You decline ${recruit.name}'s offer.`);
            this.closeRecruitEvent();
        });
        this.scene.hudManager.recruitWindow.buttonsEl.appendChild(joinBtn);
        this.scene.hudManager.recruitWindow.buttonsEl.appendChild(declineBtn);

        this.windowManager.push(this.scene.hudManager.recruitWindow);
        this.scene.setStatus("Recruit encountered.");
        AudioAdapter.play('UI_SELECT');
    }

    closeRecruitEvent() {
        this._onRecruitCallback = null;
        this.windowManager.close(this.scene.hudManager.recruitWindow);
        this.scene.setStatus("Exploration");
    }

    attemptRecruit(recruit, cost = 0) {
        if (this.party.hasEmptySlot()) {
            this.party.gold -= cost;
            this.party.addMember(Game_Battler.create(recruit));
            bestiaryStorage.recordRecruit(recruit.actorData?.id || recruit.id);
            this.scene.logMessage(`[Recruit] ${recruit.name} joins your party.`);
            this.scene.setStatus(
                this.dataManager.terms.recruit.recruited.replace("{0}", recruit.name)
            );

            if (this._onRecruitCallback) {
                this._onRecruitCallback();
                this._onRecruitCallback = null;
            }

            this.adapter.clearEventTile();
            this.closeRecruitEvent();
            this.scene.updateAll();
            return;
        }
        this.scene.hudManager.recruitWindow.bodyEl.innerHTML =
            this.dataManager.terms.recruit.party_full;
        this.scene.hudManager.recruitWindow.buttonsEl.innerHTML = "";
        this.party.slots.forEach((m, slotIndex) => {
            if (!m || slotIndex === 4 || m.role === 'Summoner') return;
            const btn = document.createElement("button");
            btn.className = "win-btn";
            btn.textContent = m.name;
            btn.addEventListener("click", () => {
                this.replaceMemberWithRecruit(slotIndex, recruit, cost);
            });
            this.scene.hudManager.recruitWindow.buttonsEl.appendChild(btn);
        });
        const cancelBtn = document.createElement("button");
        cancelBtn.className = "win-btn";
        cancelBtn.textContent = "Cancel";
        cancelBtn.addEventListener("click", () => {
            this.scene.logMessage(this.dataManager.terms.recruit.decide_not_to_replace);
            this.closeRecruitEvent();
        });
        this.scene.hudManager.recruitWindow.buttonsEl.appendChild(cancelBtn);
    }

    replaceMemberWithRecruit(slotIndex, recruit, cost = 0) {
        if (slotIndex === 4) return;
        const replaced = this.party.slots[slotIndex];
        if (!replaced || replaced.role === 'Summoner') return;
        this.party.gold -= cost;
        this.scene.logMessage(
            this.dataManager.terms.recruit.replace_member
                .replace("{0}", replaced.name)
                .replace("{1}", recruit.name)
        );
        this.party.replaceMember(slotIndex, Game_Battler.create(recruit));
        bestiaryStorage.recordRecruit(recruit.actorData?.id || recruit.id);

        if (this._onRecruitCallback) {
            this._onRecruitCallback();
            this._onRecruitCallback = null;
        }

        this.adapter.clearEventTile();
        this.scene.updateAll();
        this.closeRecruitEvent();
    }
}
