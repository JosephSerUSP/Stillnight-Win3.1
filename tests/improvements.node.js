import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG, rng } from '../src/core/rng.js';
import { escapeHtml, sanitizeAssetKey, pickWeighted, evaluateFormula } from '../src/core/utils.js';
import { findPath } from '../src/core/pathfinding.js';
import { advanceChaser, createEventRecord } from '../src/engine/rules/exploration.js';
import { calculateElementMultiplier } from '../src/engine/rules/elements.js';
import { useConsumableItem } from '../src/engine/rules/item_use.js';
import { BattleAdapter } from '../src/adapters/battle_adapter.js';
import { EncounterAdapter } from '../src/adapters/encounter_adapter.js';
import { GameSession } from '../src/engine/session/game_session.js';
import { InterpreterState } from '../src/engine/session/interpreter_state.js';
import { Registry, createContentCatalog } from '../src/engine/data/registry.js';
import { RandomWalkGenerator, FixedLayoutGenerator } from '../src/generators/dungeon_generator.js';
import { TransitionLogic } from '../src/engine/graph/transition.js';
import { DirectorSystem } from '../src/engine/systems/director.js';
import { InterpreterSystem } from '../src/engine/systems/interpreter.js';
import { QuestSystem } from '../src/engine/systems/quest.js';
import { BattleSystem, COMMANDER_ORDERS } from '../src/engine/systems/battle.js';
import { skills as authoredSkills } from '../data/skills.js';
import { passives as authoredPassives } from '../data/passives.js';
import { runStorage } from '../src/infrastructure/run_storage.js';
import { SettingsStore } from '../src/infrastructure/settings.js';
import { SettingsAdapter } from '../src/adapters/settings_adapter.js';
import { recordEncounter, recordDefeat, recordRecruit, summarizeBestiary } from '../src/engine/rules/bestiary.js';
import { selectBestiary } from '../src/presentation/selectors/bestiary.js';
import { selectMapGrid } from '../src/presentation/selectors/exploration.js';
import { SoundService } from '../src/infrastructure/audio/sound_service.js';
import { ProgressionSystem } from '../src/engine/systems/progression.js';
import { EncounterRules } from '../src/engine/rules/encounter_rules.js';
import { EffectSystem } from '../src/engine/rules/effects.js';
import { SessionSerializer } from '../src/engine/session/serializer.js';
import { Game_Party } from '../src/objects/party.js';
import { Game_Battler } from '../src/objects/battler.js';

const testActors = [
    { id: 'summoner', name: 'Alex', role: 'Summoner', maxHp: 30, maxMp: 50, skills: ['attack'] },
    { id: 'pixie', name: 'Pixie', role: 'Healer', maxHp: 20, elements: ['Light'], skills: ['attack'], evolutions: [{ level: 6, evolvesTo: 'highPixie' }] },
    { id: 'imp', name: 'Imp', role: 'Attacker', maxHp: 20, elements: ['Dark'], skills: ['attack'], passives: [{ id: 'init', traits: [{ code: 'INITIATIVE', value: 1 }] }] },
    { id: 'guard', name: 'Guard', role: 'Tank', maxHp: 20, elements: [], skills: ['attack'], passives: [{ id: 'rg', traits: [{ code: 'REAR_GUARD', value: 1 }] }] }
];
Registry.set('actors', testActors);
Registry.set('elements', {
    Light: { strong: ['Dark'], weak: ['Bone'] },
    Dark: { strong: ['Light'], weak: ['Light'] }
});

test('TransitionLogic evaluates compound comma-separated conditions', () => {
    const session = {
        party: {
            storyFlags: { met: true },
            inventory: [{ id: 'shattered_blade' }],
            hasItem: (id) => id === 'shattered_blade'
        },
        quests: {
            active: [{ id: 'shattered_blade_recovery', acceptedAt: 1 }],
            completed: []
        }
    };
    assert.equal(TransitionLogic.evaluate('questStatus:shattered_blade_recovery:active, hasItem:shattered_blade', session), true);
    assert.equal(TransitionLogic.evaluate('questStatus:shattered_blade_recovery:active, hasItem:missing', session), false);
    assert.equal(TransitionLogic.evaluate('flag:met, !flag:other', session), true);
});

test('DirectorSystem filters choice conditions and breaks router cycles', () => {
    const director = new DirectorSystem();
    const session = { party: { storyFlags: { secret: false }, inventory: [], variables: {} }, quests: { active: [], completed: [] } };
    let rendered = null;
    let ended = false;
    director.start('test', {
        initialNode: 'choice',
        nodes: {
            choice: {
                type: 'CHOICE',
                options: [
                    { label: 'Hidden', condition: 'flag:secret', target: 'secretNode' },
                    { label: 'Shown', target: 'shownNode' }
                ]
            },
            secretNode: { type: 'TEXT', content: 'secret' },
            shownNode: { type: 'TEXT', content: 'shown' }
        }
    }, session, { onNode: n => { rendered = n; }, onEnd: () => { ended = true; } });
    assert.deepEqual(rendered.options.map(o => o.label), ['Shown']);
    assert.equal(rendered.options[0]._optionIndex, 1);
    director.handleInput({ type: 'OPTION_SELECTED', index: rendered.options[0]._optionIndex });
    assert.equal(rendered.content, 'shown');
    assert.equal(ended, false);

    // Cycle guard
    let cycleEnded = false;
    director.start('loop', {
        initialNode: 'a',
        nodes: {
            a: { type: 'ROUTER', next: 'b' },
            b: { type: 'ROUTER', next: 'a' }
        }
    }, session, { onNode: () => {}, onEnd: () => { cycleEnded = true; } });
    assert.equal(cycleEnded, true);
});

test('InterpreterSystem pauses on WAIT and implements TAKE_ITEM', () => {
    const system = new InterpreterSystem();
    const party = new Game_Party();
    party.addItem({ id: 'hp_tonic', name: 'HP Tonic', type: 'consumable' }, 2);
    const state = new InterpreterState();
    state.start([
        { type: 'TAKE_ITEM', itemId: 'hp_tonic', qty: 1 },
        { type: 'WAIT', duration: 250 },
        { type: 'LOG', text: 'after wait' }
    ]);

    const first = system.runUntilPause(state, { party });
    assert.equal(party.inventory.length, 1);
    assert.equal(state.waitMode, 'time');
    assert.equal(state.waitValue, 250);
    assert.equal(first.some(e => e.text === 'after wait'), false);

    state.waitMode = null;
    const second = system.runUntilPause(state, { party });
    assert.equal(second.some(e => e.text === 'after wait'), true);
});

