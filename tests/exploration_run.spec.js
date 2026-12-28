import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.goto('/?test=true');
    await page.waitForFunction(() => window.sceneManager?.currentScene()?.map?.floors.length);
});

async function menu(page, group, item) {
    await page.getByRole('button', { name: group, exact: true }).click();
    await page.getByTestId(item).click();
}

test('keyboard and pointer spend and regenerate once, and clicking the player spends nothing', async ({ page }) => {
    const cost = await page.evaluate(() => {
        const { party, map } = window.sceneManager.currentScene();
        map.playerX = 5;
        map.playerY = 9;
        const floor = map.floors[0];
        floor.safe = false;
        floor.events = [];
        floor.tiles[9][6] = floor.tiles[9][7] = '.';
        party.summoner.mp = 40;
        const member = party.members[0];
        member.hp = 1;
        member.passives = [{ traits: [{ code: 'MOVE_HEAL', value: 1 }] }];
        return party.activeMembers.length;
    });
    const stats = () => page.evaluate(() => {
        const { party, map } = window.sceneManager.currentScene();
        return [map.playerX, party.summoner.mp, party.members[0].hp];
    });
    await page.keyboard.press('ArrowRight');
    expect(await stats()).toEqual([6, 40 - cost, 2]);
    const destination = page.locator('.tile[data-x="7"][data-y="9"]');
    await destination.click();
    expect(await stats()).toEqual([7, 40 - 2 * cost, 3]);
    await destination.click();
    expect(await stats()).toEqual([7, 40 - 2 * cost, 3]);
});

test('save, restart and reload reuse the desktop and restore the ended run', async ({ page }) => {
    await page.evaluate(() => {
        const scene = window.sceneManager.currentScene();
        scene.party.setVariable('gateVisits', 3);
        scene.runActive = false;
        window.originalDesktop = scene.hud.element;
    });
    await menu(page, 'Game', 'menu-save-game');
    await menu(page, 'Run', 'menu-new-run');
    await page.locator('#confirm-window').getByRole('button', { name: 'OK' }).click();
    expect(await page.evaluate(() => window.sceneManager.currentScene().party.getVariable('gateVisits'))).toBeUndefined();

    for (let i = 0; i < 2; i++) {
        await menu(page, 'Game', 'menu-load-game');
        await page.locator('#confirm-window').getByRole('button', { name: 'OK' }).click();
        await expect(page.locator('#status-run')).toHaveText('Over');
        expect(await page.evaluate(() => {
            const scene = window.sceneManager.currentScene();
            return [scene.party.getVariable('gateVisits'), scene.hud.element === window.originalDesktop,
                scene.map.state === scene.session.exploration];
        })).toEqual([3, true, true]);
    }
    await page.reload();
    await expect(page.locator('#status-run')).toHaveText('Over');
});

test('file import restores a checkpoint and a broken file leaves the current run playable', async ({ page }) => {
    const checkpoint = await page.evaluate(async () => {
        const { SessionSerializer } = await import('/src/engine/session/serializer.js');
        const data = SessionSerializer.toJSON(window.sceneManager.currentScene().session);
        data.party.gold = 321;
        return JSON.stringify(data);
    });
    for (const contents of [checkpoint, '{"version":1}']) {
        await menu(page, 'Game', 'menu-load-file');
        const choosing = page.waitForEvent('filechooser');
        await page.locator('#confirm-window').getByRole('button', { name: 'OK' }).click();
        await (await choosing).setFiles({ name: 'run.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
        await expect(page.locator('#log-content')).toContainText(contents === checkpoint ? 'Resumed game.' : 'Failed to load game.');
        expect(await page.evaluate(() => window.sceneManager.currentScene().party.gold)).toBe(321);
    }
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => window.sceneManager.currentScene().map.playerX)).toBe(6);
});

test('Run Info shows current supplies and closing it returns control to the map', async ({ page }) => {
    await menu(page, 'Run', 'menu-run-info');
    const info = page.locator('#info-window');
    await expect(info).toContainText('Town of Stillnight');
    await expect(info).toContainText('0 MP per step here');
    await info.getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => window.sceneManager.currentScene().map.playerX)).toBe(6);
});

test('multi-slot save dialog saves, loads, and deletes Slot 2 without disturbing Slot 1', async ({ page }) => {
    await page.evaluate(() => {
        window.sceneManager.currentScene().party.gold = 777;
        window.sceneManager.currentScene().updateAll();
    });

    await menu(page, 'Game', 'menu-save-slots');
    const slotsWin = page.locator('#save-slots-window');
    await expect(slotsWin).toBeVisible();
    const slot2 = slotsWin.locator('.save-slot-row[data-slot="2"]');
    await expect(slot2).toContainText('Empty');

    await slot2.getByRole('button', { name: 'Save' }).click();
    await expect(slot2).toContainText('777G');
    await slotsWin.getByRole('button', { name: 'Close' }).click();

    await page.evaluate(() => {
        window.sceneManager.currentScene().party.gold = 12;
        window.sceneManager.currentScene().updateAll();
    });

    await menu(page, 'Game', 'menu-save-slots');
    await slot2.getByRole('button', { name: 'Load' }).click();
    await page.locator('#confirm-window').getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('#log-content')).toContainText('Resumed game.');
    expect(await page.evaluate(() => window.sceneManager.currentScene().party.gold)).toBe(777);

    await menu(page, 'Game', 'menu-save-slots');
    await slot2.getByRole('button', { name: 'Delete' }).click();
    await page.locator('#confirm-window').getByRole('button', { name: 'OK' }).click();
    await expect(slot2).toContainText('Empty');
    await slotsWin.getByRole('button', { name: 'Close' }).click();
});
