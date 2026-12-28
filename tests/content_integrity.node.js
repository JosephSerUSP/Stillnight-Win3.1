import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { skills } from '../data/skills.js';
import { states } from '../data/states.js';
import { passives } from '../data/passives.js';
import { endings } from '../data/endings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(__dirname, '../data');
const GRAPHS_DIR = path.join(DATA_DIR, 'graphs');
const ASSETS_DIR = path.join(PROJECT_ROOT, 'assets');

const ENGINE_SET_FLAGS = new Set([
    'boss_killed_floor_3',
    'boss_killed_floor_6'
]);

function readJson(relPath) {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, relPath), 'utf8'));
}

const actors = readJson('actors.json');
const items = readJson('items.json');
const maps = readJson('maps.json');
const events = readJson('events.json');
const quests = readJson('quests.json');
const shops = readJson('shops.json');
const elements = readJson('elements.json');
const sounds = readJson('sounds.json');
const graphIndex = readJson('graphs/index.json');

const actorIds = new Set(actors.map(a => a.id));
const itemIds = new Set(items.map(i => i.id));
const eventIds = new Set(events.map(e => e.id));
const questIds = new Set(Object.keys(quests));
const shopIds = new Set(Object.keys(shops));
const elementIds = new Set(Object.keys(elements));
const graphIds = new Set(graphIndex);

test('actors reference valid skills, passives, elements, drops, and evolutions', () => {
    for (const actor of actors) {
        for (const skillId of actor.skills || []) {
            assert.ok(skills[skillId], `Actor '${actor.id}' references missing skill '${skillId}'`);
        }
        for (const p of actor.passives || []) {
            if (typeof p === 'string') {
                assert.ok(passives[p], `Actor '${actor.id}' references missing passive '${p}'`);
            }
        }
        for (const el of actor.elements || []) {
            assert.ok(elementIds.has(el), `Actor '${actor.id}' references invalid element '${el}'`);
        }
        for (const drop of actor.drops || []) {
            assert.ok(itemIds.has(drop.itemId), `Actor '${actor.id}' drops missing item '${drop.itemId}'`);
        }
        for (const evo of actor.evolutions || []) {
            assert.ok(actorIds.has(evo.evolvesTo), `Actor '${actor.id}' evolves into missing actor '${evo.evolvesTo}'`);
            if (evo.item) {
                assert.ok(itemIds.has(evo.item), `Actor '${actor.id}' evolution requires missing item '${evo.item}'`);
            }
        }
    }
});

test('maps reference valid events, encounters, recruits, and reachable treasures', () => {
    for (const [idx, floor] of maps.entries()) {
        for (const ev of floor.events || []) {
            assert.ok(eventIds.has(ev.id), `Map[${idx}] (${floor.title}) references missing event '${ev.id}'`);
            for (const enc of ev.encounters || []) {
                assert.ok(actorIds.has(enc.id), `Map[${idx}] event '${ev.id}' references missing actor '${enc.id}'`);
            }
        }
        for (const enc of floor.encounters || []) {
            assert.ok(actorIds.has(enc.id), `Map[${idx}] (${floor.title}) references missing encounter '${enc.id}'`);
        }
        for (const rec of floor.recruits || []) {
            assert.ok(actorIds.has(rec), `Map[${idx}] (${floor.title}) references missing recruit '${rec}'`);
        }
        for (const tr of floor.treasures || []) {
            assert.ok(itemIds.has(tr), `Map[${idx}] (${floor.title}) references missing treasure item '${tr}'`);
        }
        if (Array.isArray(floor.treasures) && floor.treasures.length > 0) {
            const hasChest = (floor.events || []).some(ev => ev.id === 'treasure');
            assert.ok(hasChest, `Map[${idx}] (${floor.title}) defines treasures without a 'treasure' event`);
        }
    }
});

