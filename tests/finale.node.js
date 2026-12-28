import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { skills } from '../data/skills.js';
import { endings } from '../data/endings.js';
import { startingParty } from '../data/party.js';
import { Registry } from '../src/engine/data/registry.js';
import { createRun } from '../src/engine/session/new_run.js';
import { SessionSerializer } from '../src/engine/session/serializer.js';
import { BattleSystem } from '../src/engine/systems/battle.js';
import { RunSystem } from '../src/engine/systems/run.js';
import { addToChronicle, latestKeeper, WARDEN_EVENT } from '../src/engine/rules/chronicle.js';
import { EncounterAdapter } from '../src/adapters/encounter_adapter.js';
import { selectEpilogue } from '../src/presentation/selectors/chronicle.js';
import { selectBattlerView } from '../src/presentation/selectors/battle.js';

const json = name => JSON.parse(fs.readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const content = { actors: json('actors'), events: json('events'), maps: json('maps'), items: json('items'), graphs: {}, startingParty };
Registry.set('actors', content.actors);
Registry.set('skills', skills);

const wardenOf = session => session.exploration.floors.at(-1).events.find(e => e.id === WARDEN_EVENT);
function wardenBattle(session) {
    const system = new BattleSystem();
    const enemies = EncounterAdapter.generateEnemies({}, wardenOf(session).encounterData, 6);
    return { system, warden: enemies[0], state: system.createSession({ party: session.party, enemies }) };
}

test('the Warden can be reached from the Sanctum entrance', () => {
    const session = createRun(content);
    const floor = session.exploration.floors.at(-1);
    const seen = new Set([`${floor.startX},${floor.startY}`]);
    const queue = [[floor.startX, floor.startY]];
    while (queue.length) {
        const [x, y] = queue.pop();
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (floor.tiles[ny]?.[nx] !== '.' || seen.has(`${nx},${ny}`)) continue;
            seen.add(`${nx},${ny}`);
            queue.push([nx, ny]);
        }
    }
    const warden = wardenOf(session);
    assert.ok(seen.has(`${warden.x},${warden.y}`));
});

test('the Warden follows its pattern and changes phase once, even if healed', () => {
    const { system, warden, state } = wardenBattle(createRun(content));
    const plan = () => {
        system.planRound(state);
        return state.turnQueue.find(e => e.battler === warden).action.skillId;
    };
    const [first, second] = warden.actorData.phases;
    assert.deepEqual([plan(), plan(), plan(), plan(), plan()], [...first.pattern, first.pattern[0]]);

    warden.hp = Math.floor(warden.maxHp / 2) + 1;
    const attacker = state.participants.party.slots[0];
    const hit = () => system.executeAction(state, { subject: attacker, target: warden, skillId: 'attack', item: skills.attack });
    assert.equal(hit().filter(e => e.type === 'phase').length, 1);
    warden.hp = warden.maxHp;
    warden.hp = 20;
    assert.equal(hit().filter(e => e.type === 'phase').length, 0);
    assert.deepEqual([plan(), plan()], second.pattern.slice(0, 2));
});

test('the bell hits everyone, and the claw reaches the Commander only when nobody shields them', () => {
    const session = createRun(content);
    const { system, warden, state } = wardenBattle(session);
    const { party } = session;
    party.members.forEach(m => { m._baseMaxHp = m.hp = 400; });
    const act = skillId => system.executeAction(state, { subject: warden, skillId, item: skills[skillId] });
    const struck = events => events.filter(e => e.type === 'damage' || e.type === 'miss').map(e => e.target);

    assert.deepEqual(struck(act('tollingBell')), party.activeMembers);
    for (let i = 0; i < 30; i++) assert.notEqual(struck(act('vesperClaw'))[0], party.summoner);
    party.slots.fill(null, 0, 4);
    assert.deepEqual(struck(act('vesperClaw')), [party.summoner]);
});

test('the battle view names the planned action and marks attacks on everyone', () => {
    const { system, warden, state } = wardenBattle(createRun(content));
    const manager = { enemies: [warden], getPlannedAction: b => system.getPlannedAction(state, b) };
    const preview = () => {
        system.planRound(state);
        return selectBattlerView(warden, 0, 'enemy', null, manager).actionPreview;
    };
    const [claw, bell] = [preview(), preview()];
    assert.deepEqual([claw.actionName, claw.hitsAll], ['Vesper Claw', false]);
    assert.deepEqual([bell.actionName, bell.hitsAll], ['Tolling Bell', true]);
});

test('a keeper joins the next run only, survives saving, and leaves authored events alone', () => {
    const authored = JSON.stringify(content.events);
    const session = createRun(content, { actorId: 'imp', name: 'Imp', level: 40 });
    const text = JSON.stringify(SessionSerializer.toJSON(session));
    const restored = SessionSerializer.readCheckpoint(text);
    const enemies = EncounterAdapter.generateEnemies({}, wardenOf(restored).encounterData, 6);
    assert.deepEqual(enemies.map(e => [e.name, e.level]), [['Eternal Warden', 8], ['Echo of Imp', 8]]);
    assert.equal(JSON.stringify(content.events), authored);
    assert.equal(wardenOf(createRun(content)).encounterData.echo, undefined);
});

test('a run finishes once and a replayed save keeps one chronicle entry', () => {
    const session = createRun(content);
    const [fallen] = session.party.slots;
    RunSystem.recordDeaths(session, [{ type: 'DEATH', member: fallen }]);
    session.party.removeMember(fallen);
    const save = JSON.stringify(SessionSerializer.toJSON(session));

    const won = RunSystem.finish(session, 'victory');
    assert.equal(session.exploration.runActive, false);
    assert.equal(RunSystem.finish(session, 'defeat'), null);
    assert.ok(selectEpilogue(won, [], endings).paragraphs.some(p => p.includes(fallen.name)));

    const lost = RunSystem.finish(SessionSerializer.readCheckpoint(save), 'defeat', 'Demon');
    const chronicle = addToChronicle(addToChronicle([], won), lost);
    assert.deepEqual(chronicle.map(e => e.outcome), ['defeat']);
    assert.equal(latestKeeper([lost, won]).name, won.keeper.name);
    assert.equal(latestKeeper(chronicle), null);
});

test('a save from before the finale can still reach the Warden', () => {
    const data = SessionSerializer.toJSON(createRun(content));
    delete data.record;
    const last = data.exploration.floors.at(-1);
    last.events = [{ id: 'enemy', type: 'enemy', x: 9, y: 9, encounterData: { id: 'demon' }, scripts: {} }];
    const session = SessionSerializer.readCheckpoint(JSON.stringify(data));
    const { encounterData } = session.exploration.floors.at(-1).events[0];
    assert.equal(EncounterAdapter.generateEnemies({}, encounterData, 6)[0].role, 'Boss');
    assert.equal(session.record.outcome, null);
});

test('generated floors keep their authored recruit lists', () => {
    const { floors } = createRun(content).exploration;
    assert.deepEqual(floors.map(f => f.recruits), content.maps.map(m => m.recruits));
});
