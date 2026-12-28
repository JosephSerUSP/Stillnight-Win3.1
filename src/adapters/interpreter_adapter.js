import { InterpreterSystem } from "../engine/systems/interpreter.js";
import { InterpreterState } from "../engine/session/interpreter_state.js";
import { AudioAdapter } from "./audio_adapter.js";
import { RecruitHandler } from "./recruit_handler.js";
import { DialogueHandler } from "./dialogue_handler.js";

/**
 * @class InterpreterAdapter
 * @description Adapter that bridges Scene_Map and InterpreterSystem.
 * Delegates recruitment to RecruitHandler and graph dialogue/quests to DialogueHandler.
 */
export class InterpreterAdapter {
    constructor(sceneContext) {
        this.scene = sceneContext;
        this.system = new InterpreterSystem();
        this.recruitHandler = new RecruitHandler(this);
        this.dialogueHandler = new DialogueHandler(this);
    }

    get director() { return this.dialogueHandler.director; }
    set director(v) { this.dialogueHandler.director = v; }
    get _activeNpc() { return this.dialogueHandler.activeNpc; }
    set _activeNpc(v) { this.dialogueHandler.activeNpc = v; }
    get _graphReturnStack() { return this.dialogueHandler.graphReturnStack; }
    set _graphReturnStack(v) { this.dialogueHandler.graphReturnStack = v; }

    get dataManager() { return this.scene.dataManager; }
    get windowManager() { return this.scene.windowManager; }
    get sceneManager() { return this.scene.sceneManager; }
    get party() { return this.scene.party; }
    get map() { return this.scene.map; }
    get session() { return this.scene.session; }

    _buildContext() {
        return {
            party: this.party,
            map: this.map,
            quests: this.session.quests,
            rng: this.session?.rng,
            content: this.session?.content,
            dataManager: this.dataManager
        };
    }

    execute(action, event) {
        const session = this._buildContext();
        const events = this.system.executeAction(action, event, session);
        this.processSystemEvents(events, session);
    }

    async executeSequence(sequence, eventContext) {
        const session = this._buildContext();
        this.scene.inputLocked = true;

        try {
            const state = new InterpreterState();
            state.start(sequence, eventContext);

            while (state.stack.length > 0) {
                const events = this.system.runUntilPause(state, session);
                await this.processSystemEvents(events, session, state);

                if (state.waitMode === 'time') {
                    await new Promise(r => setTimeout(r, state.waitValue));
                    state.waitMode = null;
                } else if (state.waitMode === 'input') {
                    await new Promise(resolve => {
                        this._inputResolver = resolve;
                    });
                    this._inputResolver = null;
                    state.waitMode = null;
                }

                await new Promise(r => setTimeout(r, 0));
            }
        } finally {
            this.scene.inputLocked = false;
        }
    }

    resumeInput(index) {
        if (this._inputResolver) {
            this._inputResolver(index);
        }
    }

    async processSystemEvents(events, session, state) {
        for (const e of events) {
            switch (e.type) {
                case 'LOG':
                    this.scene.logMessage(e.text);
                    break;
                case 'SET_STATUS':
                    this.scene.setStatus(e.text);
                    break;
                case 'PLAY_SOUND':
                    AudioAdapter.play(e.name);
                    break;
                case 'PLAY_MUSIC':
                    AudioAdapter.playMusic(e.name);
                    break;
                case 'UPDATE_UI':
                    this.scene.updateAll();
                    break;
                case 'GAIN_XP':
                    this.scene.gainXp(e.member, e.amount);
                    break;
                case 'GIVE_XP':
                    this.party.members.forEach(m => this.scene.gainXp(m, e.amount));
                    break;
                case 'BATTLE_START':
                    this.scene.startBattle(e.x, e.y, e.encounterData, e.isSneakAttack, e.isPlayerFirstStrike);
                    break;
                case 'SHOP_START':
                    this.scene.startShop(e.shopId);
                    break;
                case 'RECRUIT_OPEN':
                    this.openRecruitEvent(e.options);
                    break;
                case 'NPC_DIALOGUE_OPEN':
                    this.dialogueHandler.openNpcEvent(e.id);
                    break;
                case 'DESCEND':
                    this._descendStairs();
                    break;
                case 'ASCEND':
                    this._ascendStairs();
                    break;
                case 'WALL_BROKEN':
                    this._resolveBrokenWall(e.x, e.y);
                    break;
                case 'SHOW_TEXT':
                    this._showText(e);
                    break;
                case 'SHOW_CHOICES':
                    this._showChoices(e, state);
                    break;
                case 'CHECK_PERMADEATH':
                    this.scene.checkPermadeath();
                    break;
                case 'QUEST_OFFER':
                    this.dialogueHandler.openQuestOffer(e.questId, e);
                    break;
                case 'QUEST_COMPLETE':
                    this.dialogueHandler.completeQuest(e.questId, e);
                    break;
                case 'CLEAR_EVENT':
                    this.clearEventTile();
                    break;
                default:
                    console.warn(`InterpreterAdapter: Unhandled event type '${e.type}'`);
            }
        }
    }