test('shops and quests reference valid and obtainable items', () => {
    for (const [shopId, shop] of Object.entries(shops)) {
        for (const entry of shop.items || []) {
            assert.ok(itemIds.has(entry.id), `Shop '${shopId}' references missing item '${entry.id}'`);
        }
    }

    const obtainable = new Set();
    for (const floor of maps) {
        if ((floor.events || []).some(ev => ev.id === 'treasure')) {
            for (const id of floor.treasures || []) obtainable.add(id);
        }
    }
    for (const actor of actors) {
        for (const drop of actor.drops || []) obtainable.add(drop.itemId);
    }
    for (const shop of Object.values(shops)) {
        for (const entry of shop.items || []) obtainable.add(entry.id);
    }

    for (const [questId, quest] of Object.entries(quests)) {
        for (const req of quest.requirements?.items || []) {
            assert.ok(itemIds.has(req.id), `Quest '${questId}' requires missing item '${req.id}'`);
            assert.ok(obtainable.has(req.id), `Quest '${questId}' required item '${req.id}' is not obtainable`);
        }
        for (const rew of quest.rewards?.items || []) {
            assert.ok(itemIds.has(rew.id), `Quest '${questId}' rewards missing item '${rew.id}'`);
        }
    }
});

test('events reference valid graphs, shops, items, and contain no simulated placeholders', () => {
    const walk = (evId, cmds) => {
        for (const cmd of cmds || []) {
            if (cmd.type === 'NPC_DIALOGUE' && cmd.id) {
                assert.ok(graphIds.has(cmd.id), `Event '${evId}' references unindexed graph '${cmd.id}'`);
            }
            if (cmd.type === 'SHOP' && cmd.shopId) {
                assert.ok(shopIds.has(cmd.shopId), `Event '${evId}' references missing shop '${cmd.shopId}'`);
            }
            if (cmd.type === 'GIVE_ITEM' && cmd.itemId) {
                assert.ok(itemIds.has(cmd.itemId), `Event '${evId}' gives missing item '${cmd.itemId}'`);
            }
            if (cmd.type === 'LOG' && typeof cmd.text === 'string') {
                assert.ok(!cmd.text.includes('(Simulated)'), `Event '${evId}' contains placeholder log '${cmd.text}'`);
            }
            for (const opt of cmd.options || []) walk(evId, opt.script);
            for (const out of cmd.outcomes || []) walk(evId, out.script);
            walk(evId, cmd.then);
            walk(evId, cmd.else);
        }
    };

    for (const ev of events) {
        for (const cmds of Object.values(ev.scripts || {})) walk(ev.id, cmds);
        walk(ev.id, ev.script);
    }
});

test('dialogue graphs match index, have valid links/references, and check only settable flags', () => {
    const diskGraphs = new Set(
        fs.readdirSync(GRAPHS_DIR)
            .filter(fn => fn.endsWith('.json') && fn !== 'index.json')
            .map(fn => fn.slice(0, -5))
    );
    assert.deepEqual([...graphIds].sort(), [...diskGraphs].sort(), 'data/graphs/index.json must match files on disk');

    const flagsSet = new Set(ENGINE_SET_FLAGS);
    const flagsChecked = [];

    for (const q of Object.values(quests)) {
        for (const fl of q.rewards?.flags || []) flagsSet.add(fl);
    }

    const inspectCondition = (loc, cond) => {
        if (!cond) return;
        for (const clause of cond.split(',').map(s => s.trim()).filter(Boolean)) {
            const parts = clause.split(':');
            if (parts[0] === 'flag' || parts[0] === '!flag') {
                flagsChecked.push({ loc, flag: parts[1] });
            } else if (parts[0] === 'hasItem' || parts[0] === '!hasItem') {
                assert.ok(itemIds.has(parts[1]), `Condition at ${loc} references missing item '${parts[1]}'`);
            } else if (parts[0] === 'questStatus' || parts[0] === 'questActive' || parts[0] === 'questCompleted') {
                assert.ok(questIds.has(parts[1]), `Condition at ${loc} references missing quest '${parts[1]}'`);
            }
        }
    };

    for (const gid of graphIndex) {
        const g = readJson(`graphs/${gid}.json`);
        const nodes = g.nodes || {};
        assert.ok(nodes[g.initialNode], `Graph '${gid}' missing initialNode '${g.initialNode}'`);

        for (const [nid, node] of Object.entries(nodes)) {
            const loc = `${gid}.${nid}`;
            for (const field of ['next', 'trueNode', 'falseNode', 'acceptNode', 'declineNode', 'completeNode']) {
                if (node[field]) {
                    assert.ok(nodes[node[field]], `Graph ${loc} field '${field}' points to missing node '${node[field]}'`);
                }
            }
            if (node.setFlag) flagsSet.add(node.setFlag);
            if (node.condition) inspectCondition(loc, node.condition);
            if (node.action === 'OPEN_SHOP') {
                assert.ok(shopIds.has(node.shopId), `Graph ${loc} opens missing shop '${node.shopId}'`);
            }
            if (node.action === 'OFFER_QUEST' || node.action === 'COMPLETE_QUEST') {
                assert.ok(questIds.has(node.questId), `Graph ${loc} references missing quest '${node.questId}'`);
            }
            if (node.action === 'NPC_DIALOGUE') {
                assert.ok(graphIds.has(node.id), `Graph ${loc} nests missing graph '${node.id}'`);
            }
            if (node.takeItem) {
                assert.ok(itemIds.has(node.takeItem), `Graph ${loc} takes missing item '${node.takeItem}'`);
            }
            for (const br of node.branches || []) {
                if (br.target) assert.ok(nodes[br.target], `Graph ${loc} branch targets missing node '${br.target}'`);
                inspectCondition(loc, br.condition);
            }
            for (const opt of node.options || []) {
                if (opt.target) assert.ok(nodes[opt.target], `Graph ${loc} option targets missing node '${opt.target}'`);
                if (opt.setFlag) flagsSet.add(opt.setFlag);
                inspectCondition(loc, opt.condition);
            }
        }
    }

    for (const [shopId, shop] of Object.entries(shops)) {
        for (const entry of shop.items || []) {
            inspectCondition(`shop:${shopId}.${entry.id}`, entry.condition);
        }
    }

    for (const { loc, flag } of flagsChecked) {
        assert.ok(flagsSet.has(flag), `Flag '${flag}' checked at ${loc} is never set anywhere`);
    }
});