test('BattleSystem deducts consumables from party inventory and reads Registry.get("elements")', () => {
    const party = new Game_Party();
    const summoner = new Game_Battler(testActors[0]);
    const pixie = new Game_Battler(testActors[1]);
    pixie.hp = 5;
    party.slots[0] = pixie;
    party.slots[4] = summoner;
    party.inventory.push({ id: 'tonic', name: 'Tonic', type: 'consumable', effects: [{ type: 'hp_heal', value: 10 }] });

    const system = new BattleSystem();
    const enemy = new Game_Battler(testActors[2], 1, true);
    const state = system.createSession({ party, enemies: [enemy] });

    const events = system.executeAction(state, { subject: summoner, target: pixie, itemId: 'tonic', item: party.inventory[0] });
    assert.equal(party.inventory.length, 0);
    assert.equal(pixie.hp, 15);
    assert.equal(events.some(e => e.type === 'heal' && e.msg.includes('10 HP')), true);

    assert.equal(system._elementMultiplier(['Light'], ['Dark']), 1.5);
    assert.equal(system._elementMultiplier(['Dark'], ['Light']), 1.5);
});

test('Game_Battler.onTurnStart does not crash without window.dataManager', () => {
    const battler = new Game_Battler(testActors[1]);
    battler.states.push({ id: 'regen', turns: 1 });
    const events = battler.onTurnStart([battler], [], {});
    assert.equal(events.some(e => e.type === 'state_remove'), true);
});

test('EncounterRules supports single encounter id and fixed back-row REAR_GUARD slots', () => {
    rng.seed(1);
    const party = new Game_Party();
    party.slots[0] = new Game_Battler(testActors[1]);
    party.slots[2] = new Game_Battler(testActors[3]); // Rear Guard in back row
    party.slots[4] = new Game_Battler(testActors[0]);
    const eventData = { encounterData: { id: 'imp' } };
    const blocked = EncounterRules.determineInitiative(party, eventData, testActors);
    assert.equal(blocked.isSneakAttack, undefined);

    // Move Rear Guard out of back row and test single-id enemy initiative
    party.slots[2] = null;
    party.slots[1] = new Game_Battler(testActors[3]);
    rng.seed(42);
    const sneak = EncounterRules.determineInitiative(party, eventData, testActors);
    assert.equal(sneak.isSneakAttack, true);
});

test('ProgressionSystem allows evolution at the exact required level', () => {
    const pixie = new Game_Battler(testActors[1]);
    pixie.level = 6;
    assert.equal(ProgressionSystem.getEvolutionStatus(pixie).status, 'AVAILABLE');
    pixie.level = 5;
    assert.equal(ProgressionSystem.getEvolutionStatus(pixie).status, 'LOCKED');
});

test('EffectSystem guards missing source on hp_drain and honors zero add_status chance', () => {
    const target = new Game_Battler(testActors[1]);
    const drain = EffectSystem.apply('hp_drain', 5, null, target, {});
    assert.equal(drain.value, 5);
    assert.equal(target.hp, 15);
    const status = EffectSystem.apply('add_status', { id: 'poison', chance: 0 }, target, target, {});
    assert.equal(status, null);
});

test('Game_Party averageLevel, hasEmptySlot, and equipItem HP clamping work properly', () => {
    const party = new Game_Party();
    for (let i = 0; i < party.MAX_MEMBERS; i++) {
        if (i === 4) continue;
        party.slots[i] = new Game_Battler(testActors[1]);
    }
    assert.equal(party.hasEmptySlot(), false); // slot 4 is reserved for Summoner

    const hero = party.slots[0];
    hero.level = 5;
    assert.ok(party.averageLevel >= 1);

    const charm = { id: 'hp_charm', name: 'HP Charm', type: 'equipment', traits: [{ code: 'PARAM_PLUS', dataId: 'maxHp', value: 10 }] };
    party.inventory.push(charm);
    assert.equal(party.equipItem(hero, charm).success, true);
    hero.hp = hero.maxHp;
    assert.equal(party.equipItem(hero, null).success, true);
    assert.equal(hero.hp, hero.maxHp);
});

test('SessionSerializer persists RNG state and deep-clones nested data', () => {
    rng.seed(999);
    rng.next();
    const party = new Game_Party();
    party.slots[4] = new Game_Battler(testActors[0]);
    party.storyFlags.alpha = true;
    const json = SessionSerializer.toJSON({ party, exploration: null, battle: null, interpreter: null });
    party.storyFlags.alpha = false;
    assert.equal(json.party.storyFlags.alpha, true);

    const expectedNext = rng.next();
    const restored = SessionSerializer.fromJSON(json);
    assert.equal(rng.setState(restored.rng), true);
    assert.equal(rng.next(), expectedNext);
});

test('escapeHtml, sanitizeAssetKey, and pickWeighted behave safely', () => {
    assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    assert.equal(sanitizeAssetKey("pixie');background:url(evil"), '');
    assert.equal(sanitizeAssetKey('NPC_Alicia'), 'NPC_Alicia');
    rng.seed(7);
    assert.equal(pickWeighted([{ id: 'zero', weight: 0 }, { id: 'only', weight: 5 }]).id, 'only');
});

test('EffectSystem supports mp_heal and remove_status effects used by pub drinks', () => {
    const summoner = new Game_Battler(testActors[0]);
    summoner.mp = 10;
    summoner.states.push({ id: 'weakened', turns: 3 });

    const mpResult = EffectSystem.apply('mp_heal', 25, null, summoner, {});
    assert.equal(mpResult.type, 'mp_heal');
    assert.equal(mpResult.value, 25);
    assert.equal(summoner.mp, 35);
    assert.match(EffectSystem.getPreview('mp_heal', 10, summoner, null), /MP: 35\/50 -> 45\/50/);

    const cure = EffectSystem.apply('remove_status', 'weakened', null, summoner, {});
    assert.equal(cure.type, 'state_remove');
    assert.equal(cure.status, 'weakened');
    assert.equal(summoner.isStateAffected('weakened'), false);
    assert.equal(EffectSystem.apply('remove_status', 'weakened', null, summoner, {}), null);
    assert.equal(EffectSystem.getPreview('remove_status', 'weakened', summoner, null), 'Cures weakened');
});