    _showText(e) {
        this.scene.hudManager.eventWindow.show({
            title: e.title || "Event",
            description: e.text,
            image: e.image,
            style: e.style || 'terminal',
            choices: [{
                label: "Continue",
                onClick: () => {
                    this.windowManager.close(this.scene.hudManager.eventWindow);
                    this.resumeInput();
                }
            }]
        });
        if (!this.windowManager.stack.includes(this.scene.hudManager.eventWindow)) {
            this.windowManager.push(this.scene.hudManager.eventWindow);
        }
    }

    _showChoices(e, state) {
        const choices = e.options.map((opt, idx) => ({
            label: opt.label,
            onClick: () => {
                if (opt.script && state) {
                    state.push(opt.script);
                }
                this.windowManager.close(this.scene.hudManager.eventWindow);
                this.resumeInput(idx);
            }
        }));

        this.scene.hudManager.eventWindow.updateChoices(choices);
        if (!this.windowManager.stack.includes(this.scene.hudManager.eventWindow)) {
            this.scene.hudManager.eventWindow.show({
                title: "Choice",
                description: "Make a choice:",
                style: 'terminal',
                choices: choices
            });
            this.windowManager.push(this.scene.hudManager.eventWindow);
        }
    }

    _resolveBrokenWall(x, y) {
        this.map.removeEvent(this.map.floorIndex, x, y);
        const floor = this.map.floors[this.map.floorIndex];
        floor.tiles[y][x] = '.';
        floor.visited[y][x] = true;
        this.scene.updateGrid();
        this.scene.updateAll();
    }

    _descendStairs() {
        const leaving = this.map.floors[this.map.floorIndex];
        if (leaving?.depth === 3 && this.party?.storyFlags) {
            this.party.storyFlags.boss_killed_floor_3 = true;
        }
        if (this.map.floorIndex + 1 >= this.map.floors.length) {
            this.scene.logMessage("[Floor] You find no further descent. The run ends here.");
            this.scene.finishRun('victory');
            return;
        }
        this.map.floorIndex++;
        if (this.map.floorIndex > this.map.maxReachedFloorIndex) {
            this.map.maxReachedFloorIndex = this.map.floorIndex;
        }
        const f = this.map.floors[this.map.floorIndex];
        f.discovered = true;
        this.map.playerX = f.startX;
        this.map.playerY = f.startY;
        this.map.revealAroundPlayer();
        this.scene.logMessage(`[Floor] You descend to: ${f.title}`);
        this.scene.logMessage(`[Floor] ${f.intro}`);
        this.scene.setStatus("Descending.");
        this.scene.updateAll();
        this.scene.checkMusic();
    }

    _ascendStairs() {
        if (this.map.floorIndex <= 0) {
            this.scene.logMessage("[Floor] You are already at the entrance.");
            return;
        }

        this.map.floorIndex--;
        const f = this.map.floors[this.map.floorIndex];
        f.discovered = true;

        let spawnX = f.startX;
        let spawnY = f.startY;

        if (f.events) {
            const stairsDown = f.events.find(e => e.id === 'stairs' || e.type === 'stairs');
            if (stairsDown) {
                const adj = [
                    { x: stairsDown.x + 1, y: stairsDown.y },
                    { x: stairsDown.x - 1, y: stairsDown.y },
                    { x: stairsDown.x, y: stairsDown.y + 1 },
                    { x: stairsDown.x, y: stairsDown.y - 1 }
                ];
                const valid = adj.filter(pos => {
                    if (pos.x < 0 || pos.x >= this.map.MAX_W || pos.y < 0 || pos.y >= this.map.MAX_H) return false;
                    return f.tiles[pos.y][pos.x] !== '#';
                });
                if (valid.length > 0) {
                    spawnX = valid[0].x;
                    spawnY = valid[0].y;
                }
            }
        }

        this.map.playerX = spawnX;
        this.map.playerY = spawnY;
        this.map.revealAroundPlayer();
        this.scene.logMessage(`[Floor] You ascend to: ${f.title}`);
        this.scene.setStatus("Ascending.");
        this.scene.updateAll();
        this.scene.checkMusic();
    }

    clearEventTile() {
        if (this.scene.currentInteractionEvent) {
            this.map.removeEvent(this.map.floorIndex, this.scene.currentInteractionEvent.x, this.scene.currentInteractionEvent.y);
            this.scene.currentInteractionEvent = null;
        }
        this.scene.updateGrid();
    }

    // Delegated recruitment API
    openRecruitEvent(options = {}) { return this.recruitHandler.openRecruitEvent(options); }
    _openRecruitEvent(options = {}) { return this.recruitHandler.openRecruitEvent(options); }
    closeRecruitEvent() { return this.recruitHandler.closeRecruitEvent(); }
    attemptRecruit(recruit, cost = 0) { return this.recruitHandler.attemptRecruit(recruit, cost); }
    replaceMemberWithRecruit(slotIndex, recruit, cost = 0) { return this.recruitHandler.replaceMemberWithRecruit(slotIndex, recruit, cost); }

    // Delegated dialogue & quest API
    _openNpcEvent(npcId) { return this.dialogueHandler.openNpcEvent(npcId); }
    _startGraphDialogue(graphId, graphData, resumeNode = null) { return this.dialogueHandler.startGraphDialogue(graphId, graphData, resumeNode); }
    resumeDialogue(cursor) { return this.dialogueHandler.resumeDialogue(cursor); }
    closeEvent() { return this.dialogueHandler.closeEvent(); }
}
