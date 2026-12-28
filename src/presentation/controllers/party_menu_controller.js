import { Game_Battler } from "../../objects/battler.js";
import { useConsumableItem } from "../../engine/rules/item_use.js";
import { ProgressionSystem } from "../../engine/systems/progression.js";
import { RunSystem } from "../../engine/systems/run.js";
import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { selectPartyHUD } from "../selectors/party.js";
import { selectInventory } from "../selectors/inventory.js";
import { selectBattlerDetails } from "../selectors/details.js";

/**
 * Owns Formation, Inventory, Item Usage, Inspect, Equipment, Evolution,
 * and Sacrifice flows for Scene_Map.
 */
export class PartyMenuController {
    constructor(scene) {
        this.scene = scene;
    }

    get party() { return this.scene.party; }
    get windowManager() { return this.scene.windowManager; }
    get hudManager() { return this.scene.hudManager; }

    openFormation() {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        this.windowManager.push(this.hudManager.formationWindow);

        const handleSwap = (idx1, idx2) => {
            if (this.party.reorderMembers(idx1, idx2)) {
                AudioAdapter.play('UI_SELECT');
                const newView = selectPartyHUD(this.party, this.scene.getContext());
                this.hudManager.formationWindow.refresh(newView, () => {}, handleSwap);
                this.scene.updateParty();
                this.scene.logMessage("[Formation] Party order changed.");
                return true;
            }
            return false;
        };

        const partyView = selectPartyHUD(this.party, this.scene.getContext());
        this.hudManager.formationWindow.refresh(partyView, () => {}, handleSwap);
    }

    closeFormation() {
        this.windowManager.close(this.hudManager.formationWindow);
    }

    openInventory() {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        this.windowManager.push(this.hudManager.inventoryWindow);
        const items = selectInventory(this.party);
        this.hudManager.inventoryWindow.setup(
            items,
            (item, action) => this.onInventoryAction(item, action),
            (item) => this.confirmDiscard(item)
        );
    }

    closeInventory() {
        this.windowManager.close(this.hudManager.inventoryWindow);
    }

    onInventoryAction(item, action) {
        if (action === 'use') {
            if (item.type === 'equipment') return;

            const recruitEffect = item.effects && item.effects.find(e => e.type === 'recruit_egg');
            if (recruitEffect) {
                const recruitId = recruitEffect.value;
                this.windowManager.close(this.hudManager.inventoryWindow);
                this.scene.interpreter.openRecruitEvent({
                    forcedId: recruitId,
                    cost: 0,
                    onRecruit: () => this.discardItem(item)
                });
                return;
            }

            this.hudManager.partySelectWindow.setup(this.party, `Use ${item.name} on:`, (target) => {
                this.windowManager.close(this.hudManager.partySelectWindow);
                this.hudManager.confirmEffectWindow.setupUse(target, item, () => {
                    this.windowManager.close(this.hudManager.confirmEffectWindow);
                    this.useItem(item, target);
                });
                this.windowManager.push(this.hudManager.confirmEffectWindow);
            }, this.scene.getContext());
            this.windowManager.push(this.hudManager.partySelectWindow);
        } else if (action === 'equip') {
            this.hudManager.partySelectWindow.setup(this.party, `Equip ${item.name} on:`, (target) => {
                this.windowManager.close(this.hudManager.partySelectWindow);
                this.checkEquip(target, item);
            }, this.scene.getContext());
            this.windowManager.push(this.hudManager.partySelectWindow);
        }
    }

    checkEquip(target, item) {
        const oldItem = target.equipmentItem;
        let swapMsg = null;
        if (item && item.equippedMember && item.equippedMember !== target) {
            swapMsg = `Swapping with ${item.equippedMember.name}.`;
        } else if (!item) {
            swapMsg = "Unequipping.";
        }
        this.hudManager.confirmEffectWindow.setupEquip(target, item, oldItem, "Held Item", () => {
            this.windowManager.close(this.hudManager.confirmEffectWindow);
            this.windowManager.close(this.hudManager.inventoryWindow);
            this.equipItem(target, item);
        }, swapMsg);
        this.windowManager.push(this.hudManager.confirmEffectWindow);
    }