test('InterpreterSystem handles MUSIC and SET_STATUS shrine commands', () => {
    const system = new InterpreterSystem();
    const state = new InterpreterState();
    state.start([
        { type: 'MUSIC', name: 'emotional2_sadNostalgic' },
        { type: 'SET_STATUS', text: 'Nostalgic...' }
    ]);
    const events = system.runUntilPause(state, { party: new Game_Party() });
    assert.deepEqual(events, [
        { type: 'PLAY_MUSIC', name: 'emotional2_sadNostalgic' },
        { type: 'SET_STATUS', text: 'Nostalgic...' }
    ]);
});

test('evaluateFormula evaluates arithmetic safely without dynamic code execution', () => {
    assert.equal(evaluateFormula('6 + 1.2 * a.level', { level: 5 }), 12);
    assert.equal(evaluateFormula('(a.atk + b.def) * 2 - 3', { atk: 4 }, { def: 3 }), 11);
    assert.equal(evaluateFormula('Math.floor(-5 / 2)', {}), -3);
    assert.equal(evaluateFormula('a.constructor.constructor("return 1")()', { level: 1 }), 0);
    assert.equal(evaluateFormula('globalThis.process', {}), 0);
    assert.equal(evaluateFormula('10 / 0', {}), 0);
});

test('BattleAdapter passes fixed 4-slot party array so PARASITE never drains the Summoner', () => {
    const party = new Game_Party();
    const parasite = new Game_Battler({
        id: 'larva', name: 'Larva', maxHp: 20, level: 1,
        passives: [{ id: 'parasite', traits: [{ code: 'PARASITE', value: 5 }] }]
    });
    parasite.hp = 10;
    const summoner = new Game_Battler(testActors[0]);
    summoner.hp = 30;
    party.slots[1] = parasite; // slot 0 empty
    party.slots[4] = summoner;

    const adapter = new BattleAdapter(party, new BattleSystem());
    adapter.setup([], 0, 0);
    const events = adapter.startTurn({ battler: parasite, index: 1, isEnemy: false });
    assert.equal(events.some(e => e.type === 'passive_drain'), false);
    assert.equal(summoner.hp, 30);
});

test('advanceChaser does not stack onto another enemy tile', () => {
    const floor = {
        tiles: Array.from({ length: 5 }, () => Array(5).fill('.')),
        events: [
            { x: 2, y: 2, type: 'enemy', behavior: 'chase', hidden: false, isObstacle: false },
            { x: 1, y: 2, type: 'enemy', behavior: 'chase', hidden: false, isObstacle: false }
        ]
    };
    const [chaser] = floor.events;
    advanceChaser(chaser, floor, 0, 2);
    assert.equal(chaser.x === 1 && chaser.y === 2, false);
});

test('SessionSerializer reconnects battle turnQueue references and preserves boss phases', () => {
    Registry.set('skills', { attack: { id: 'attack', name: 'Attack', target: 'enemy', effects: [] } });
    const party = new Game_Party();
    const hero = new Game_Battler(testActors[1]);
    party.slots[0] = hero;
    party.slots[4] = new Game_Battler(testActors[0]);

    const boss = new Game_Battler({ id: 'eternalWarden', name: 'Eternal Warden', maxHp: 180, level: 8, skills: ['attack'] }, 8, true);
    boss.phase = 1;
    boss.patternStep = 2;

    const battle = {
        round: 2,
        tileX: 3,
        tileY: 4,
        isSneakAttack: false,
        result: null,
        participants: { party, enemies: [boss] },
        turnQueue: [{
            battler: hero,
            index: 0,
            isEnemy: false,
            totalSpeed: 5,
            action: { subject: hero, target: boss, skillId: 'attack', speed: 5, item: Registry.getSkill('attack') }
        }]
    };

    const json = SessionSerializer.toJSON({ party, battle, exploration: null, interpreter: null });
    const restored = SessionSerializer.fromJSON(json);
    const restoredHero = restored.party.slots[0];
    const restoredBoss = restored.battle.participants.enemies[0];

    assert.equal(restoredBoss.phase, 1);
    assert.equal(restoredBoss.patternStep, 2);
    assert.equal(restored.battle.turnQueue[0].battler, restoredHero);
    assert.equal(restored.battle.turnQueue[0].action.target, restoredBoss);
    assert.equal(restored.battle.turnQueue[0].action.subject, restoredHero);
    assert.equal(restored.battle.turnQueue[0].action.item.id, 'attack');
});

test('findPath computes shortest BFS path around obstacles', () => {
    const blocked = new Set(['1,0', '1,1']);
    const path = findPath(3, 3, (x, y) => !blocked.has(`${x},${y}`), { x: 0, y: 0 }, { x: 2, y: 0 });
    assert.deepEqual(path[0], { x: 0, y: 0 });
    assert.deepEqual(path[path.length - 1], { x: 2, y: 0 });
    assert.equal(path.length, 7);
});

test('Track A: unified 5-color elements, poison DoT, sleep restriction, and wake-on-damage', () => {
    const chart = {
        Red: { strong: ['Green'], weak: ['Blue'] },
        Green: { strong: ['Blue'], weak: ['Red'] },
        Blue: { strong: ['Red'], weak: ['Green'] },
        White: { strong: ['Black'], weak: ['Black'] },
        Black: { strong: ['White'], weak: ['White'] }
    };
    assert.equal(calculateElementMultiplier(['Red'], ['Green'], chart), 1.5);
    assert.equal(calculateElementMultiplier(['Red'], ['Blue'], chart), 0.75);
    assert.equal(calculateElementMultiplier(['White'], ['Black'], chart), 1.5);

    Registry.set('states', {
        sleep: { id: 'sleep', name: 'Sleep', restriction: 4, duration: 3, removeAtDamage: true, traits: [] },
        poison: { id: 'poison', name: 'Poison', duration: 3, traits: [{ code: 'HRG', value: -0.1 }] }
    });
    Registry.set('skills', {
        attack: { id: 'attack', name: 'Attack', target: 'enemy', effects: [{ type: 'hp_damage', formula: '5' }] }
    });

    const party = new Game_Party();
    const sleeper = new Game_Battler({ id: 'hero', name: 'Sleeper', maxHp: 30, level: 1, skills: ['attack'] });
    const enemy = new Game_Battler({ id: 'foe', name: 'Foe', maxHp: 30, level: 1, skills: ['attack'] }, 1, true);
    party.slots[0] = sleeper;
    party.slots[4] = new Game_Battler(testActors[0]);
    sleeper.addState('sleep');

    const sys = new BattleSystem();
    const state = sys.createSession({ party, enemies: [enemy] });
    const skipped = sys.executeAction(state, { subject: sleeper, target: enemy, skillId: 'attack', item: Registry.getSkill('attack') });
    assert.equal(skipped[0].type, 'restricted');
    assert.equal(enemy.hp, 30);

    // Waking on damage
    const wakeEvents = sys.executeAction(state, { subject: enemy, target: sleeper, skillId: 'attack', item: Registry.getSkill('attack') });
    assert.equal(wakeEvents.some(e => e.type === 'state_remove' && e.status === 'sleep'), true);
    assert.equal(sleeper.isStateAffected('sleep'), false);

    // Poison DoT via negative HRG
    const poisoned = new Game_Battler({ id: 'p', name: 'Poisoned', maxHp: 50, level: 1 });
    poisoned.addState('poison');
    const dotEvents = poisoned.onTurnStart([poisoned], [], { states: Registry.get('states') });
    assert.equal(dotEvents.some(e => e.type === 'damage' && e.value === 5), true);
    assert.equal(poisoned.hp, 45);
});

