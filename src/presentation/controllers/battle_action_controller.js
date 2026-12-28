import { AudioAdapter } from "../../adapters/audio_adapter.js";
import { SettingsAdapter } from "../../adapters/settings_adapter.js";
import { COMMANDER_ORDERS } from "../../engine/systems/battle.js";
import { selectPartyHUD } from "../selectors/party.js";
import { selectInventory } from "../selectors/inventory.js";

/**
 * Owns idle-turn player actions during battle: Formation swaps, Inventory/Item usage,
 * Equipment swaps, Commander Tactical Orders, and action button gating.
 */
export class BattleActionController {
    constructor(scene) {
        this.scene = scene;
    }

    get party() { return this.scene.party; }
    get windowManager() { return this.scene.windowManager; }
    get battleWindow() { return this.scene.battleWindow; }
    get battleManager() { return this.scene.battleManager; }

    onFormationClick() {
        if (this.scene.actionTakenThisTurn || this.scene.battleBusy) return;

        this.battleWindow.hideCommanderOrders();
        this.windowManager.push(this.scene.formationWindow);

        const partyView = selectPartyHUD(this.party, this.scene.sceneManager.previous().getContext());
        this.scene.formationWindow.refresh(
            partyView,
            () => {
                this.scene.renderBattleAscii();
            },
            (idx1, idx2) => {
                this.scene.confirmWindow.titleEl.textContent = "Confirm Swap?";
                this.scene.confirmWindow.messageEl.textContent = "Swapping members counts as your turn action.";
                this.windowManager.push(this.scene.confirmWindow);

                this.scene.confirmWindow.btnOk.onclick = () => {
                    this.windowManager.close(this.scene.confirmWindow);

                    if (this.party.reorderMembers(idx1, idx2)) {
                        this.windowManager.close(this.scene.formationWindow);
                        this.scene.actionTakenThisTurn = true;
                        if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
                        this.disableActionButtons();
                        this.battleWindow.appendLog("Formation changed.");
                        this.scene.renderBattleAscii();
                        AudioAdapter.play('UI_SELECT');
                    }
                };
                this.scene.confirmWindow.btnCancel.onclick = () => {
                    this.windowManager.close(this.scene.confirmWindow);
                    this.scene.formationWindow.selectedSlotIndex = null;
                    this.scene.formationWindow.renderFormationGrid();
                };
            }
        );
    }

    onItemClick() {
        if (this.scene.actionTakenThisTurn || this.scene.battleBusy) return;

        this.battleWindow.hideCommanderOrders();
        this.windowManager.push(this.scene.inventoryWindow);
        const items = selectInventory(this.party);
        this.scene.inventoryWindow.setup(
            items,
            (item, action) => this.onInventoryAction(item, action),
            null
        );
    }

    onOrderClick() {
        if (this.scene.actionTakenThisTurn || this.scene.battleBusy || this.battleManager?.isBattleFinished) return;
        if (this.battleWindow.ordersBarEl && !this.battleWindow.ordersBarEl.hidden) {
            this.battleWindow.hideCommanderOrders();
            return;
        }
        const mp = this.party.summoner?.mp ?? 0;
        this.battleWindow.showCommanderOrders(
            Object.values(COMMANDER_ORDERS),
            mp,
            (orderId) => this.executeCommanderOrder(orderId)
        );
        AudioAdapter.play('UI_SELECT');
    }

