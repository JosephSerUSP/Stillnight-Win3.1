import { selectBattlerView, selectBattleScreen } from '../src/presentation/selectors/battle.js';
import { Registry } from '../src/engine/data/registry.js';

Registry.set('states', {
    poison: { id: 'poison', name: 'Poison', restriction: 0 }
});

// Mock Data
const mockBattler = {
    name: "Hero",
    hp: 10,
    maxHp: 20,
    mp: 5,
    maxMp: 10,
    level: 1,
    expGrowth: 5,
    xp: 0,
    elements: ['Red'],
    spriteKey: 'hero',
    role: 'Warrior',
    traits: [],
    evolutions: [],
    states: [{ id: 'poison', turns: 2 }]
};

const mockParty = {
    slots: [mockBattler, null, null, null, { ...mockBattler, name: "Summoner", role: "Summoner" }],
    inventory: [],
    gold: 100
};

const mockEnemies = [
    { ...mockBattler, name: "Slime", elements: ['Green'], traits: [], states: [] }
];

const mockBattleManager = {
    enemies: mockEnemies,
    round: 2,
    getPlannedAction: (b) => b === mockBattler ? {
        actionName: 'Fire Strike',
        target: mockEnemies[0],
        hitsAll: false,
        turnOrder: 1,
        skillElement: 'Red',
        elementMultiplier: 1.5
    } : null
};

async function runTests() {
    console.log("Running Battle Selector Tests...");

    // Test 1: selectBattlerView (row, states, turnOrder, elementMultiplier)
    const view = selectBattlerView(mockBattler, 0, 'party', mockParty, mockBattleManager);

    if (view.name !== "Hero") throw new Error("Name mismatch");
    if (view.id !== "battler-party-0") throw new Error("ID mismatch");
    if (view.source !== mockBattler) throw new Error("Source mismatch");
    if (view.row !== "Front") throw new Error("Row mismatch: expected Front");
    if (view.states.length !== 1 || view.states[0].id !== "poison" || view.states[0].turns !== 2) {
        throw new Error("States projection mismatch");
    }
    if (view.actionPreview?.turnOrder !== 1 || view.actionPreview?.elementMultiplier !== 1.5) {
        throw new Error("Action preview tactical metadata mismatch");
    }

    const backView = selectBattlerView(mockBattler, 2, 'party', mockParty, mockBattleManager);
    if (backView.row !== "Back") throw new Error("Row mismatch: expected Back");

    // Test 2: selectBattleScreen (round, fleeChance)
    const screen = selectBattleScreen(mockParty, mockEnemies, mockBattleManager);

    if (screen.party.length !== 4) throw new Error("Party length mismatch");
    if (screen.party[0].name !== "Hero") throw new Error("Party 0 name mismatch");
    if (screen.party[1] !== null) throw new Error("Party 1 should be null");

    if (screen.enemies.length !== 1) throw new Error("Enemies length mismatch");
    if (screen.enemies[0].name !== "Slime") throw new Error("Enemy name mismatch");

    if (!screen.summoner) throw new Error("Summoner missing");
    if (screen.summoner.name !== "Summoner") throw new Error("Summoner name mismatch");
    if (screen.round !== 2) throw new Error("Round mismatch");
    if (screen.fleeChance !== 0.5) throw new Error("Flee chance mismatch");

    console.log("Selector Tests Passed");
}

runTests().catch(e => {
    console.error(e);
    process.exit(1);
});