test('Track A: BattleSystem owns battle-start passives, flee, rewards, and post-battle heal', () => {
    const party = new Game_Party();
    const scout = new Game_Battler({
        id: 'scout', name: 'Scout', maxHp: 30, level: 1,
        passives: [
            { id: 'amb', traits: [{ code: 'BATTLE_START_DAMAGE', value: 4 }] },
            { id: 'pbh', traits: [{ code: 'POST_BATTLE_HEAL', value: 3 }] },
            { id: 'gd', traits: [{ code: 'GOLD_DIGGER', value: 10 }] }
        ]
    });
    scout.hp = 10;
    party.slots[0] = scout;
    party.slots[4] = new Game_Battler(testActors[0]);
    const foe = new Game_Battler({ id: 'slime', name: 'Slime', maxHp: 10, level: 1, gold: 5, expGrowth: 4 }, 1, true);
    const sys = new BattleSystem();
    const state = sys.createSession({ party, enemies: [foe] });

    const startEvents = sys.applyBattleStartPassives(state);
    assert.equal(startEvents.some(e => e.type === 'damage' && e.value === 4), true);
    assert.equal(foe.hp, 6);

    const rewards = sys.calculateRewards(state, []);
    assert.equal(rewards.totalGold, 15);
    const claim = sys.claimVictoryRewards(state, rewards);
    assert.equal(party.gold, 15);
    assert.equal(scout.hp, 13);
    assert.equal(claim.passiveMessages.length, 1);

    assert.equal(BattleSystem.getFleeChance(party), 0.5);
});

test('Track B & C: GameSession, ProgressionSystem.evolve/sacrifice, and battle/dialogue checkpoint round-trip', () => {
    const party = new Game_Party();
    const pixie = new Game_Battler(testActors[1]);
    party.slots[0] = pixie;
    party.slots[4] = new Game_Battler(testActors[0]);
    party.gold = 100;

    const evoResult = ProgressionSystem.evolve(party, pixie, new Game_Battler({ id: 'highPixie', name: 'High Pixie', maxHp: 30, level: 6 }), { gold: 25 });
    assert.equal(evoResult.ok, true);
    assert.equal(party.gold, 75);
    assert.equal(party.slots[0].name, 'High Pixie');

    assert.equal(ProgressionSystem.sacrifice(party, party.summoner, 999).ok, false);
    const sac = ProgressionSystem.sacrifice(party, party.slots[0], 40);
    assert.equal(sac.ok, true);
    assert.equal(party.gold, 115);

    // Dialogue cursor + GameSession serialization
    const session = new GameSession({ party, interpreter: new InterpreterState() });
    session.setDialogueCursor({ graphId: 'npc_alicia', currentNodeId: 'talk_hub', history: ['root_router'], returnStack: [] });
    const json = SessionSerializer.toJSON(session);
    const restored = SessionSerializer.fromJSON(json);
    assert.equal(restored instanceof GameSession, true);
    assert.deepEqual(restored.interpreter.dialogue, { graphId: 'npc_alicia', currentNodeId: 'talk_hub', history: ['root_router'], returnStack: [] });
});

test('InterpreterSystem GIVE_ITEM supports itemType random and excludes key/quest items', () => {
    rng.seed(123);
    const system = new InterpreterSystem();
    const party = new Game_Party();
    const items = [
        { id: 'guild_key', name: 'Guild Key', type: 'key' },
        { id: 'shattered_blade', name: 'Shattered Blade', type: 'quest' },
        { id: 'hp_tonic', name: 'HP Tonic', type: 'consumable' }
    ];
    const state = new InterpreterState();
    state.start([{ type: 'GIVE_ITEM', itemType: 'random' }]);
    const events = system.runUntilPause(state, { party, dataManager: { items } });
    assert.equal(party.inventory.length, 1);
    assert.equal(party.inventory[0].id, 'hp_tonic');
    assert.equal(events.some(e => e.type === 'LOG' && e.text.includes('HP Tonic')), true);
});

