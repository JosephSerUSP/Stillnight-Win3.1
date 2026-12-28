import { InterpreterState } from "../engine/session/interpreter_state.js";
import { DirectorSystem } from "../engine/systems/director.js";
import { QuestSystem } from "../engine/systems/quest.js";
import { AudioAdapter } from "./audio_adapter.js";

/**
 * Handles graph-based NPC dialogue, nested graph stacks, cursor continuation,
 * and quest offer/completion modals.
 */
export class DialogueHandler {
    constructor(adapter) {
        this.adapter = adapter;
        this.director = null;
        this.activeNpc = null;
        this.graphReturnStack = [];
    }

    get scene() { return this.adapter.scene; }
    get dataManager() { return this.adapter.dataManager; }
    get windowManager() { return this.adapter.windowManager; }
    get party() { return this.adapter.party; }
    get map() { return this.adapter.map; }
    get session() { return this.adapter.session; }

    openNpcEvent(npcId) {
        if (this.dataManager.graphs && this.dataManager.graphs[npcId]) {
            this.startGraphDialogue(npcId, this.dataManager.graphs[npcId]);
            return;
        }
        console.warn(`NPC '${npcId}' not found (Graph missing).`);
        this.closeEvent();
    }

    syncDialogueCursor() {
        if (!this.session) return;
        const cursor = this.director?.getCursor?.();
        const value = cursor ? { ...cursor, returnStack: this.graphReturnStack.map(r => ({ ...r })) } : null;
        if (typeof this.session.setDialogueCursor === 'function') {
            this.session.setDialogueCursor(value);
        } else if (this.session.interpreter) {
            this.session.interpreter.dialogue = value;
        }
    }

    _buildObserver() {
        return {
            onNode: (node) => {
                this.syncDialogueCursor();
                this.renderGraphNode(node);
            },
            onAction: (node) => {
                this.syncDialogueCursor();
                this.executeGraphAction(node);
            },
            onEnd: () => {
                if (this.graphReturnStack.length > 0) {
                    const parent = this.graphReturnStack.pop();
                    this.startGraphDialogue(parent.graphId, parent.graphData, parent.resumeNode);
                } else {
                    this.closeEvent();
                }
            }
        };
    }

    startGraphDialogue(graphId, graphData, resumeNode = null) {
        if (!this.director) {
            this.director = new DirectorSystem();
        }
        this.activeNpc = { id: graphId, data: graphData };
        const session = {
            party: this.party,
            quests: this.session.quests,
            rng: this.session?.rng,
            content: this.session?.content
        };
        const observer = this._buildObserver();
        if (resumeNode) {
            this.director.start(graphId, { ...graphData, initialNode: resumeNode }, session, observer);
        } else {
            this.director.start(graphId, graphData, session, observer);
        }
        this.scene.setStatus(`Talking to ${graphData.name || 'someone'}.`);
        AudioAdapter.play('UI_SELECT');
    }

    resumeDialogue(cursor) {
        if (!cursor?.graphId || !cursor?.currentNodeId) return false;
        const graphData = this.dataManager.graphs?.[cursor.graphId];
        if (!graphData) return false;
        if (!this.director) this.director = new DirectorSystem();
        this.graphReturnStack = Array.isArray(cursor.returnStack) ? cursor.returnStack.map(r => ({ ...r })) : [];
        this.activeNpc = { id: cursor.graphId, data: graphData };
        return this.director.resumeFromCursor(cursor, graphData, {
            party: this.party,
            quests: this.session.quests,
            rng: this.session?.rng,
            content: this.session?.content
        }, this._buildObserver());
    }

    renderGraphNode(node) {
        const graphData = this.activeNpc.data;
        const choices = [];

        if (node.type === 'CHOICE') {
            node.options.forEach((opt, index) => {
                const targetIndex = opt._optionIndex ?? index;
                choices.push({
                    label: opt.label,
                    onClick: () => this.director.handleInput({ type: 'OPTION_SELECTED', index: targetIndex })
                });
            });
        } else if (node.type === 'TEXT') {
            choices.push({
                label: "Continue",
                onClick: () => this.director.handleInput({ type: 'CONTINUE' })
            });
        }

        let speakers = node.speakers;
        if (!speakers && graphData.layout === 'visual_novel' && graphData.portrait) {
            speakers = [{ id: graphData.portrait, active: true, emotion: 'neutral' }];
        }

        this.scene.hudManager.eventWindow.show({
            title: graphData.name || "Event",
            description: node.content || "",
            layout: graphData.layout || 'visual_novel',
            portrait: graphData.portrait,
            speakers: speakers,
            style: 'terminal',
            choices: choices
        });

        if (!this.windowManager.stack.includes(this.scene.hudManager.eventWindow)) {
            this.windowManager.push(this.scene.hudManager.eventWindow);
        }
    }

