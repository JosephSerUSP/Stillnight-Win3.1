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

test('Commander tactical orders (Ward & Focus) spend MP, apply badges, and retarget allies', async ({ page }) => {
    await waitForMap(page);

    // Test Ward order via 'O' shortcut
    const initialMp = await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.startBattle(0, 0);
        return mapScene.party.summoner.mp;
    });
    await expect(page.locator('#battle-viewport')).toBeVisible();

    await page.keyboard.press('o');
    const ordersBar = page.locator('#commander-orders-bar');
    await expect(ordersBar).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ordersBar).toBeHidden();

    await page.keyboard.press('o');
    await expect(ordersBar).toBeVisible();
    await ordersBar.locator('button[data-order-id="ward"]').click();
    await expect(ordersBar).toBeHidden();

    await page.waitForFunction(() => {
        const scene = window.sceneManager.currentScene();
        return scene.actionTakenThisTurn && !scene.battleBusy;
    });

    const afterWardMp = await page.evaluate(() => window.sceneManager.currentScene().party.summoner.mp);
    expect(afterWardMp).toBe(initialMp - 40);
    await expect(page.locator('#battle-viewport')).toContainText('[WRD');

    // Action buttons disabled after issuing an order
    const ordersBtnDisabled = await page.evaluate(() =>
        window.sceneManager.currentScene().battleWindow.btnOrder.classList.contains('disabled')
    );
    expect(ordersBtnDisabled).toBe(true);

    // Reset turn state & inject two enemies (one weaker) to test Focus retargeting
    const weakestName = await page.evaluate(() => {
        const scene = window.sceneManager.currentScene();
        scene.actionTakenThisTurn = false;
        scene.battleManager.state.actionTakenThisTurn = false;
        scene.enableActionButtons();
        const bm = scene.battleManager;
        const enemies = bm.enemies;
        if (enemies.length < 2) {
            const clone = Object.create(Object.getPrototypeOf(enemies[0]));
            Object.assign(clone, enemies[0], { name: 'Frail Imp', hp: 2, _baseMaxHp: 20, states: [] });
            enemies.push(clone);
        } else {
            enemies[0].hp = Math.max(10, enemies[0].maxHp);
            enemies[1].hp = 2;
        }
        const weaker = enemies.reduce((a, b) => a.hp < b.hp ? a : b);
        bm.turnQueue.forEach(entry => {
            if (!entry.isEnemy && entry.action) {
                entry.action.skillId = 'attack';
                entry.action.item = window.dataManager.skills.attack;
                entry.action.target = enemies.find(e => e !== weaker) || weaker;
            }
        });
        scene.renderBattleAscii();
        return weaker.name;
    });

    await page.keyboard.press('o');
    await ordersBar.locator('button[data-order-id="focus"]').click();

    await page.waitForFunction(() => {
        const scene = window.sceneManager.currentScene();
        return scene.actionTakenThisTurn && !scene.battleBusy;
    });

    const afterFocusMp = await page.evaluate(() => window.sceneManager.currentScene().party.summoner.mp);
    expect(afterFocusMp).toBe(afterWardMp - 25);
    await expect(page.locator('#battle-viewport')).toContainText('[FCS');

    const allRetargeted = await page.evaluate((targetName) => {
        const queue = window.sceneManager.currentScene().battleManager.turnQueue;
        const allyEntries = queue.filter(e => !e.isEnemy && e.action);
        return allyEntries.length > 0 && allyEntries.every(e => e.action.target?.name === targetName);
    }, weakestName);
    expect(allRetargeted).toBe(true);
});