test('Proposal 3A: instance-scoped RNG and ContentCatalog isolate concurrent runs from globals', () => {
    const contentA = createContentCatalog({
        actors: testActors,
        skills: {
            strike: { id: 'strike', name: 'Strike', element: 'Red', target: 'enemy', effects: [{ type: 'hp_damage', formula: '4' }] }
        },
        elements: { Red: { strong: ['Green'], weak: ['Blue'] } },
        states: {},
        items: [{ id: 'tonic_a', name: 'Tonic A', type: 'consumable', effects: [{ type: 'hp_heal', value: 5 }] }]
    });
    const contentB = createContentCatalog({
        actors: testActors,
        skills: {
            strike: { id: 'strike', name: 'Strike', element: 'Red', target: 'enemy', effects: [{ type: 'hp_damage', formula: '4' }] }
        },
        elements: { Red: { strong: ['Green'], weak: ['Blue'] } },
        states: {},
        items: [{ id: 'tonic_b', name: 'Tonic B', type: 'consumable', effects: [{ type: 'hp_heal', value: 5 }] }]
    });

    const rngA = new RNG(2026);
    const rngB = new RNG(2026);
    const sysA = new BattleSystem({ rng: rngA, content: contentA });
    const sysB = new BattleSystem({ rng: rngB, content: contentB });

    const makeParty = () => {
        const p = new Game_Party();
        p.slots[0] = new Game_Battler({ id: 'h', name: 'H', maxHp: 30, elements: ['Red'], skills: ['strike'] });
        p.slots[4] = new Game_Battler(testActors[0]);
        return p;
    };
    const makeEnemy = () => new Game_Battler({ id: 'e', name: 'E', maxHp: 30, elements: ['Green'], skills: ['strike'] }, 1, true);

    const stateA = sysA.createSession({ party: makeParty(), enemies: [makeEnemy()] });
    const stateB = sysB.createSession({ party: makeParty(), enemies: [makeEnemy()] });

    // Interleave calls while advancing global rng and mutating global Registry
    rng.seed(777);
    rng.next();
    sysA.planRound(stateA);
    Registry.set('elements', { Red: { strong: [], weak: ['Green'] } });
    rng.next();
    sysB.planRound(stateB);

    const evA = sysA.executeAction(stateA, { subject: stateA.participants.party.slots[0], target: stateA.participants.enemies[0], skillId: 'strike' });
    rng.next();
    const evB = sysB.executeAction(stateB, { subject: stateB.participants.party.slots[0], target: stateB.participants.enemies[0], skillId: 'strike' });

    assert.equal(stateA.participants.enemies[0].hp, stateB.participants.enemies[0].hp);
    assert.deepEqual(rngA.getState(), rngB.getState());
    assert.equal(evA[1].value, evB[1].value);

    // InterpreterSystem reads session.content + session.rng without touching global singletons
    const interpParty = new Game_Party();
    const interpState = new InterpreterState();
    interpState.start([{ type: 'GIVE_ITEM', itemType: 'random' }]);
    new InterpreterSystem().runUntilPause(interpState, { party: interpParty, content: contentA, rng: new RNG(5) });
    assert.equal(interpParty.inventory.length, 1);
    assert.equal(interpParty.inventory[0].id, 'tonic_a');
    assert.equal(Object.isFrozen(contentA), true);
});

test('Proposal 3B: useConsumableItem handles field consumption without Game_Action', () => {
    const party = new Game_Party();
    const ally = new Game_Battler(testActors[0]);
    ally.hp = 10;
    ally.mp = 5;
    ally.states.push({ id: 'weakened', turns: 2 });
    const elixir = {
        id: 'elixir',
        name: 'Elixir',
        type: 'consumable',
        effects: [
            { type: 'hp_heal', value: 12 },
            { type: 'mp_heal', value: 20 },
            { type: 'remove_status', value: 'weakened' }
        ]
    };
    party.inventory.push(elixir);
    const events = useConsumableItem({ party, subject: party, item: elixir, target: ally, rng: new RNG(42) });

    assert.equal(party.inventory.length, 0);
    assert.equal(ally.hp, 22);
    assert.equal(ally.mp, 25);
    assert.equal(ally.isStateAffected('weakened'), false);
    assert.equal(events.some(e => e.type === 'use_item'), true);
    assert.equal(events.some(e => e.type === 'heal' && e.animation === 'healing_sparkle'), true);
    assert.equal(events.some(e => e.type === 'mp_heal'), true);
    assert.equal(events.some(e => e.type === 'state_remove'), true);
});

test('Proposal 3C: RandomWalkGenerator emits plain event records matching deserialized checkpoints', () => {
    const gen = new RandomWalkGenerator({ rng: new RNG(31415) });
    const floor = gen.generate(
        { title: 'Parity', depth: 1, events: [{ id: 'enemy', count: 1 }] },
        0,
        [{ id: 'enemy', type: 'enemy', symbol: 'E', behavior: 'chase' }],
        [],
        null,
        testActors
    );
    assert.ok(floor.events.length >= 1);
    const generated = floor.events[0];
    assert.equal(Object.getPrototypeOf(generated), Object.prototype);

    const expected = createEventRecord(generated.x, generated.y, generated);
    const roundTripped = JSON.parse(JSON.stringify(generated));
    assert.deepEqual(roundTripped, expected);
});

test('Proposal 1: floor treasures, CLEAR_EVENT, MODIFY_PARTY_MAX_HP, flameRebirth, and etherealBody', () => {
    const items = [
        { id: 'hp_tonic', name: 'HP Tonic', type: 'consumable' },
        { id: 'shattered_blade', name: 'Shattered Blade', type: 'quest' }
    ];
    const party = new Game_Party();
    const hero = new Game_Battler(testActors[1]);
    party.slots[0] = hero;
    party.slots[4] = new Game_Battler(testActors[0]);
    const hpBefore = hero.maxHp;

    const sys = new InterpreterSystem({ rng: new RNG(9) });
    const floorMap = { floorIndex: 0, floors: [{ treasures: ['shattered_blade'] }] };
    const state = new InterpreterState();
    state.start([
        { type: 'GIVE_ITEM', itemType: 'random' },
        { type: 'MODIFY_PARTY_MAX_HP', amount: 2 },
        { type: 'CLEAR_EVENT' }
    ]);
    const events = sys.runUntilPause(state, { party, map: floorMap, dataManager: { items } });

    assert.equal(party.inventory.some(i => i.id === 'shattered_blade'), true);
    assert.equal(hero.maxHp, hpBefore + 2);
    assert.equal(events.some(e => e.type === 'CLEAR_EVENT'), true);

    // Fallback when floor has no treasures
    const emptyParty = new Game_Party();
    const fallbackState = new InterpreterState();
    fallbackState.start([{ type: 'GIVE_ITEM', itemType: 'random' }]);
    sys.runUntilPause(fallbackState, { party: emptyParty, map: { floorIndex: 0, floors: [{}] }, dataManager: { items } });
    assert.equal(emptyParty.inventory[0]?.id, 'hp_tonic');

    // flameRebirth and etherealBody
    assert.equal(authoredSkills.flameRebirth.effects.some(e => e.type === 'hp_heal'), true);
    assert.equal(authoredSkills.flameRebirth.effects.some(e => e.type === 'add_status' && e.status === 'regen'), true);
    assert.equal(authoredPassives.etherealBody.traits.some(t => t.code === 'EVA' && t.value === 0.15), true);
});