    useItem(item, target) {
        const events = useConsumableItem({
            party: this.party,
            subject: this.party,
            item,
            target,
            rng: this.scene.session?.rng
        });

        if (events.length > 0) {
            events.forEach(e => {
                this.playEventAudio(e);
                if (e.msg) this.scene.logMessage(e.msg);
                if (e.type === 'xp' && e.result && e.result.leveledUp) {
                    const leveled = e.target || target;
                    this.scene.logMessage(`[Level] ${leveled.name} grows to Lv${e.result.newLevel}! HP +${e.result.hpGain}.`);
                    AudioAdapter.play('LEVEL_UP');
                }
            });
            this.scene.updateParty();
            if (this.windowManager.stack.includes(this.hudManager.inventoryWindow)) {
                this.hudManager.inventoryWindow.updateItems(selectInventory(this.party));
            }
            this.scene.updateAll();
        } else {
            this.scene.logMessage("No effect.");
        }
    }

    playEventAudio(event) {
        switch (event.type) {
            case 'damage':
            case 'hp_drain':
                AudioAdapter.play('DAMAGE');
                break;
            case 'heal':
            case 'mp_heal':
            case 'state_remove':
                AudioAdapter.play('HEAL');
                break;
            default:
                break;
        }
    }

    confirmDiscard(item) {
        this.hudManager.confirmWindow.titleEl.textContent = "Discard Item";
        this.hudManager.confirmWindow.messageEl.textContent = `Are you sure you want to discard ${item.name}?`;
        this.windowManager.push(this.hudManager.confirmWindow);

        this.hudManager.confirmWindow.btnOk.onclick = () => {
            this.windowManager.close(this.hudManager.confirmWindow);
            this.discardItem(item);
        };
        this.hudManager.confirmWindow.btnCancel.onclick = () => {
            this.windowManager.close(this.hudManager.confirmWindow);
        };
    }

    discardItem(item) {
        const index = this.party.inventory.indexOf(item);
        if (index > -1) {
            this.party.inventory.splice(index, 1);
            if (this.windowManager.stack.includes(this.hudManager.inventoryWindow)) {
                this.hudManager.inventoryWindow.updateItems(selectInventory(this.party));
            }
            this.scene.updateAll();
            this.scene.logMessage(`[Inventory] Discarded ${item.name}.`);
            AudioAdapter.play('UI_CANCEL');
        }
    }

    openInspect(member, index) {
        if (this.scene.sceneManager.currentScene() !== this.scene) return;
        const detailsView = selectBattlerDetails(member, this.scene.getContext(), this.scene.dataManager);
        this.hudManager.inspectWindow.setup(detailsView, {
            onEquip: () => this.openEquipmentScreen(member),
            onSacrifice: (val) => {
                this.hudManager.confirmWindow.titleEl.textContent = "Sacrifice Unit";
                this.hudManager.confirmWindow.messageEl.textContent = `Sacrifice ${member.name} for ${val} Gold? This cannot be undone.`;
                this.windowManager.push(this.hudManager.confirmWindow);
                this.hudManager.confirmWindow.btnOk.onclick = () => {
                    this.windowManager.close(this.hudManager.confirmWindow);
                    this.sacrificeMember(member, val);
                };
                this.hudManager.confirmWindow.btnCancel.onclick = () => {
                    this.windowManager.close(this.hudManager.confirmWindow);
                };
            },
            onEvolve: (evoData) => this.openEvolution(member, evoData)
        });

        this.hudManager.inspectWindow.btnSacrifice.style.display = member.role === 'Summoner' ? "none" : "block";
        this.windowManager.push(this.hudManager.inspectWindow);
        this.scene.setStatus(`Inspecting ${member.name}`);
        if (member.role === 'Summoner') {
            this.scene.logMessage(`[Inspect] ${member.name} – Lv${member.level}, HP ${member.hp}/${member.maxHp}, MP ${member.mp}/${member.maxMp}.`);
        } else {
            this.scene.logMessage(`[Inspect] ${member.name} – Lv${member.level}, ${this.scene.partyRow(index)}, HP ${member.hp}/${member.maxHp}.`);
        }
        this.hudManager.inspectWindow.onUserClose = () => this.closeInspect();
    }