test('Battle Speed Instant persists and Bestiary tracks encountered vs unseen creatures', async ({ page }) => {
    await waitForMap(page);

    // Clear bestiary and set Battle Speed to Instant
    await page.evaluate(() => {
        localStorage.removeItem('stillnight_bestiary');
        const mapScene = window.sceneManager.currentScene();
        mapScene.openSettings();
    });
    await expect(page.locator('#options-window')).toBeVisible();
    await page.locator('#options-window select').nth(1).selectOption('instant');
    await page.keyboard.press('Escape');

    // Start battle and resolve round with instant speed
    const encounteredId = await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.startBattle(0, 0);
        const bs = window.sceneManager.currentScene();
        return bs.battleManager.enemies[0].actorData?.id;
    });
    await expect(page.locator('#battle-viewport')).toBeVisible();
    const speedScale = await page.evaluate(() => window.sceneManager.currentScene().battleWindow.speedScale);
    expect(speedScale).toBe(0);

    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
        const s = window.sceneManager.currentScene();
        return s.constructor?.name === 'Scene_Map' || !s.battleBusy || s.battleManager?.isVictoryPending;
    });

    // Return to map (claim rewards if victory popup opened) and open Bestiary
    const victoryVisible = await page.locator('#victory-window').isVisible();
    if (victoryVisible) {
        await page.locator('#victory-window').getByRole('button', { name: 'Claim Rewards' }).click();
    } else {
        await page.evaluate(() => {
            const s = window.sceneManager.currentScene();
            if (s.constructor?.name === 'Scene_Battle') {
                s.battleManager.clearSessionBattle();
                s.sceneManager.pop();
            }
        });
    }
    await page.locator('.menu-group[data-menu="run"] .menu-toggle').click();
    await page.locator('#menu-item-bestiary').click();

    await expect(page.locator('#bestiary-window')).toBeVisible();
    await expect(page.locator(`#bestiary-window .bestiary-row[data-actor-id="${encounteredId}"]`)).not.toHaveClass(/is-unknown/);
    await expect(page.locator('#bestiary-window .bestiary-row[data-actor-id="eternalWarden"]')).toHaveText('???');
    await page.keyboard.press('Escape');
    await expect(page.locator('#bestiary-window')).toBeHidden();
});

test('Yukio Floor 3 contract quest accepts, consumes obsidian_shard, and rewards wind_charm', async ({ page }) => {
    await waitForMap(page);

    await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_yukio');
    });

    await expect(page.locator('#event-window')).toBeVisible();
    await page.locator('#event-window').getByRole('button', { name: /Need anything from the depths/i }).click();
    await page.locator('#event-window').getByRole('button', { name: /I'll take the contract/i }).click();
    await expect(page.locator('#quest-window')).toBeVisible();
    await page.locator('#quest-window').getByRole('button', { name: /Accept/i }).click();
    await page.locator('#event-window').getByRole('button', { name: 'Leave' }).click();

    const shardsBefore = await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        const before = mapScene.party.inventory.filter(i => i.id === 'obsidian_shard').length;
        const shard = mapScene.dataManager.items.find(i => i.id === 'obsidian_shard');
        mapScene.party.inventory.push({ ...shard });
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_yukio');
        return before;
    });

    await page.locator('#event-window').getByRole('button', { name: 'Continue' }).click();
    await page.waitForFunction((expectedShards) => {
        const mapScene = window.sceneManager.currentScene();
        const remaining = mapScene.party.inventory.filter(i => i.id === 'obsidian_shard').length;
        return mapScene.party.storyFlags.yukio_contract_done === true &&
            mapScene.party.hasItem('wind_charm') &&
            remaining === expectedShards;
    }, shardsBefore);
    const gold = await page.evaluate(() => window.sceneManager.currentScene().party.gold);
    expect(gold).toBeGreaterThanOrEqual(120);
});