test('Proposal 4: runStorage.summarize handles empty, corrupt, and valid v1 checkpoints', () => {
    assert.equal(runStorage.summarize(null), null);
    assert.equal(runStorage.summarize(''), null);
    assert.deepEqual(runStorage.summarize('{bad json'), { corrupt: true });
    assert.deepEqual(runStorage.summarize(JSON.stringify({ version: 2 })), { corrupt: true });

    const valid = JSON.stringify({
        version: 1,
        timestamp: 1700000000000,
        party: { gold: 77, slots: [{ name: 'Pixie' }, null, null, null, { name: 'Alex', hp: 18 }] },
        exploration: { floorIndex: 0, floors: [{ title: 'Floor 1: Entry Hall', depth: 1 }], runActive: true },
        battle: { round: 2, result: null },
        interpreter: { dialogue: { graphId: 'npc_alicia', currentNodeId: 'talk_hub' } }
    });
    assert.deepEqual(runStorage.summarize(valid), {
        corrupt: false,
        floorTitle: 'Floor 1: Entry Hall',
        floorDepth: 1,
        gold: 77,
        memberCount: 2,
        runActive: true,
        inBattle: true,
        inDialogue: true,
        timestamp: 1700000000000
    });

    assert.equal(runStorage.slotKey(1), 'stillnight_save_data');
    assert.equal(runStorage.slotKey(2), 'stillnight_save_data_2');
    assert.equal(runStorage.slotKey(3), 'stillnight_save_data_3');
    assert.throws(() => runStorage.slotKey(0), RangeError);
    assert.throws(() => runStorage.slotKey(4), RangeError);
});

test('RESTORE_COMMANDER_MP refills summoner MP and clears weakened on party members', () => {
    const party = new Game_Party();
    const summoner = new Game_Battler(testActors[0]);
    summoner.mp = 12;
    const ally = new Game_Battler(testActors[1]);
    ally.addState('weakened');
    party.slots[0] = ally;
    party.slots[4] = summoner;

    const sys = new InterpreterSystem({ rng: new RNG(1) });
    const state = new InterpreterState();
    state.start([{ type: 'RESTORE_COMMANDER_MP', message: 'Restored!' }]);
    const events = sys.runUntilPause(state, { party });

    assert.equal(summoner.mp, summoner.maxMp);
    assert.equal(ally.isStateAffected('weakened'), false);
    assert.equal(events.some(e => e.type === 'LOG' && e.text === 'Restored!'), true);
    assert.equal(events.some(e => e.type === 'PLAY_SOUND' && e.name === 'HEAL'), true);
});

test('breakable_wall places on interior adjacent wall and breaks after hp hits', () => {
    const wallDef = {
        id: 'breakable_wall',
        type: 'wall',
        symbol: ' ',
        cssClass: '',
        trigger: 'touch',
        isObstacle: true,
        placement: 'wall',
        scripts: { onInteract: [{ type: 'BREAKABLE_WALL', hp: 2 }] }
    };
    const gen = new FixedLayoutGenerator({ rng: new RNG(7) });
    const floor = gen.generate(
        {
            title: 'Wall Test',
            depth: 2,
            layout: [
                '#####',
                '#.#.#',
                '#...#',
                '#.S.#',
                '#####'
            ],
            events: [{ id: 'breakable_wall', count: 1 }]
        },
        0,
        [wallDef],
        [],
        null,
        testActors
    );
    assert.equal(floor.events.length, 1);
    const ev = floor.events[0];
    assert.equal(floor.tiles[ev.y][ev.x], '#');
    assert.ok(ev.x > 0 && ev.x < 4 && ev.y > 0 && ev.y < 4);

    const sys = new InterpreterSystem({ rng: new RNG(2) });
    const s1 = new InterpreterState();
    s1.start(ev.scripts.onInteract, ev);
    const e1 = sys.runUntilPause(s1, {});
    assert.equal(ev.hp, 1);
    assert.equal(e1.some(e => e.type === 'WALL_BROKEN'), false);

    const s2 = new InterpreterState();
    s2.start(ev.scripts.onInteract, ev);
    const e2 = sys.runUntilPause(s2, {});
    assert.equal(ev.hp, 0);
    assert.equal(e2.some(e => e.type === 'WALL_BROKEN' && e.x === ev.x && e.y === ev.y), true);
});

test('BattleSystem.executeCommanderOrder handles mend, ward, focus, and insufficient MP', () => {
    const content = createContentCatalog({
        actors: testActors,
        skills: {
            attack: { id: 'attack', name: 'Attack', element: null, target: 'enemy', effects: [{ type: 'hp_damage', formula: '5' }] },
            sweep: { id: 'sweep', name: 'Sweep', element: null, target: 'all-enemy', effects: [{ type: 'hp_damage', formula: '3' }] }
        },
        elements: {},
        states: {
            weakened: { id: 'weakened', name: 'Weakened', duration: 9999, traits: [{ code: 'PARAM_RATE', dataId: 'atk', value: 0.5 }] },
            ward: { id: 'ward', name: 'Ward', duration: 2, traits: [{ code: 'PARAM_PLUS', dataId: 'def', value: 6 }] },
            focus: { id: 'focus', name: 'Focus', duration: 2, traits: [{ code: 'PARAM_RATE', dataId: 'atk', value: 1.25 }, { code: 'CRI', value: 0.15 }] }
        },
        items: []
    });

    const sys = new BattleSystem({ rng: new RNG(11), content });
    const summoner = new Game_Battler({ id: 'sum', name: 'Alex', role: 'Summoner', maxHp: 30, maxMp: 100 });
    const allyA = new Game_Battler({ id: 'a', name: 'Pixie', role: 'Healer', maxHp: 20, skills: ['attack'] });
    const allyB = new Game_Battler({ id: 'b', name: 'Imp', role: 'Attacker', maxHp: 20, skills: ['sweep'] });
    allyA.hp = 8;
    allyA.states.push({ id: 'weakened', turns: 9999 });
    const party = new Game_Party();
    party.slots[0] = allyA;
    party.slots[1] = allyB;
    party.slots[4] = summoner;

    const strongEnemy = new Game_Battler({ id: 'e1', name: 'Strong', maxHp: 30, skills: ['attack'] }, 1, true);
    const weakEnemy = new Game_Battler({ id: 'e2', name: 'Weak', maxHp: 10, skills: ['attack'] }, 1, true);
    const state = sys.createSession({ party, enemies: [strongEnemy, weakEnemy] });
    state.turnQueue = [
        { battler: allyA, isEnemy: false, action: { subject: allyA, skillId: 'attack', target: strongEnemy } },
        { battler: allyB, isEnemy: false, action: { subject: allyB, skillId: 'sweep', target: strongEnemy } }
    ];

    // Mend heals lowest-ratio ally & clears weakened
    const mend = sys.executeCommanderOrder(state, 'mend');
    assert.equal(mend.ok, true);
    assert.equal(summoner.mp, 100 - COMMANDER_ORDERS.mend.mpCost);
    assert.equal(allyA.hp, 15);
    assert.equal(allyA.isStateAffected('weakened'), false);

    // Ward shields all living active allies
    const ward = sys.executeCommanderOrder(state, 'ward');
    assert.equal(ward.ok, true);
    assert.equal(summoner.mp, 100 - COMMANDER_ORDERS.mend.mpCost - COMMANDER_ORDERS.ward.mpCost);
    assert.equal(allyA.isStateAffected('ward'), true);
    assert.equal(allyB.isStateAffected('ward'), true);
    assert.equal(summoner.isStateAffected('ward'), true);

    // Focus buffs creatures & retargets single-target offensive queued action to weakest enemy
    const focus = sys.executeCommanderOrder(state, 'focus');
    assert.equal(focus.ok, true);
    assert.equal(summoner.mp, 5);
    assert.equal(allyA.isStateAffected('focus'), true);
    assert.equal(allyB.isStateAffected('focus'), true);
    assert.equal(summoner.isStateAffected('focus'), false);
    assert.equal(state.turnQueue[0].action.target, weakEnemy);
    assert.equal(state.turnQueue[1].action.target, strongEnemy); // AoE stays untouched

    // Insufficient MP rejected cleanly without mutating MP
    const denied = sys.executeCommanderOrder(state, 'focus');
    assert.equal(denied.ok, false);
    assert.equal(denied.reason, 'insufficient_mp');
    assert.equal(summoner.mp, 5);
});