    sacrificeMember(member, value) {
        const result = ProgressionSystem.sacrifice(this.party, member, value);
        if (result.ok) {
            RunSystem.recordSacrifice(this.scene.session);
            this.scene.logMessage(`[Sacrifice] ${result.name} was sacrificed for ${result.value}G.`);
            AudioAdapter.play('GAME_OVER');
            this.closeInspect();
            this.scene.updateAll();
        }
    }

    closeInspect() {
        this.hudManager.inspectWindow.btnSacrifice.style.display = "none";
        this.windowManager.close(this.hudManager.inspectWindow);
        this.scene.setStatus("Exploration");
    }

    openEquipmentScreen(member) {
        const inventoryItems = this.party.inventory.filter(i => i.type === "equipment");
        const otherMemberItems = this.party.members
            .filter((m) => m !== member && m.equipmentItem)
            .map((m) => ({
                ...m.equipmentItem,
                equippedBy: m.name,
                equippedMember: m,
            }));
        const allItems = [...inventoryItems, ...otherMemberItems];

        this.hudManager.equipItemSelectWindow.setup(allItems, member.equipmentItem, "Equipment", (item) => {
            this.windowManager.close(this.hudManager.equipItemSelectWindow);
            this.checkEquip(member, item);
        });
        this.windowManager.push(this.hudManager.equipItemSelectWindow);
    }

    openEvolution(member, evolutionData) {
        this.closeInspect();
        const nextId = evolutionData.evolvesTo;
        const nextData = this.scene.dataManager.actors.find(a => a.id === nextId);
        if (!nextData) return;

        const nextBattler = Game_Battler.create(nextData, member.level);
        nextBattler.equipmentItem = member.equipmentItem;

        const currentView = selectBattlerDetails(member, this.scene.getContext(), this.scene.dataManager);
        const nextView = selectBattlerDetails(nextBattler, this.scene.getContext(), this.scene.dataManager);

        this.hudManager.evolutionWindow.setup(currentView, nextView);
        this.hudManager.evolutionWindow.btnConfirm.onclick = () => {
            this.confirmEvolution(member, nextBattler, evolutionData);
        };
        this.windowManager.push(this.hudManager.evolutionWindow);
    }

    confirmEvolution(member, nextBattler, evolutionData) {
        let msg = `Evolve ${member.name} into ${nextBattler.name}?`;
        if (evolutionData.item) {
            const item = this.scene.dataManager.items.find(i => i.id === evolutionData.item);
            if (item) msg += `\nConsumes ${item.name}.`;
        }
        if (evolutionData.gold) msg += `\nCosts ${evolutionData.gold} Gold.`;

        this.hudManager.confirmWindow.titleEl.textContent = "Confirm Evolution";
        this.hudManager.confirmWindow.messageEl.innerText = msg;
        this.windowManager.push(this.hudManager.confirmWindow);

        this.hudManager.confirmWindow.btnOk.onclick = () => {
            this.windowManager.close(this.hudManager.confirmWindow);
            this.executeEvolution(member, nextBattler, evolutionData);
        };
        this.hudManager.confirmWindow.btnCancel.onclick = () => {
            this.windowManager.close(this.hudManager.confirmWindow);
        };
    }

    executeEvolution(member, nextBattler, evolutionData) {
        const result = ProgressionSystem.evolve(this.party, member, nextBattler, evolutionData);
        if (result.ok) {
            this.scene.logMessage(`[Evolution] ${result.previousName} evolved into ${result.evolved.name}!`);
            AudioAdapter.play('LEVEL_UP');
            this.windowManager.close(this.hudManager.evolutionWindow);
            this.scene.updateAll();
        }
    }

    equipItem(member, item) {
        const result = this.party.equipItem(member, item);
        this.scene.logMessage(`[Equip] ${result.msg}`);
        AudioAdapter.play('EQUIP');
        this.openInspect(member, this.party.slots.indexOf(member));
        this.scene.updateAll();
    }
}