    async executeGraphAction(node) {
        try {
            if (node.setFlag) {
                this.party.storyFlags[node.setFlag] = true;
            }
            if (node.action === 'OPEN_SHOP') {
                this.scene.startShop(node.shopId);
                this.director?.advance();
            } else if (node.action === 'NPC_DIALOGUE') {
                const targetGraph = this.dataManager.graphs?.[node.id];
                if (targetGraph) {
                    if (this.activeNpc && node.next) {
                        this.graphReturnStack.push({
                            graphId: this.activeNpc.id,
                            graphData: this.activeNpc.data,
                            resumeNode: node.next
                        });
                    }
                    this.startGraphDialogue(node.id, targetGraph);
                } else {
                    console.warn(`InterpreterAdapter: Nested NPC graph '${node.id}' not found.`);
                    this.director?.advance();
                }
            } else if (node.action === 'TELEPORT') {
                this.director?.end();
                this.closeEvent();
                this.adapter._descendStairs();
            } else if (node.action === 'OFFER_QUEST') {
                this.openQuestOffer(node.questId, {
                    nextState: node.next,
                    acceptState: node.acceptNode,
                    declineState: node.declineNode
                });
            } else if (node.action === 'COMPLETE_QUEST') {
                this.completeQuest(node.questId, {
                    nextState: node.next,
                    completeState: node.completeNode
                });
            } else if (node.action === 'close') {
                this.director?.end();
            } else {
                if (Array.isArray(node.script) && node.script.length > 0) {
                    const session = {
                        party: this.party,
                        map: this.map,
                        quests: this.session.quests,
                        rng: this.session?.rng,
                        content: this.session?.content,
                        dataManager: this.dataManager
                    };
                    const state = new InterpreterState();
                    state.start(node.script, this.scene.currentInteractionEvent);
                    const events = this.adapter.system.runUntilPause(state, session);
                    await this.adapter.processSystemEvents(events, session, state);
                    this.scene.updateAll();
                }
                if (node.takeItem && node.action !== 'COMPLETE_QUEST') {
                    this.party.removeItemById(node.takeItem, 1);
                    this.scene.updateAll();
                }
                this.director?.advance();
            }
        } catch (error) {
            console.error("InterpreterAdapter: Error executing graph action", error);
            this.scene.logMessage(`[Error] Event action failed: ${error.message}`);
            this.closeEvent();
        }
    }

    closeEvent() {
        this.windowManager.close(this.scene.hudManager.eventWindow);
        if (this.scene.hudManager.questWindow) {
            this.windowManager.close(this.scene.hudManager.questWindow);
        }
        if (this.director?.walker) {
            this.director.walker.finished = true;
            this.director.walker = null;
        }
        this.graphReturnStack = [];
        this.activeNpc = null;
        if (typeof this.session?.clearDialogueCursor === 'function') {
            this.session.clearDialogueCursor();
        } else if (this.session?.interpreter) {
            this.session.interpreter.dialogue = null;
        }
        this.scene.updateAll();
        this.adapter.resumeInput();
    }

    getQuestDefinition(questId) {
        if (!questId || !this.dataManager.quests) return null;
        const quests = this.dataManager.quests;
        const quest = quests[questId] || (Array.isArray(quests) ? quests.find(q => q.id === questId) : null);
        if (!quest) return null;
        return { id: questId, ...quest };
    }

    enrichQuestRewards(questDef) {
        if (!questDef.rewards || !Array.isArray(questDef.rewards.items)) return questDef;
        const items = this.dataManager.items || [];
        const enriched = questDef.rewards.items.map(r => {
            const itemDef = items.find(i => i.id === r.id);
            return {
                ...r,
                name: r.name || itemDef?.name,
                icon: r.icon || itemDef?.icon
            };
        });
        return {
            ...questDef,
            rewards: {
                ...questDef.rewards,
                items: enriched
            }
        };
    }