test('Step 1: battleSpeed normalizes invalid values and scales properly', () => {
    const store = new SettingsStore({
        load: () => ({ battleSpeed: 'warp' }),
        save: () => {}
    });
    store.load();
    assert.equal(store.get('battleSpeed'), 'normal');

    const fastStore = new SettingsStore({
        load: () => ({ battleSpeed: 'instant' }),
        save: () => {}
    });
    fastStore.load();
    assert.equal(fastStore.get('battleSpeed'), 'instant');

    SettingsAdapter.setBattleSpeed('fast');
    assert.equal(SettingsAdapter.battleSpeed, 'fast');
    assert.equal(SettingsAdapter.battleSpeedScale, 0.4);
    SettingsAdapter.setBattleSpeed('instant');
    assert.equal(SettingsAdapter.battleSpeedScale, 0);
    SettingsAdapter.setBattleSpeed('invalid');
    assert.equal(SettingsAdapter.battleSpeed, 'normal');
    assert.equal(SettingsAdapter.battleSpeedScale, 1);
});

test('Step 1: all-ally consumable applies XP to every living party member', () => {
    const party = new Game_Party();
    const a1 = new Game_Battler(testActors[1]);
    const a2 = new Game_Battler(testActors[2]);
    const fallen = new Game_Battler(testActors[3]);
    fallen.hp = 0;
    party.slots[0] = a1;
    party.slots[1] = a2;
    party.slots[2] = fallen;

    const elixir = {
        id: 'elixir_of_insight',
        name: 'Elixir of Insight',
        type: 'consumable',
        scope: 'all-ally',
        effects: [{ type: 'xp', value: 50 }]
    };
    party.inventory.push(elixir);
    const events = useConsumableItem({ party, subject: party, item: elixir, target: a1, rng: new RNG(13) });

    assert.equal(party.inventory.length, 0);
    assert.ok(a1.level > 1 || a1.xp > 0);
    assert.ok(a2.level > 1 || a2.xp > 0);
    assert.equal(fallen.xp, 0);
    assert.equal(events[0].msg.includes('on the party.'), true);
    assert.equal(events.filter(e => e.type === 'xp').length, 2);
});

test('Step 2: bestiary rules are pure and selectBestiary masks undiscovered creatures', () => {
    const initial = {};
    const afterEnc = recordEncounter(initial, ['pixie', 'imp'], 1000);
    assert.deepEqual(initial, {});
    assert.equal(afterEnc.pixie.seen, 1);
    assert.equal(afterEnc.imp.seen, 1);

    const afterDefeat = recordDefeat(afterEnc, ['imp'], 2000);
    assert.equal(afterEnc.imp.defeated, 0);
    assert.equal(afterDefeat.imp.defeated, 1);

    const afterRecruit = recordRecruit(afterDefeat, 'guard', 3000);
    assert.equal(afterRecruit.guard.recruited, 1);
    assert.equal(afterRecruit.guard.seen, 1);

    const summary = summarizeBestiary(afterRecruit, testActors);
    assert.deepEqual(summary, { discoveredCount: 3, totalCount: 3 });

    const view = selectBestiary(afterEnc, {
        actors: testActors,
        skills: { attack: { name: 'Attack' } },
        passives: {},
        items: []
    });
    assert.equal(view.discoveredCount, 2);
    assert.equal(view.totalCount, 3);
    const guardEntry = view.entries.find(e => e.id === 'guard');
    assert.equal(guardEntry.discovered, false);
    assert.equal(guardEntry.name, '???');
    const pixieEntry = view.entries.find(e => e.id === 'pixie');
    assert.equal(pixieEntry.discovered, true);
    assert.equal(pixieEntry.name, 'Pixie');
    assert.deepEqual(pixieEntry.skills, ['Attack']);
});

test('Step 4: BREAKABLE_WALL pushes onBreak reward script when destroyed', () => {
    const party = new Game_Party();
    const items = [{ id: 'sigil_ink', name: 'Sigil Ink', type: 'consumable' }];
    const wall = { x: 2, y: 2, hp: 1 };
    const sys = new InterpreterSystem({ rng: new RNG(5) });
    const state = new InterpreterState();
    state.start([
        {
            type: 'BREAKABLE_WALL',
            hp: 2,
            breakMessage: 'Hidden alcove opened!',
            onBreak: [
                { type: 'GIVE_GOLD', value: 35 },
                { type: 'GIVE_ITEM', itemId: 'sigil_ink' }
            ]
        }
    ], wall);
    const events = sys.runUntilPause(state, { party, dataManager: { items } });

    assert.equal(wall.hp, 0);
    assert.equal(party.gold, 35);
    assert.equal(party.inventory.some(i => i.id === 'sigil_ink'), true);
    assert.equal(events.some(e => e.type === 'WALL_BROKEN' && e.x === 2 && e.y === 2), true);
    assert.equal(events.some(e => e.type === 'LOG' && e.text === 'Hidden alcove opened!'), true);
});

