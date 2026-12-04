import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/engine/session/new_run.js';
import { ExplorationSystem } from '../src/engine/systems/exploration.js';
import { SessionSerializer } from '../src/engine/session/serializer.js';
import { Registry } from '../src/engine/data/registry.js';
import { selectMapGrid } from '../src/presentation/selectors/exploration.js';

const actors = [
    { id: 'summoner', role: 'Summoner', name: 'Commander', maxHp: 20, maxMp: 10 },
    { id: 'walker', name: 'Walker', maxHp: 20, traits: [{ code: 'MOVE_HEAL', value: 1 }] }
];
Registry.set('actors', actors);
const content = {
    actors, events: [{ id: 'enemy', type: 'enemy', symbol: '!', behavior: 'chase' }],
    startingParty: { getGold: () => 10, getInventory: () => [], getMembers: () => [{ id: 'walker', level: 1 }] },
    maps: [{ layout: ['S......'], events: [{ id: 'enemy', x: 4, y: 0 }], encounters: [{ id: 'walker' }] }]
};

test('new runs leave authored encounter definitions alone and own distinct parties and floors', () => {
    const before = JSON.stringify(content.maps);
    const first = createRun(content);
    first.party.storyFlags.gate = true;
    first.party.setVariable('visits', 7);
    first.party.knownWords.push('gate');
    first.party.slots[15] = first.party.slots[0];
    first.quests.completed.push({ id: 'gate' });
    first.exploration.runActive = false;
    const second = createRun(content);
    assert.deepEqual(second.party.storyFlags, {});
    assert.deepEqual(second.party.variables, {});
    assert.deepEqual(second.party.knownWords, []);
    assert.equal(second.party.slots[15], null);
    assert.deepEqual(second.quests.completed, []);
    assert.equal(second.exploration.runActive, true);
    assert.notEqual(first.exploration.floors[0], second.exploration.floors[0]);
    assert.equal(JSON.stringify(content.maps), before);
});

test('stationary interactions, walls, distant targets and ended runs take no turn', () => {
    const { exploration: map, party } = createRun(content);
    const system = new ExplorationSystem();
    const floor = map.floors[0];
    floor.events.push({ x: 0, y: 0, scripts: { onEnter: [] } }, { x: 1, y: 0, isObstacle: true });
    const before = JSON.stringify(map);
    assert.equal(system.interact(map, 0, 0, party).type, 'EVENT');
    assert.equal(system.move(map, 1, 0, party).type, 'INTERACT');
    assert.equal(system.move(map, 0, 1, party).reason, 'wall');
    assert.equal(system.interact(map, 2, 0, party).reason, 'distance');
    assert.equal(system.move(map, -1, 0, party).reason, 'bounds');
    assert.equal(JSON.stringify(map), before);
    map.runActive = false;
    assert.equal(system.move(map, 1, 0, party).reason, 'ended');
    assert.equal(party.summoner.mp, 10);
});

test('a saved map renders without mutation and takes the same next turn as a live map', () => {
    const session = createRun(content);
    const { party, exploration } = session;
    const system = new ExplorationSystem();
    party.setVariable('visits', 7);
    party.slots[0].hp = 10;
    const snapshot = JSON.stringify(SessionSerializer.toJSON(session));
    assert.equal(selectMapGrid(exploration, party)[4].symbol, 'E');
    assert.equal(exploration.floors[0].events[0].symbol, '!');
    const loaded = SessionSerializer.readCheckpoint(snapshot);
    assert.equal(loaded.party.getVariable('visits'), 7);
    for (const run of [session, loaded]) {
        const { party, exploration: map } = run;
        assert.equal(system.move(map, 1, 0, party).type, 'STEP');
        assert.equal(party.summoner.mp, 8);
        assert.equal(party.slots[0].hp, 11);
        assert.equal(map.floors[0].events[0].x, 3);
    }
    assert.deepEqual(selectMapGrid(loaded.exploration, loaded.party), selectMapGrid(exploration, party));
});

test('lethal drain on an already weakened party ends the run before a tile script or a chase', () => {
    const { exploration: map, party } = createRun(content);
    const floor = map.floors[0];
    floor.events.push({ x: 1, y: 0, scripts: { onEnter: [{ type: 'HEAL_PARTY' }] } });
    party.summoner.mp = 0;
    party.summoner.hp = 1;
    for (const member of party.members) member.addState('weakened');
    const result = new ExplorationSystem().move(map, 1, 0, party);
    assert.equal(result.deaths.some(e => e.type === 'GAME_OVER'), true);
    assert.equal(result.event, null);
    assert.equal(floor.events[0].x, 4);
    assert.equal(map.runActive, false);
});

test('completed fog is committed before animation and a safe step still regenerates once', () => {
    const { exploration: map, party } = createRun(content);
    const floor = map.floors[0];
    floor.safe = true;
    for (let x = 0; x < 7; x++) floor.visited[0][x] = true;
    party.slots[0].hp = 10;
    const step = new ExplorationSystem().move(map, 1, 0, party);
    assert.equal(step.reveal[18][18], false);
    assert.equal(floor.visited[18][18], true);
    assert.equal(party.summoner.mp, 10);
    assert.equal(party.slots[0].hp, 11);
});

test('old version 1 checkpoints supply missing fields and retain a fallen Commander', () => {
    const data = SessionSerializer.toJSON(createRun(content));
    delete data.exploration.runActive;
    delete data.party.variables;
    assert.deepEqual(SessionSerializer.readCheckpoint(JSON.stringify(data)).party.variables, {});
    assert.equal(SessionSerializer.readCheckpoint(JSON.stringify(data)).exploration.runActive, true);
    data.party.slots[4].hp = 0;
    assert.equal(SessionSerializer.readCheckpoint(JSON.stringify(data)).exploration.runActive, false);
    data.exploration.floorIndex = 50;
    assert.throws(() => SessionSerializer.readCheckpoint(JSON.stringify(data)), /incomplete/);
});

test('equipment swaps exchange real items and old checkpoint items discard picker metadata', () => {
    const session = createRun(content);
    const [walker, commander] = session.party.members;
    const sword = { id: 'sword', type: 'equipment' };
    const shield = { id: 'shield', type: 'equipment' };
    walker.equipmentItem = sword;
    commander.equipmentItem = shield;
    for (let i = 0; i < 2; i++) {
        const selection = { ...walker.equipmentItem, equippedBy: walker.name, equippedMember: walker };
        session.party.equipItem(commander, selection);
    }
    assert.equal(walker.equipmentItem, sword);
    assert.equal(commander.equipmentItem, shield);
    const data = JSON.parse(JSON.stringify(SessionSerializer.toJSON(session)));
    const oldItem = { ...sword, equippedMember: { name: 'Walker' }, equippedBy: 'Walker' };
    data.party.slots[0].equipmentItem = oldItem;
    data.party.inventory = [oldItem];
    const restored = SessionSerializer.readCheckpoint(JSON.stringify(data));
    assert.deepEqual(restored.party.slots[0].equipmentItem, sword);
    assert.deepEqual(restored.party.inventory, [sword]);
});