test('skills have real effects, valid 5-color elements, and valid status IDs', () => {
    for (const [id, skill] of Object.entries(skills)) {
        if (id !== 'wait') {
            assert.ok(Array.isArray(skill.effects) && skill.effects.length > 0, `Skill '${id}' must define effects`);
        }
        if (skill.element !== null && skill.element !== undefined) {
            assert.ok(elementIds.has(skill.element), `Skill '${id}' uses invalid element '${skill.element}'`);
        }
        for (const ef of skill.effects || []) {
            if (ef.type === 'add_status' || ef.type === 'remove_status') {
                assert.ok(states[ef.status], `Skill '${id}' references missing status '${ef.status}'`);
            }
        }
    }
});

test('all referenced portraits, location art, event images, and midi tracks exist on disk (case-sensitive)', () => {
    const listFiles = (rel) => new Set(fs.readdirSync(path.join(ASSETS_DIR, rel)));
    const portraits = listFiles('portraits');
    const locationArt = listFiles('locationArt');
    const eventArt = listFiles('eventArt');
    const midi = listFiles('midi');

    for (const actor of actors) {
        if (actor.spriteKey) {
            assert.ok(
                portraits.has(`${actor.spriteKey}.png`),
                `Actor '${actor.id}' portrait '${actor.spriteKey}.png' missing in assets/portraits/`
            );
        }
    }

    for (const gid of graphIndex) {
        const g = readJson(`graphs/${gid}.json`);
        if (g.portrait) {
            assert.ok(
                portraits.has(`${g.portrait}.png`),
                `Graph '${gid}' portrait '${g.portrait}.png' missing in assets/portraits/`
            );
        }
    }

    for (const [idx, floor] of maps.entries()) {
        if (floor.image) {
            assert.ok(
                locationArt.has(floor.image),
                `Map[${idx}] (${floor.title}) image '${floor.image}' missing in assets/locationArt/`
            );
        }
        if (floor.music) {
            assert.ok(
                midi.has(`${floor.music}.mid`),
                `Map[${idx}] (${floor.title}) music '${floor.music}.mid' missing in assets/midi/`
            );
        }
    }

    const walkEvents = (evId, cmds) => {
        for (const cmd of cmds || []) {
            if (cmd.image) {
                assert.ok(
                    eventArt.has(cmd.image),
                    `Event '${evId}' image '${cmd.image}' missing in assets/eventArt/`
                );
            }
            if (cmd.type === 'MUSIC' && cmd.name) {
                assert.ok(
                    midi.has(`${cmd.name}.mid`),
                    `Event '${evId}' music '${cmd.name}.mid' missing in assets/midi/`
                );
            }
            for (const opt of cmd.options || []) walkEvents(evId, opt.script);
            for (const out of cmd.outcomes || []) walkEvents(evId, out.script);
            walkEvents(evId, cmd.then);
            walkEvents(evId, cmd.else);
        }
    };
    for (const ev of events) {
        for (const cmds of Object.values(ev.scripts || {})) walkEvents(ev.id, cmds);
        walkEvents(ev.id, ev.script);
    }

    for (const [key, ending] of Object.entries(endings)) {
        if (ending.image) {
            assert.ok(
                eventArt.has(ending.image),
                `Ending '${key}' image '${ending.image}' missing in assets/eventArt/`
            );
        }
        if (ending.music) {
            assert.ok(
                midi.has(`${ending.music}.mid`),
                `Ending '${key}' music '${ending.music}.mid' missing in assets/midi/`
            );
        }
    }
});