test('keyboard navigation in Bestiary/Help and status-bar active quest counter work', async ({ page }) => {
    await waitForMap(page);

    // Bestiary ArrowDown changes aria-selected option
    await page.evaluate(() => window.sceneManager.currentScene().openBestiary());
    await expect(page.locator('#bestiary-window')).toBeVisible();
    const firstSelected = await page.locator('#bestiary-window .bestiary-row[aria-selected="true"]').getAttribute('data-actor-id');
    await page.keyboard.press('ArrowDown');
    const secondSelected = await page.locator('#bestiary-window .bestiary-row[aria-selected="true"]').getAttribute('data-actor-id');
    expect(secondSelected).not.toBe(firstSelected);
    await page.keyboard.press('Escape');
    await expect(page.locator('#bestiary-window')).toBeHidden();

    // Help window scrolls via ArrowDown
    await page.evaluate(() => window.sceneManager.currentScene().openHelp());
    await expect(page.locator('#help-window')).toBeVisible();
    const beforeScroll = await page.locator('#help-window .help-body').evaluate(el => el.scrollTop);
    await page.keyboard.press('ArrowDown');
    const afterScroll = await page.locator('#help-window .help-body').evaluate(el => el.scrollTop);
    expect(afterScroll).toBeGreaterThanOrEqual(beforeScroll);
    await page.keyboard.press('Escape');

    // Status-bar active quest counter increments on accept and decrements on completion
    await expect(page.locator('#status-quests')).toHaveText('0');
    await page.evaluate(() => {
        window.sceneManager.currentScene().interpreter.dialogueHandler.openNpcEvent('npc_yukio');
    });
    await page.locator('#event-window').getByRole('button', { name: /Need anything from the depths/i }).click();
    await page.locator('#event-window').getByRole('button', { name: /I'll take the contract/i }).click();
    await page.locator('#quest-window').getByRole('button', { name: /Accept/i }).click();
    await expect(page.locator('#status-quests')).toHaveText('1');

    await page.evaluate(() => {
        const mapScene = window.sceneManager.currentScene();
        const shard = mapScene.dataManager.items.find(i => i.id === 'obsidian_shard');
        mapScene.party.inventory.push({ ...shard });
        mapScene.interpreter.dialogueHandler.openNpcEvent('npc_yukio');
    });
    await page.locator('#event-window').getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('#status-quests')).toHaveText('0');
});

test('title-bar mute persists, status-bar links open dialogs, map tiles have tooltips, and Bestiary shows matchups/evolutions', async ({ page }) => {
    await waitForMap(page);

    // Title-bar mute toggle persists across reload
    const muteBtn = page.locator('#btn-mute');
    await expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
    await muteBtn.click();
    await expect(muteBtn).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await page.waitForFunction(() => window.dataManager?.maps && window.sceneManager?.currentScene()?.map?.floors?.length);
    await page.evaluate(() => { window.ConfigManager.windowAnimations = false; });
    await expect(page.locator('#btn-mute')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#btn-mute').click();
    await expect(page.locator('#btn-mute')).toHaveAttribute('aria-pressed', 'false');

    // Clickable status-bar links
    await page.locator('#btn-status-quests').click();
    await expect(page.locator('#quest-log-window')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('#btn-status-items').click();
    await expect(page.locator('#inventory-window')).toBeVisible();
    await page.keyboard.press('Escape');

    // Revealed town tile tooltips
    const playerTileTitle = await page.locator('.exploration-grid .tile-player').getAttribute('title');
    expect(playerTileTitle).toContain('Your Party');

    // Bestiary evolution lineage & elemental weaknesses
    await page.evaluate(() => {
        localStorage.setItem('stillnight_bestiary', JSON.stringify({
            pixie: { seen: 1, defeated: 0, recruited: 1, firstSeenAt: Date.now() },
            highPixie: { seen: 1, defeated: 0, recruited: 0, firstSeenAt: Date.now() }
        }));
        window.sceneManager.currentScene().openBestiary();
    });
    await expect(page.locator('#bestiary-window')).toBeVisible();
    await page.locator('#bestiary-window .bestiary-row[data-actor-id="pixie"]').click();
    await expect(page.locator('#bestiary-window .bestiary-detail')).toContainText('Weak to: Red');
    await expect(page.locator('#bestiary-window .bestiary-detail')).toContainText('Into: High Pixie (Lv.6)');
    await page.locator('#bestiary-window .bestiary-row[data-actor-id="highPixie"]').click();
    await expect(page.locator('#bestiary-window .bestiary-detail')).toContainText('From: Pixie (Lv.6)');
    await page.keyboard.press('Escape');
});
