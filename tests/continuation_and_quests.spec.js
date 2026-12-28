import { test, expect } from '@playwright/test';

async function waitForMap(page) {
    await page.goto('/?test=true');
    await page.waitForFunction(() =>
        window.dataManager?.maps &&
        window.sceneManager?.currentScene()?.map?.floors?.length
    );
    await page.evaluate(() => { window.ConfigManager.windowAnimations = false; });
}

test('mid-battle checkpoint save and reload resumes active battle with exact enemy HP', async ({ page }) => {
    await waitForMap(page);

    const expectedHp = await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.startBattle(0, 0);
        const battleScene = window.sceneManager.currentScene();
        const enemy = battleScene.battleManager.enemies[0];
        enemy.hp = Math.max(1, enemy.maxHp - 4);
        mapScene.saveGameLocal();
        return enemy.hp;
    });

    await page.reload();
    await page.waitForFunction(() =>
        window.sceneManager?.currentScene()?.constructor?.name === 'Scene_Battle'
    );
    await page.evaluate(() => { window.ConfigManager.windowAnimations = false; });

    await expect(page.locator('#battle-viewport')).toBeVisible();
    await expect(page.locator('#battle-log')).toContainText('Resumed battle.');

    const restoredHp = await page.evaluate(() =>
        window.sceneManager.currentScene().battleManager.enemies[0].hp
    );
    expect(restoredHp).toBe(expectedHp);
});

test('mid-dialogue checkpoint save and reload resumes NPC dialogue at saved node', async ({ page }) => {
    await waitForMap(page);

    await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.party.storyFlags.alicia_first_met = true;
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_alicia');
        mapScene.interpreter.director.walker.moveTo('talk_hub');
        mapScene.interpreter.director.processCurrentNode();
        mapScene.saveGameLocal();
    });

    await page.reload();
    await page.waitForFunction(() =>
        window.sceneManager?.currentScene()?.constructor?.name === 'Scene_Map' &&
        window.sceneManager.currentScene().session?.interpreter?.dialogue?.currentNodeId === 'talk_menu_choices'
    );
    await page.evaluate(() => { window.ConfigManager.windowAnimations = false; });

    await expect(page.locator('#event-window')).toBeVisible();
    await expect(page.locator('#event-window')).toContainText('Alicia');
    const cursor = await page.evaluate(() => window.sceneManager.currentScene().session.interpreter.dialogue);
    expect(cursor.graphId).toBe('npc_alicia');
    expect(cursor.currentNodeId).toBe('talk_menu_choices');
});

test('silent_shipment quest rewards guild_pass and Gate Guard descends to Floor 1', async ({ page }) => {
    await waitForMap(page);

    // Accept silent_shipment from Gate Guard
    await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_gate_guard');
    });
    await expect(page.locator('#event-window')).toBeVisible();
    await page.locator('#event-window').getByRole('button', { name: /Anything strange/i }).click();
    await page.locator('#event-window').getByRole('button', { name: /I'll investigate/i }).click();
    await expect(page.locator('#quest-window')).toBeVisible();
    await page.locator('#quest-window').getByRole('button', { name: /Accept/i }).click();
    await page.locator('#event-window').getByRole('button', { name: 'Leave' }).click();

    // Mark Alicia's shipment investigation complete and turn in to Gate Guard
    await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.party.storyFlags.shipment_investigated = true;
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_gate_guard');
    });
    await page.locator('#event-window').getByRole('button', { name: 'Continue' }).click();

    const hasPass = await page.evaluate(() => window.sceneManager.currentScene().party.hasItem('guild_pass'));
    expect(hasPass).toBe(true);

    // Enter Dungeon and verify transition from Town (depth 0) to Floor 1 (depth 1)
    await page.locator('#event-window').getByRole('button', { name: 'Enter Dungeon' }).click();
    const depth = await page.evaluate(() => {
        const map = window.sceneManager.currentScene().map;
        return map.floors[map.floorIndex].depth;
    });
    expect(depth).toBe(1);
});

test('Floor 4 shattered_blade chest clears itself and Weaponsmith unlocks Shattered Edge', async ({ page }) => {
    await waitForMap(page);

    // Move to Floor 4 (Cryptic Vault) and step onto its treasure event
    await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        const f4Idx = mapScene.map.floors.findIndex(f => f.depth === 4);
        mapScene.map.floorIndex = f4Idx;
        const floor = mapScene.map.floors[f4Idx];
        const chest = floor.events.find(e => e.id === 'treasure');
        if (!chest) throw new Error('Floor 4 missing treasure chest');
        mapScene.map.playerX = chest.x;
        mapScene.map.playerY = chest.y;
        mapScene.currentInteractionEvent = chest;
        mapScene.interpreter.executeSequence(chest.scripts.onEnter, chest);
    });

    await page.waitForFunction(() => {
        const mapScene = window.sceneManager.currentScene();
        const floor = mapScene.map.floors[mapScene.map.floorIndex];
        return mapScene.party.hasItem('shattered_blade') && !floor.events.some(e => e.id === 'treasure');
    });

    // Complete Weaponsmith quest and confirm Shattered Edge is unlocked in weapons_basic shop
    await page.evaluate(async () => {
        const mapScene = window.sceneManager.currentScene();
        const { QuestSystem } = await import('/src/engine/systems/quest.js');
        QuestSystem.acceptQuest(mapScene.session.quests, 'shattered_blade_recovery');
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_weapon_shop');
    });

    await page.locator('#event-window').getByRole('button', { name: 'Continue' }).click();
    await page.locator('#event-window').getByRole('button', { name: 'Buy Weapons' }).click();

    await expect(page.locator('#shop-window')).toBeVisible();
    await expect(page.locator('#shop-window')).toContainText('Shattered Edge');
});

test('battle keyboard shortcuts (F, I, Escape) and Win3.1 minimize/restore tray work', async ({ page }) => {
    await waitForMap(page);

    // Win3.1 minimize / restore tray
    const tray = page.locator('#desktop-tray');
    await expect(tray).toBeHidden();
    await page.click('#btn-minimize');
    await expect(tray).toBeVisible();
    await expect(page.locator('.win-window')).toHaveClass(/win-window--minimized/);
    await page.click('#btn-restore-app');
    await expect(tray).toBeHidden();
    await expect(page.locator('.win-window')).not.toHaveClass(/win-window--minimized/);

    // Idle battle keyboard shortcuts
    await page.evaluate(() => {
        window.sceneManager.currentScene().startBattle(0, 0);
    });
    await expect(page.locator('#battle-viewport')).toBeVisible();

    await page.keyboard.press('f');
    await expect(page.locator('#formation-window')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#formation-window')).toBeHidden();

    await page.keyboard.press('i');
    await expect(page.locator('#inventory-window')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#inventory-window')).toBeHidden();
});