test('all indexed dialogue graphs are reachable from events or nested graph dialogue actions', () => {
    const referencedGraphs = new Set();
    const walkEventCmds = (cmds) => {
        for (const cmd of cmds || []) {
            if (cmd.type === 'NPC_DIALOGUE' && cmd.id) {
                referencedGraphs.add(cmd.id);
            }
            for (const opt of cmd.options || []) walkEventCmds(opt.script);
            for (const out of cmd.outcomes || []) walkEventCmds(out.script);
            walkEventCmds(cmd.then);
            walkEventCmds(cmd.else);
        }
    };

    for (const ev of events) {
        for (const cmds of Object.values(ev.scripts || {})) walkEventCmds(cmds);
        walkEventCmds(ev.script);
    }

    for (const gid of graphIndex) {
        const g = readJson(`graphs/${gid}.json`);
        for (const node of Object.values(g.nodes || {})) {
            if (node.action === 'NPC_DIALOGUE' && node.id) {
                referencedGraphs.add(node.id);
            }
        }
    }

    for (const gid of graphIndex) {
        assert.ok(
            referencedGraphs.has(gid),
            `Dialogue graph '${gid}' is not referenced by any event or graph NPC_DIALOGUE action`
        );
    }
});

test('all defined passives are assigned to at least one actor', () => {
    const usedPassives = new Set();
    for (const actor of actors) {
        for (const p of actor.passives || []) {
            if (typeof p === 'string') usedPassives.add(p);
        }
    }

    for (const passiveId of Object.keys(passives)) {
        assert.ok(
            usedPassives.has(passiveId),
            `Passive '${passiveId}' in data/passives.js is unused by any actor in data/actors.json`
        );
    }
});

test('every color in the 5-element pentagon has an offensive skill used by at least one actor', () => {
    const usedSkillIds = new Set();
    for (const actor of actors) {
        for (const sid of actor.skills || []) usedSkillIds.add(sid);
    }

    for (const el of elementIds) {
        const covered = Object.values(skills).some(sk =>
            sk.element === el &&
            usedSkillIds.has(sk.id) &&
            Array.isArray(sk.effects) &&
            sk.effects.some(ef => ef.type === 'hp_damage' || ef.type === 'hp_drain')
        );
        assert.ok(covered, `Element '${el}' has no offensive skill assigned to any actor`);
    }
});

test('all core and combat WebAudio SFX cues exist as non-empty note definitions', () => {
    const required = [
        'HEAL',
        'DAMAGE',
        'CRIT',
        'ORDER_WARD',
        'ORDER_FOCUS',
        'WALL_HIT',
        'WALL_BREAK',
        'UI_SELECT',
        'UI_ERROR',
        'LEVEL_UP',
        'BATTLE_START'
    ];
    for (const key of required) {
        assert.ok(
            Array.isArray(sounds[key]) && sounds[key].length > 0,
            `Required SFX cue '${key}' missing or empty in data/sounds.json`
        );
    }
});
