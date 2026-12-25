import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        if (sessionStorage.seen) return;
        sessionStorage.seen = '1';
        localStorage.clear();
    });
    await page.goto('/?test=true');
    await page.waitForFunction(() => window.sceneManager?.currentScene()?.map?.floors.length);
    await page.evaluate(() => {
        window.ConfigManager.windowAnimations = false;
        window.ConfigManager.autoBattle = false;
    });
});

// Stands the party one step below the Warden.
const approachWarden = page => page.evaluate(() => {
    const scene = window.sceneManager.currentScene();
    scene.map.floorIndex = scene.map.floors.length - 1;
    scene.map.playerX = 9;
    scene.map.playerY = 3;
    scene.updateAll();
});

async function challengeWarden(page) {
    await page.keyboard.press('ArrowUp');
    await page.locator('#event-window').getByRole('button', { name: 'Continue' }).click();
    await page.locator('#event-window').getByRole('button', { name: 'Reach for the lantern' }).click();
    await page.waitForFunction(() => window.sceneManager.currentScene().constructor.name === 'Scene_Battle');
}

const enemies = page => page.evaluate(() => window.sceneManager.currentScene().battleManager.enemies.map(e => e.name));

test('beating the Warden ends the run, and the keeper waits in the next one', async ({ page }) => {
    await approachWarden(page);
    await challengeWarden(page);
    expect(await enemies(page)).toEqual(['Eternal Warden']);
    await expect(page.locator('#battler-enemy-0')).toContainText('Vesper Claw');

    const keeper = await page.evaluate(() => {
        const battle = window.sceneManager.currentScene();
        const [first, ...others] = battle.party.slots.slice(0, 4).filter(Boolean);
        first.level = 30;
        first._baseMaxHp = first.hp = 500;
        others.forEach(m => { m.level = 1; });
        battle.party.summoner._baseMaxHp = battle.party.summoner.hp = 500;
        battle.battleManager.enemies[0].hp = 1;
        return first.name;
    });
    await page.getByRole('button', { name: 'Resolve Round' }).click();
    await page.getByRole('button', { name: 'Claim Rewards' }).click({ timeout: 20000 });

    const epilogue = page.locator('#epilogue-window');
    await expect(epilogue).toContainText('The Watch Changes');
    await expect(epilogue).toContainText(`${keeper} stays.`);
    await expect(page.locator('#status-run')).toHaveText('Over');

    await epilogue.getByRole('button', { name: 'New Run' }).click();
    await expect(page.locator('#status-run')).toHaveText('Active');
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await page.getByTestId('menu-chronicle').click();
    await expect(page.locator('#chronicle-window')).toContainText('Took the lantern');
    await page.locator('#chronicle-window').getByRole('button', { name: 'Close' }).click();

    await approachWarden(page);
    await challengeWarden(page);
    expect(await enemies(page)).toEqual(['Eternal Warden', `Echo of ${keeper}`]);
});

test('stepping back from the Warden leaves the run going', async ({ page }) => {
    await approachWarden(page);
    await page.keyboard.press('ArrowUp');
    await page.locator('#event-window').getByRole('button', { name: 'Continue' }).click();
    await page.locator('#event-window').getByRole('button', { name: 'Step back' }).click();
    await page.waitForFunction(() => !window.sceneManager.currentScene().inputLocked);
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => window.sceneManager.currentScene().map.playerY)).toBe(3);
});

test('losing a battle closes it and a new run can start', async ({ page }) => {
    await page.evaluate(() => {
        const scene = window.sceneManager.currentScene();
        scene.party.slots.fill(null, 0, 4);
        scene.party.summoner.hp = 1;
        scene.startBattle(1, 1, { id: 'demon', count: 1 });
        // An action that always lands, whatever the opening plan rolled.
        const { battleManager } = window.sceneManager.currentScene();
        battleManager.enemies[0].skills = ['shadowClaw'];
        battleManager.planRound();
    });
    await page.getByRole('button', { name: 'Resolve Round' }).click();
    const epilogue = page.locator('#epilogue-window');
    await expect(epilogue).toContainText('The last thing you see is a Demon.', { timeout: 15000 });
    await epilogue.getByRole('button', { name: 'New Run' }).click();
    await expect(page.locator('#status-run')).toHaveText('Active');
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => window.sceneManager.currentScene().map.playerX)).toBe(6);
});