    async executeCommanderOrder(orderId) {
        if (this.scene.actionTakenThisTurn || this.scene.battleBusy || this.battleManager?.isBattleFinished) return;
        this.battleWindow.hideCommanderOrders();

        const res = this.battleManager.executeCommanderOrder(orderId);
        if (!res.ok) {
            if (res.reason === 'insufficient_mp' && res.order) {
                this.battleWindow.appendLog(`Not enough Commander MP (${res.order.mpCost} MP required).`);
            } else {
                this.battleWindow.appendLog("Order could not be issued.");
            }
            AudioAdapter.play('UI_ERROR');
            return;
        }

        this.battleWindow.setSpeedScale(SettingsAdapter.battleSpeedScale);
        this.scene.battleBusy = true;
        this.scene.actionTakenThisTurn = true;
        if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
        this.disableActionButtons();
        this.battleWindow.btnRound.disabled = true;
        this.battleWindow.btnFlee.disabled = true;
        const orderSfx = { mend: 'HEAL', ward: 'ORDER_WARD', focus: 'ORDER_FOCUS' };
        AudioAdapter.play(orderSfx[orderId] || 'UI_SELECT');

        await this.scene.animateEvents(res.events);
        this.scene.battleBusy = false;
        if (!this.battleManager.isBattleFinished) {
            this.battleWindow.btnRound.disabled = false;
            this.battleWindow.btnFlee.disabled = false;
        }
        this.scene.renderBattleAscii();
        this.scene.sceneManager.previous()?.updateParty?.();
    }

    async processItemAction(item, target) {
        const subject = this.party.summoner || this.party;
        const action = {
            subject,
            itemId: item.id,
            target
        };

        const events = this.battleManager.executeAction(action);

        if (events.length > 0) {
            this.battleWindow.setSpeedScale(SettingsAdapter.battleSpeedScale);
            await this.scene.animateEvents(events);
            this.scene.renderBattleAscii();
            this.scene.actionTakenThisTurn = true;
            if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
            this.disableActionButtons();
        } else {
            this.battleWindow.appendLog("No effect.");
        }
    }

    onInventoryAction(item, action) {
        if (action === 'use') {
            if (item.type === 'equipment') return;

            this.scene.partySelectWindow.setup(this.party, `Use ${item.name} on:`, (target) => {
                this.windowManager.close(this.scene.partySelectWindow);
                this.scene.confirmEffectWindow.setupUse(target, item, () => {
                    this.windowManager.close(this.scene.confirmEffectWindow);
                    this.windowManager.close(this.scene.inventoryWindow);
                    this.processItemAction(item, target);
                });
                this.windowManager.push(this.scene.confirmEffectWindow);
            }, this.scene.sceneManager.previous().getContext());
            this.windowManager.push(this.scene.partySelectWindow);
        } else if (action === 'equip') {
            this.scene.partySelectWindow.setup(this.party, `Equip ${item.name} on:`, (target) => {
                this.windowManager.close(this.scene.partySelectWindow);
                this.checkEquip(target, item);
            }, this.scene.sceneManager.previous().getContext());
            this.windowManager.push(this.scene.partySelectWindow);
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
        this.scene.confirmEffectWindow.setupEquip(target, item, oldItem, "Held Item", () => {
            this.windowManager.close(this.scene.confirmEffectWindow);
            this.windowManager.close(this.scene.inventoryWindow);
            this.equipItem(target, item);
        }, swapMsg);
        this.windowManager.push(this.scene.confirmEffectWindow);
    }

    equipItem(member, item) {
        const result = this.party.equipItem(member, item);
        this.battleWindow.appendLog(result.msg);
        this.scene.renderBattleAscii();
        this.scene.actionTakenThisTurn = true;
        if (this.battleManager.state) this.battleManager.state.actionTakenThisTurn = true;
        this.disableActionButtons();
        AudioAdapter.play('EQUIP');
    }

    disableActionButtons() {
        this.battleWindow.btnFormation.classList.add('disabled');
        this.battleWindow.btnItem.classList.add('disabled');
        if (this.battleWindow.btnOrder) this.battleWindow.btnOrder.classList.add('disabled');
        this.battleWindow.hideCommanderOrders();
    }

    enableActionButtons() {
        this.battleWindow.btnFormation.classList.remove('disabled');
        this.battleWindow.btnItem.classList.remove('disabled');
        if (this.battleWindow.btnOrder) this.battleWindow.btnOrder.classList.remove('disabled');
    }
}