    openQuestOffer(questId, choice = {}) {
        const quest = this.getQuestDefinition(questId);
        if (!quest) {
            console.warn(`Quest '${questId}' not found.`);
            this.scene.logMessage(`[Error] Quest data missing for '${questId}'.`);
            if (this.director) this.director.advance();
            return;
        }

        try {
            const status = QuestSystem.getStatus(this.session.quests, questId);
            const questData = this.enrichQuestRewards(quest);

            const onAccept = () => {
                const result = QuestSystem.acceptQuest(this.session.quests, questId);
                if (result.ok) {
                    this.scene.logMessage(`[Quest] Accepted: ${quest.name}.`);
                    this.scene.setStatus(`Quest accepted: ${quest.name}`);
                    AudioAdapter.play('UI_SELECT');
                    this.windowManager.close(this.scene.hudManager.questWindow);
                    this.scene.updateAll();

                    const nextState = choice.acceptState || choice.nextState;
                    if (this.director?.walker && nextState) {
                        this.director.walker.moveTo(nextState);
                        this.director.processCurrentNode();
                    } else if (this.director?.walker) {
                        this.director.advance();
                    } else {
                        this.closeEvent();
                    }
                } else {
                    this.scene.logMessage(`[Quest] ${quest.name} is already ${result.reason}.`);
                }
            };

            const onDecline = () => {
                this.windowManager.close(this.scene.hudManager.questWindow);
                const nextState = choice.declineState;
                if (this.director?.walker && nextState) {
                    this.director.walker.moveTo(nextState);
                    this.director.processCurrentNode();
                } else if (this.director?.walker) {
                    this.director.advance();
                } else {
                    this.closeEvent();
                }
            };

            this.scene.hudManager.questWindow.show({
                quest: questData,
                npcName: this.activeNpc?.data?.name,
                status,
                onAccept,
                onDecline
            });
            if (!this.windowManager.stack.includes(this.scene.hudManager.questWindow)) {
                this.windowManager.push(this.scene.hudManager.questWindow);
            }
        } catch (err) {
            console.error("Error opening quest offer:", err);
            this.scene.logMessage("[Error] Failed to open quest window.");
            if (this.director) this.director.advance();
        }
    }

    completeQuest(questId, choice = {}) {
        const quest = this.getQuestDefinition(questId);
        if (!quest) {
            console.warn(`Quest '${questId}' not found.`);
            this.scene.logMessage(`[Error] Quest data missing for '${questId}'.`);
            if (this.director) this.director.advance();
            return;
        }

        try {
            const result = QuestSystem.completeQuest(this.session.quests, quest, this.party, this.dataManager, this.session?.rng);
            if (result.ok) {
                this.scene.logMessage(`[Quest] Completed: ${quest.name}.`);
                if (result.xpAwarded > 0) {
                    this.scene.logMessage(`[Quest] Gained ${result.xpAwarded} XP.`);
                }
                for (const { member, newLevel, hpGain } of result.levelUps || []) {
                    this.scene.logMessage(`[Level] ${member.name} grows to Lv${newLevel}! HP +${hpGain}.`);
                    AudioAdapter.play('LEVEL_UP');
                }
                this.scene.setStatus(`${quest.name} completed.`);
                AudioAdapter.play('ITEM_GET');

                const nextState = choice.completeState || choice.nextState;
                if (this.director?.walker && nextState) {
                    this.director.walker.moveTo(nextState);
                    this.director.processCurrentNode();
                } else if (this.director?.walker) {
                    this.director.advance();
                } else {
                    this.closeEvent();
                }
                this.scene.updateAll();
                return;
            }

            if (result.reason === 'requirements') {
                this.scene.logMessage(`[Quest] You still need to bring the requested item.`);
            } else if (result.reason === 'completed') {
                this.scene.logMessage(`[Quest] ${quest.name} is already complete.`);
            } else {
                this.scene.logMessage(`[Quest] ${quest.name} is not active.`);
            }

            if (this.director) this.director.advance();
        } catch (err) {
            console.error("Error completing quest:", err);
            this.scene.logMessage("[Error] Failed to complete quest.");
            if (this.director) this.director.advance();
        }
    }
}