test('QuestSystem.completeQuest awards XP, returns levelUps, and sets reward flags', () => {
    const party = new Game_Party();
    const ally = new Game_Battler(testActors[1]);
    const fallen = new Game_Battler(testActors[2]);
    fallen.hp = 0;
    party.slots[0] = ally;
    party.slots[1] = fallen;
    party.inventory.push({ id: 'obsidian_shard', name: 'Obsidian Shard', type: 'quest' });

    const log = { active: [], completed: [] };
    QuestSystem.acceptQuest(log, 'q_test');
    const questDef = {
        id: 'q_test',
        name: 'Test Contract',
        requirements: { items: [{ id: 'obsidian_shard', qty: 1, consume: true }] },
        rewards: {
            gold: 120,
            xp: 100,
            items: [{ id: 'wind_charm', qty: 1 }],
            flags: ['q_done']
        }
    };
    const res = QuestSystem.completeQuest(log, questDef, party, { items: [{ id: 'wind_charm', name: 'Wind Charm', type: 'equipment' }] }, new RNG(7));

    assert.equal(res.ok, true);
    assert.equal(res.xpAwarded, 100);
    assert.ok(Array.isArray(res.levelUps) && res.levelUps.length === 1);
    assert.equal(party.gold, 120);
    assert.equal(party.storyFlags.q_done, true);
    assert.equal(party.hasItem('wind_charm'), true);
    assert.equal(party.hasItem('obsidian_shard'), false);
    assert.equal(fallen.xp, 0);
});

test('EncounterAdapter fallback excludes Boss, Summoner, and None (egg) roles', () => {
    const actors = [
        { id: 'eternalWarden', name: 'Eternal Warden', role: 'Boss', maxHp: 100 },
        { id: 'summoner', name: 'Alex', role: 'Summoner', maxHp: 18 },
        { id: 'egg', name: 'Egg', role: 'None', maxHp: 5 },
        { id: 'imp', name: 'Imp', role: 'Attacker', maxHp: 8 }
    ];
    for (let seed = 1; seed <= 10; seed++) {
        const enemies = EncounterAdapter.generateEnemies({}, null, 1, null, {
            rng: new RNG(seed),
            content: { get: (k) => (k === 'actors' ? actors : null) }
        });
        assert.ok(enemies.length >= 1);
        for (const e of enemies) {
            assert.equal(e.role, 'Attacker');
        }
    }
});

test('Step 2: selectMapGrid assigns hover tooltips to revealed events and weak walls', () => {
    const state = {
        floorIndex: 0,
        playerX: 1,
        playerY: 1,
        config: { MAX_W: 4, MAX_H: 4 },
        floors: [{
            tiles: [
                ['#', '#', '#', '#'],
                ['#', '.', '.', '#'],
                ['#', '.', '.', '#'],
                ['#', '#', '#', '#']
            ],
            visited: [
                [false, true, true, true],
                [true, true, true, true],
                [true, true, true, true],
                [true, true, true, true]
            ],
            events: [
                { id: 'npc_yukio', type: 'npc', symbol: 'Y', x: 2, y: 1 },
                { id: 'loc_temple', type: 'npc', symbol: 'T', x: 1, y: 2 },
                { id: 'eternal_warden', type: 'boss', symbol: 'W', x: 2, y: 2 },
                { id: 'breakable_wall', type: 'wall', symbol: ' ', x: 3, y: 1, scripts: { onInteract: [{ type: 'BREAKABLE_WALL', hp: 2 }] } }
            ]
        }]
    };
    const party = {
        members: [{ getPassiveValue: (code) => code === 'SEE_WALLS' ? 1 : 0 }]
    };
    const grid = selectMapGrid(state, party);
    const at = (x, y) => grid.find(c => c.x === x && c.y === y);
    assert.equal(at(0, 0).tooltip, '');
    assert.equal(at(1, 1).tooltip, 'Your Party');
    assert.equal(at(2, 1).tooltip, 'Yukio');
    assert.equal(at(1, 2).tooltip, 'Temple of Stillnight (Pray: HP & MP)');
    assert.equal(at(2, 2).tooltip, 'The Eternal Warden');
    assert.equal(at(3, 1).tooltip, 'Weak Wall (interact to break)');
});

test('Step 2: settingsStore muted zeroes SoundService._volume without altering masterVolume', () => {
    const store = new SettingsStore({
        load: () => ({ masterVolume: 0.8, musicVolume: 0.5, muted: true }),
        save: () => {}
    });
    store.load();
    assert.equal(store.get('muted'), true);
    assert.equal(store.get('masterVolume'), 0.8);

    SoundService.configureSettings(store);
    assert.equal(SoundService._volume('musicVolume'), 0);
    store.set('muted', false, { persist: false });
    assert.equal(SoundService._volume('musicVolume'), 0.4);
});

test('Step 4: selectBestiary projects elemental matchups and spoiler-safe evolution chains', () => {
    const actors = [
        { id: 'pixie', name: 'Pixie', role: 'Healer', maxHp: 9, elements: ['Green'], skills: ['attack'], evolutions: [{ level: 6, evolvesTo: 'highPixie' }] },
        { id: 'highPixie', name: 'High Pixie', role: 'Healer', maxHp: 15, elements: ['Green', 'White'], skills: ['attack'], evolutions: [] }
    ];
    const elements = {
        Green: { strong: ['Blue'], weak: ['Red'] },
        White: { strong: ['Black'], weak: ['Black'] }
    };
    const maskedView = selectBestiary({ pixie: { seen: 1, defeated: 0, recruited: 1 } }, { actors, elements, skills: { attack: { name: 'Attack' } }, passives: {}, items: [] });
    const pixieMasked = maskedView.entries.find(e => e.id === 'pixie');
    assert.deepEqual(pixieMasked.strengths, ['Blue']);
    assert.deepEqual(pixieMasked.weaknesses, ['Red']);
    assert.deepEqual(pixieMasked.evolvesTo, ['??? (Lv.6)']);

    const fullView = selectBestiary(
        { pixie: { seen: 1, defeated: 0, recruited: 1 }, highPixie: { seen: 1, defeated: 0, recruited: 0 } },
        { actors, elements, skills: { attack: { name: 'Attack' } }, passives: {}, items: [] }
    );
    assert.deepEqual(fullView.entries.find(e => e.id === 'pixie').evolvesTo, ['High Pixie (Lv.6)']);
    assert.deepEqual(fullView.entries.find(e => e.id === 'highPixie').evolvesFrom, ['Pixie (Lv.6)']);
    assert.deepEqual(fullView.entries.find(e => e.id === 'highPixie').weaknesses, ['Black', 'Red']);
});
